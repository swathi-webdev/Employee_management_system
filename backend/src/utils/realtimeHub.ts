import cluster from 'node:cluster';
import { randomUUID } from 'crypto';
import { Response } from 'express';
import { Role } from '@prisma/client';

export type RealtimeResource =
  | 'NOTIFICATION'
  | 'LEAVE_REQUEST'
  | 'PERMISSION_REQUEST'
  | 'LATE_PUNCH_REQUEST'
  | 'ATTENDANCE'
  | 'FOLLOWUP'
  | 'TASK'
  | 'PROJECT';

export interface RealtimeEvent {
  id: string;
  type: string;
  resource: RealtimeResource;
  entityId?: string;
  title?: string;
  message?: string;
  timestamp: string;
}

export interface RealtimeEmitInput {
  type: string;
  resource: RealtimeResource;
  entityId?: string;
  title?: string;
  message?: string;
}

interface Subscriber {
  id: string;
  userId: string;
  role: Role;
  res: Response;
  heartbeat: NodeJS.Timeout;
}

const HEARTBEAT_INTERVAL_MS = 25_000;

export function entityTypeToResource(entityType?: string | null): RealtimeResource {
  switch (entityType) {
    case 'LEAVE_REQUEST':
      return 'LEAVE_REQUEST';
    case 'PERMISSION_REQUEST':
      return 'PERMISSION_REQUEST';
    case 'ATTENDANCE_PERMISSION':
      return 'LATE_PUNCH_REQUEST';
    case 'ATTENDANCE':
      return 'ATTENDANCE';
    case 'FOLLOWUP':
      return 'FOLLOWUP';
    case 'TASK':
      return 'TASK';
    case 'PROJECT':
      return 'PROJECT';
    default:
      return 'NOTIFICATION';
  }
}

class RealtimeHub {
  private readonly byUser = new Map<string, Set<Subscriber>>();

  constructor() {
    if (cluster.isWorker) {
      process.on('message', (raw: unknown) => {
        const msg = raw as {
          channel?: string;
          target?:
            | { kind: 'user'; userId: string }
            | { kind: 'users'; userIds: string[] }
            | { kind: 'role'; role: Role; excludeUserIds: string[] };
          input?: RealtimeEmitInput;
        };
        if (!msg || msg.channel !== 'EMS_REALTIME_BROADCAST' || !msg.target || !msg.input) {
          return;
        }
        if (msg.target.kind === 'user') {
          this.deliverToUser(msg.target.userId, msg.input);
        } else if (msg.target.kind === 'users') {
          this.deliverToUsers(msg.target.userIds, msg.input);
        } else if (msg.target.kind === 'role') {
          this.deliverToRole(msg.target.role, msg.input, msg.target.excludeUserIds);
        }
      });
    }
  }

  subscribe(
    userId: string,
    role: Role,
    res: Response,
    initialData: Record<string, unknown> = {}
  ): () => void {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.socket?.setTimeout(0);

    const subscriber: Subscriber = {
      id: randomUUID(),
      userId,
      role,
      res,
      heartbeat: setInterval(() => {
        this.safeWrite(subscriber, ': ping\n\n');
      }, HEARTBEAT_INTERVAL_MS)
    };
    subscriber.heartbeat.unref();

    let bucket = this.byUser.get(userId);
    if (!bucket) {
      bucket = new Set<Subscriber>();
      this.byUser.set(userId, bucket);
    }
    bucket.add(subscriber);

    this.safeWrite(
      subscriber,
      `event: connected\ndata: ${JSON.stringify({
        userId,
        role,
        timestamp: new Date().toISOString(),
        ...initialData
      })}\n\n`
    );

    let cleaned = false;
    return () => {
      if (cleaned) return;
      cleaned = true;
      clearInterval(subscriber.heartbeat);
      const userSubscribers = this.byUser.get(userId);
      if (userSubscribers) {
        userSubscribers.delete(subscriber);
        if (userSubscribers.size === 0) {
          this.byUser.delete(userId);
        }
      }
    };
  }

  emitToUser(userId: string, input: RealtimeEmitInput) {
    this.deliverToUser(userId, input);
    this.broadcastToClusterPeers({ kind: 'user', userId }, input);
  }

  emitToUsers(userIds: string[], input: RealtimeEmitInput) {
    if (userIds.length === 0) return;
    this.deliverToUsers(userIds, input);
    this.broadcastToClusterPeers({ kind: 'users', userIds }, input);
  }

  emitToRole(role: Role, input: RealtimeEmitInput, excludeUserIds: string[] = []) {
    this.deliverToRole(role, input, excludeUserIds);
    this.broadcastToClusterPeers({ kind: 'role', role, excludeUserIds }, input);
  }

  private broadcastToClusterPeers(
    target:
      | { kind: 'user'; userId: string }
      | { kind: 'users'; userIds: string[] }
      | { kind: 'role'; role: Role; excludeUserIds: string[] },
    input: RealtimeEmitInput
  ) {
    if (cluster.isWorker && typeof process.send === 'function') {
      process.send({
        channel: 'EMS_REALTIME_BROADCAST',
        target,
        input
      });
    }
  }

  private deliverToUser(userId: string, input: RealtimeEmitInput) {
    const bucket = this.byUser.get(userId);
    if (!bucket || bucket.size === 0) return;
    const frame = this.formatEventFrame(input);
    for (const sub of bucket) {
      this.safeWrite(sub, frame);
    }
  }

  private deliverToUsers(userIds: string[], input: RealtimeEmitInput) {
    if (userIds.length === 0) return;
    const unique = new Set(userIds);
    const frame = this.formatEventFrame(input);
    for (const userId of unique) {
      const bucket = this.byUser.get(userId);
      if (!bucket) continue;
      for (const sub of bucket) {
        this.safeWrite(sub, frame);
      }
    }
  }

  private deliverToRole(role: Role, input: RealtimeEmitInput, excludeUserIds: string[] = []) {
    if (this.byUser.size === 0) return;
    const excluded = new Set(excludeUserIds);
    const frame = this.formatEventFrame(input);
    for (const [userId, bucket] of this.byUser.entries()) {
      if (excluded.has(userId)) continue;
      for (const sub of bucket) {
        if (sub.role === role) {
          this.safeWrite(sub, frame);
        }
      }
    }
  }

  closeAll() {
    for (const bucket of this.byUser.values()) {
      for (const sub of bucket) {
        clearInterval(sub.heartbeat);
        if (!sub.res.writableEnded) {
          sub.res.end();
        }
      }
    }
    this.byUser.clear();
  }

  getConnectionCount(): number {
    let total = 0;
    for (const bucket of this.byUser.values()) {
      total += bucket.size;
    }
    return total;
  }

  private formatEventFrame(input: RealtimeEmitInput): string {
    const event: RealtimeEvent = {
      id: randomUUID(),
      type: input.type,
      resource: input.resource,
      entityId: input.entityId,
      title: input.title,
      message: input.message,
      timestamp: new Date().toISOString()
    };
    return `id: ${event.id}\nevent: message\ndata: ${JSON.stringify(event)}\n\n`;
  }

  private safeWrite(sub: Subscriber, chunk: string) {
    if (sub.res.writableEnded || sub.res.destroyed) {
      clearInterval(sub.heartbeat);
      return;
    }
    try {
      sub.res.write(chunk);
    } catch {
      clearInterval(sub.heartbeat);
    }
  }
}

export const realtimeHub = new RealtimeHub();
