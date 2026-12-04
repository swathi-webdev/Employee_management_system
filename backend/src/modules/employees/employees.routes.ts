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
import { employeesController } from './employees.controller.js';
import {
  createEmployeeSchema,
  employeeIdParamSchema,
  listEmployeesQuerySchema,
  updateEmployeeSchema,
  updateEmployeeStatusSchema,
  updateMyProfileSchema
} from './employees.validation.js';

export const employeesRouter = Router();

employeesRouter.use(authenticate, verifyCsrf, requirePasswordChanged);

employeesRouter.get('/me/profile', asyncHandler(employeesController.getMyProfile));
employeesRouter.patch(
  '/me/profile',
  validateRequest({ body: updateMyProfileSchema }),
  asyncHandler(employeesController.updateMyProfile)
);

employeesRouter.get(
  '/',
  requireRole(Role.ADMIN),
  validateRequest({ query: listEmployeesQuerySchema }),
  asyncHandler(employeesController.list)
);

employeesRouter.get(
  '/:id',
  validateRequest({ params: employeeIdParamSchema }),
  asyncHandler(employeesController.getById)
);

employeesRouter.post(
  '/',
  requireRole(Role.ADMIN),
  validateRequest({ body: createEmployeeSchema }),
  asyncHandler(employeesController.create)
);

employeesRouter.patch(
  '/:id',
  requireRole(Role.ADMIN),
  validateRequest({ params: employeeIdParamSchema, body: updateEmployeeSchema }),
  asyncHandler(employeesController.update)
);

employeesRouter.patch(
  '/:id/status',
  requireRole(Role.ADMIN),
  validateRequest({ params: employeeIdParamSchema, body: updateEmployeeStatusSchema }),
  asyncHandler(employeesController.updateStatus)
);
