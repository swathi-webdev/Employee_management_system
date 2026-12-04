import { Request, Response } from 'express';
import { Role } from '@prisma/client';
import { env } from '../../config/env.js';
import {
  ADMIN_CSRF_COOKIE,
  ADMIN_SESSION_COOKIE,
  EMPLOYEE_CSRF_COOKIE,
  EMPLOYEE_SESSION_COOKIE,
  resolvePortalHeader
} from '../../middleware/auth.js';
import { AppError } from '../../utils/appError.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { authService } from './auth.service.js';

function cookieBaseOptions(httpOnly: boolean) {
  const isProd = env.NODE_ENV === 'production';
  return {
    httpOnly,
    secure: isProd,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: 8 * 60 * 60 * 1000
  };
}

function setAuthCookies(res: Response, role: Role, accessToken: string, csrfToken: string) {
  res.cookie(env.COOKIE_NAME, accessToken, cookieBaseOptions(true));
  res.cookie(env.CSRF_COOKIE_NAME, csrfToken, cookieBaseOptions(false));

  if (role === Role.ADMIN) {
    res.cookie(ADMIN_SESSION_COOKIE, accessToken, cookieBaseOptions(true));
    res.cookie(ADMIN_CSRF_COOKIE, csrfToken, cookieBaseOptions(false));
  } else {
    res.cookie(EMPLOYEE_SESSION_COOKIE, accessToken, cookieBaseOptions(true));
    res.cookie(EMPLOYEE_CSRF_COOKIE, csrfToken, cookieBaseOptions(false));
  }
}

function clearAuthCookies(req: Request, res: Response) {
  const portal = resolvePortalHeader(req);
  if (portal === 'ADMIN') {
    res.clearCookie(ADMIN_SESSION_COOKIE, { path: '/' });
    res.clearCookie(ADMIN_CSRF_COOKIE, { path: '/' });
    return;
  }
  if (portal === 'EMPLOYEE') {
    res.clearCookie(EMPLOYEE_SESSION_COOKIE, { path: '/' });
    res.clearCookie(EMPLOYEE_CSRF_COOKIE, { path: '/' });
    return;
  }

  res.clearCookie(env.COOKIE_NAME, { path: '/' });
  res.clearCookie(env.CSRF_COOKIE_NAME, { path: '/' });
  res.clearCookie(ADMIN_SESSION_COOKIE, { path: '/' });
  res.clearCookie(ADMIN_CSRF_COOKIE, { path: '/' });
  res.clearCookie(EMPLOYEE_SESSION_COOKIE, { path: '/' });
  res.clearCookie(EMPLOYEE_CSRF_COOKIE, { path: '/' });
}

export const authController = {
  async login(req: Request, res: Response) {
    const result = await authService.login(req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });

    const portal = resolvePortalHeader(req);
    if (portal === 'ADMIN' && result.user.role !== Role.ADMIN) {
      throw new AppError(
        403,
        'PORTAL_ROLE_MISMATCH',
        'This page is for Administrator accounts only. Please use the Employee Login page.'
      );
    }
    if (portal === 'EMPLOYEE' && result.user.role !== Role.EMPLOYEE) {
      throw new AppError(
        403,
        'PORTAL_ROLE_MISMATCH',
        'This page is for Employee accounts only. Please use the Admin Login page.'
      );
    }

    setAuthCookies(res, result.user.role, result.accessToken, result.csrfToken);
    return sendSuccess(res, { user: result.user }, 'Login successful');
  },

  async registerAdmin(req: Request, res: Response) {
    const result = await authService.registerAdmin(req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });

    setAuthCookies(res, result.user.role, result.accessToken, result.csrfToken);
    return sendSuccess(res, { user: result.user }, 'Admin account created successfully', 201);
  },

  async listAdminUsers(_req: Request, res: Response) {
    const admins = await authService.listAdminUsers();
    return sendSuccess(res, admins, 'Admin accounts retrieved');
  },

  async createAdminUser(req: Request, res: Response) {
    const result = await authService.createAdminUser(req.authUser!.id, req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, result, 'Admin account created successfully', 201);
  },

  async logout(req: Request, res: Response) {
    clearAuthCookies(req, res);
    return sendSuccess(res, null, 'Logged out successfully');
  },

  async me(req: Request, res: Response) {
    const user = await authService.getMe(req.authUser!.id);
    return sendSuccess(res, { user }, 'Current user retrieved');
  },

  async changePassword(req: Request, res: Response) {
    const user = await authService.changePassword(req.authUser!.id, req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, { user }, 'Password updated successfully');
  },

  async activate(req: Request, res: Response) {
    const result = await authService.activateAccount(req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });

    setAuthCookies(res, result.user.role, result.accessToken, result.csrfToken);
    return sendSuccess(res, { user: result.user }, 'Account activated successfully');
  },

  async adminResetPassword(req: Request, res: Response) {
    const result = await authService.adminResetPassword(req.authUser!.id, req.body, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    return sendSuccess(res, result, 'Password reset issued');
  }
};
