import cluster from 'node:cluster';
import os from 'node:os';
import { env } from './config/env.js';
import { logger } from './config/logger.js';

interface ClusterRealtimeMessage {
  channel: 'EMS_REALTIME_BROADCAST';
  target:
    | { kind: 'user'; userId: string }
    | { kind: 'users'; userIds: string[] }
    | { kind: 'role'; role: string; excludeUserIds: string[] };
  input: unknown;
}

function getWorkerCount(): number {
  const configured = Number(process.env.CLUSTER_WORKERS);
  if (Number.isInteger(configured) && configured > 0) {
    return configured;
  }
  const cpuCount = os.cpus().length;
  return Math.max(2, Math.min(4, cpuCount));
}

if (cluster.isPrimary) {
  // Use round-robin scheduling across workers (consistent on Windows & Linux)
  cluster.schedulingPolicy = cluster.SCHED_RR;

  const workerCount = getWorkerCount();
  let shuttingDown = false;

  logger.info(
    { pid: process.pid, workers: workerCount, port: env.PORT },
    'Starting EMS backend cluster load balancer'
  );

  const wireWorker = (worker: ReturnType<typeof cluster.fork>) => {
    worker.on('message', (msg: ClusterRealtimeMessage) => {
      if (!msg || msg.channel !== 'EMS_REALTIME_BROADCAST') return;
      for (const peer of Object.values(cluster.workers ?? {})) {
        if (peer && peer.id !== worker.id && peer.isConnected()) {
          peer.send(msg);
        }
      }
    });
  };

  for (let i = 0; i < workerCount; i += 1) {
    wireWorker(cluster.fork());
  }

  cluster.on('exit', (worker, code, signal) => {
    if (shuttingDown) {
      logger.info({ workerPid: worker.process.pid, code, signal }, 'Cluster worker stopped');
      return;
    }
    logger.warn(
      { workerPid: worker.process.pid, code, signal },
      'Cluster worker exited unexpectedly; spawning replacement'
    );
    wireWorker(cluster.fork());
  });

  const shutdownCluster = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down cluster load balancer');
    for (const worker of Object.values(cluster.workers ?? {})) {
      worker?.process.kill(signal as NodeJS.Signals);
    }
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGINT', () => shutdownCluster('SIGINT'));
  process.on('SIGTERM', () => shutdownCluster('SIGTERM'));
} else {
  void import('./server.js').catch((err: unknown) => {
    logger.error({ err }, 'Failed to start cluster worker');
    process.exit(1);
  });
}
