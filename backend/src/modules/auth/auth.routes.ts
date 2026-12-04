import { Role } from '@prisma/client';
import { Router } from 'express';
import {
  authenticate,
  requirePasswordChanged,
  requireRole,
  verifyCsrf
} from '../../middleware/auth.js';
import { loginRateLimiter } from '../../middleware/rateLimit.js';
import { validateRequest } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authController } from './auth.controller.js';
import {
  activateAccountSchema,
  adminResetPasswordSchema,
  changePasswordSchema,
  createAdminUserSchema,
  loginSchema,
  registerAdminSchema
} from './auth.validation.js';

export const authRouter = Router();

authRouter.post(
  '/login',
  loginRateLimiter,
  validateRequest({ body: loginSchema }),
  asyncHandler(authController.login)
);

authRouter.post(
  '/register-admin',
  loginRateLimiter,
  validateRequest({ body: registerAdminSchema }),
  asyncHandler(authController.registerAdmin)
);

authRouter.get(
  '/admin-users',
  authenticate,
  requirePasswordChanged,
  requireRole(Role.ADMIN),
  asyncHandler(authController.listAdminUsers)
);

authRouter.post(
  '/admin-users',
  authenticate,
  verifyCsrf,
  requirePasswordChanged,
  requireRole(Role.ADMIN),
  validateRequest({ body: createAdminUserSchema }),
  asyncHandler(authController.createAdminUser)
);

authRouter.post(
  '/activate',
  loginRateLimiter,
  validateRequest({ body: activateAccountSchema }),
  asyncHandler(authController.activate)
);

authRouter.post('/logout', authenticate, verifyCsrf, asyncHandler(authController.logout));

authRouter.get('/me', authenticate, asyncHandler(authController.me));

authRouter.post(
  '/change-password',
  authenticate,
  verifyCsrf,
  validateRequest({ body: changePasswordSchema }),
  asyncHandler(authController.changePassword)
);

authRouter.post(
  '/reset-password',
  authenticate,
  verifyCsrf,
  requirePasswordChanged,
  requireRole(Role.ADMIN),
  validateRequest({ body: adminResetPasswordSchema }),
  asyncHandler(authController.adminResetPassword)
);
