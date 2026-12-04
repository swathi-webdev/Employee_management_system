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
import { attendanceController } from './attendance.controller.js';
import {
  createLatePunchRequestSchema,
  lateRequestIdParamSchema,
  listAttendanceQuerySchema,
  listLateRequestsQuerySchema,
  reviewLatePunchSchema
} from './attendance.validation.js';

export const attendanceRouter = Router();

attendanceRouter.use(authenticate, verifyCsrf, requirePasswordChanged);

attendanceRouter.get('/today', asyncHandler(attendanceController.getToday));
attendanceRouter.post('/punch-in', asyncHandler(attendanceController.punchIn));
attendanceRouter.post('/punch-out', asyncHandler(attendanceController.punchOut));

attendanceRouter.get(
  '/',
  validateRequest({ query: listAttendanceQuerySchema }),
  asyncHandler(attendanceController.list)
);

attendanceRouter.post(
  '/late-requests',
  validateRequest({ body: createLatePunchRequestSchema }),
  asyncHandler(attendanceController.createLateRequest)
);

attendanceRouter.get(
  '/late-requests',
  validateRequest({ query: listLateRequestsQuerySchema }),
  asyncHandler(attendanceController.listLateRequests)
);

attendanceRouter.patch(
  '/late-requests/:id/approve',
  requireRole(Role.ADMIN),
  validateRequest({ params: lateRequestIdParamSchema, body: reviewLatePunchSchema }),
  asyncHandler(attendanceController.approveLateRequest)
);

attendanceRouter.patch(
  '/late-requests/:id/reject',
  requireRole(Role.ADMIN),
  validateRequest({ params: lateRequestIdParamSchema, body: reviewLatePunchSchema }),
  asyncHandler(attendanceController.rejectLateRequest)
);
