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
import { permissionsController } from './permissions.controller.js';
import {
  createPermissionRequestSchema,
  listPermissionsQuerySchema,
  permissionIdParamSchema,
  reviewPermissionSchema
} from './permissions.validation.js';

export const permissionsRouter = Router();

permissionsRouter.use(authenticate, verifyCsrf, requirePasswordChanged);

permissionsRouter.get(
  '/',
  validateRequest({ query: listPermissionsQuerySchema }),
  asyncHandler(permissionsController.list)
);

permissionsRouter.post(
  '/',
  validateRequest({ body: createPermissionRequestSchema }),
  asyncHandler(permissionsController.submit)
);

permissionsRouter.patch(
  '/:id/approve',
  requireRole(Role.ADMIN),
  validateRequest({ params: permissionIdParamSchema, body: reviewPermissionSchema }),
  asyncHandler(permissionsController.approve)
);

permissionsRouter.patch(
  '/:id/reject',
  requireRole(Role.ADMIN),
  validateRequest({ params: permissionIdParamSchema, body: reviewPermissionSchema }),
  asyncHandler(permissionsController.reject)
);

permissionsRouter.patch(
  '/:id/cancel',
  validateRequest({ params: permissionIdParamSchema }),
  asyncHandler(permissionsController.cancel)
);
