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
import { leavesController } from './leaves.controller.js';
import {
  createLeaveRequestSchema,
  createLeaveTypeSchema,
  leaveIdParamSchema,
  listLeaveBalancesQuerySchema,
  listLeaveRequestsQuerySchema,
  reviewLeaveRequestSchema
} from './leaves.validation.js';

export const leavesRouter = Router();

leavesRouter.use(authenticate, verifyCsrf, requirePasswordChanged);

leavesRouter.get('/types', asyncHandler(leavesController.listTypes));
leavesRouter.post(
  '/types',
  requireRole(Role.ADMIN),
  validateRequest({ body: createLeaveTypeSchema }),
  asyncHandler(leavesController.createType)
);

leavesRouter.get(
  '/balances',
  validateRequest({ query: listLeaveBalancesQuerySchema }),
  asyncHandler(leavesController.listBalances)
);

leavesRouter.get(
  '/requests',
  validateRequest({ query: listLeaveRequestsQuerySchema }),
  asyncHandler(leavesController.listRequests)
);

leavesRouter.post(
  '/requests',
  validateRequest({ body: createLeaveRequestSchema }),
  asyncHandler(leavesController.submitRequest)
);

leavesRouter.patch(
  '/requests/:id/approve',
  requireRole(Role.ADMIN),
  validateRequest({ params: leaveIdParamSchema, body: reviewLeaveRequestSchema }),
  asyncHandler(leavesController.approveRequest)
);

leavesRouter.patch(
  '/requests/:id/reject',
  requireRole(Role.ADMIN),
  validateRequest({ params: leaveIdParamSchema, body: reviewLeaveRequestSchema }),
  asyncHandler(leavesController.rejectRequest)
);

leavesRouter.patch(
  '/requests/:id/cancel',
  validateRequest({ params: leaveIdParamSchema }),
  asyncHandler(leavesController.cancelRequest)
);
