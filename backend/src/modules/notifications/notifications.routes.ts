import { Router } from 'express';
import { authenticate, requirePasswordChanged, verifyCsrf } from '../../middleware/auth.js';
import { validateRequest } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { notificationsController } from './notifications.controller.js';
import {
  listNotificationsQuerySchema,
  notificationIdParamSchema
} from './notifications.validation.js';

export const notificationsRouter = Router();

notificationsRouter.use(authenticate, verifyCsrf, requirePasswordChanged);

notificationsRouter.get(
  '/',
  validateRequest({ query: listNotificationsQuerySchema }),
  asyncHandler(notificationsController.list)
);

notificationsRouter.get('/stream', asyncHandler(notificationsController.stream));

notificationsRouter.patch('/read-all', asyncHandler(notificationsController.markAllRead));

notificationsRouter.patch(
  '/:id/read',
  validateRequest({ params: notificationIdParamSchema }),
  asyncHandler(notificationsController.markRead)
);
