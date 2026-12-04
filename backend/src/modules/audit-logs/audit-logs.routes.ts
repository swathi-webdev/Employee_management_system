import { Role } from '@prisma/client';
import { Router } from 'express';
import {
  authenticate,
  requirePasswordChanged,
  requireRole,
  verifyCsrf
} from '../../middleware/auth.js';
import { validateRequest } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { auditLogsController } from './audit-logs.controller.js';
import { listAuditLogsQuerySchema, updateSettingsSchema } from './audit-logs.validation.js';

export const auditLogsRouter = Router();
auditLogsRouter.use(authenticate, verifyCsrf, requirePasswordChanged, requireRole(Role.ADMIN));

auditLogsRouter.get(
  '/',
  validateRequest({ query: listAuditLogsQuerySchema }),
  asyncHandler(auditLogsController.list)
);

export const settingsRouter = Router();
settingsRouter.use(authenticate, verifyCsrf, requirePasswordChanged, requireRole(Role.ADMIN));

settingsRouter.get('/', asyncHandler(auditLogsController.getSettings));
settingsRouter.patch(
  '/',
  validateRequest({ body: updateSettingsSchema }),
  asyncHandler(auditLogsController.updateSettings)
);
