import { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { realtimeHub } from '../../utils/realtimeHub.js';
import { getParam } from '../../utils/request.js';
import { notificationsService } from './notifications.service.js';

export const notificationsController = {
  async list(req: Request, res: Response) {
    const { items, unreadCount, meta } = await notificationsService.list(
      req.authUser!.id,
      req.query
    );
    return sendSuccess(res, { items, unreadCount }, 'Notifications retrieved', 200, meta);
  },

  async stream(req: Request, res: Response) {
    const authUser = req.authUser!;
    let unreadCount = 0;
    try {
      unreadCount = await notificationsService.countUnread(authUser.id);
    } catch {
      unreadCount = 0;
    }

    const unsubscribe = realtimeHub.subscribe(authUser.id, authUser.role, res, { unreadCount });
    req.on('close', unsubscribe);
    req.on('error', unsubscribe);
  },

  async markRead(req: Request, res: Response) {
    const updated = await notificationsService.markRead(req.authUser!.id, getParam(req, 'id'));
    return sendSuccess(res, updated, 'Notification marked as read');
  },

  async markAllRead(req: Request, res: Response) {
    const result = await notificationsService.markAllRead(req.authUser!.id);
    return sendSuccess(res, result, 'All notifications marked as read');
  }
};
