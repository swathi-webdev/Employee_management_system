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
import { departmentsController } from './departments.controller.js';
import {
  createDepartmentSchema,
  listDepartmentsQuerySchema,
  updateDepartmentSchema,
  uuidParamSchema
} from './departments.validation.js';

export const departmentsRouter = Router();

departmentsRouter.use(authenticate, verifyCsrf, requirePasswordChanged);

departmentsRouter.get(
  '/',
  validateRequest({ query: listDepartmentsQuerySchema }),
  asyncHandler(departmentsController.list)
);

departmentsRouter.get(
  '/:id',
  validateRequest({ params: uuidParamSchema }),
  asyncHandler(departmentsController.getById)
);

departmentsRouter.post(
  '/',
  requireRole(Role.ADMIN),
  validateRequest({ body: createDepartmentSchema }),
  asyncHandler(departmentsController.create)
);

departmentsRouter.patch(
  '/:id',
  requireRole(Role.ADMIN),
  validateRequest({ params: uuidParamSchema, body: updateDepartmentSchema }),
  asyncHandler(departmentsController.update)
);

departmentsRouter.delete(
  '/:id',
  requireRole(Role.ADMIN),
  validateRequest({ params: uuidParamSchema }),
  asyncHandler(departmentsController.remove)
);
