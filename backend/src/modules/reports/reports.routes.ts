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
import { reportsController } from './reports.controller.js';
import {
  employeeReportParamsSchema,
  employeeReportQuerySchema,
  projectReportParamsSchema
} from './reports.validation.js';

export const reportsRouter = Router();

reportsRouter.use(authenticate, verifyCsrf, requirePasswordChanged);

reportsRouter.get(
  '/admin-dashboard',
  requireRole(Role.ADMIN),
  asyncHandler(reportsController.adminDashboard)
);

reportsRouter.get(
  '/employee-dashboard',
  requireRole(Role.EMPLOYEE),
  asyncHandler(reportsController.employeeDashboard)
);

reportsRouter.get(
  '/projects/:projectId',
  requireRole(Role.ADMIN),
  validateRequest({ params: projectReportParamsSchema }),
  asyncHandler(reportsController.projectReport)
);

reportsRouter.get(
  '/employees/:employeeId',
  validateRequest({
    params: employeeReportParamsSchema,
    query: employeeReportQuerySchema
  }),
  asyncHandler(reportsController.employeeReport)
);
