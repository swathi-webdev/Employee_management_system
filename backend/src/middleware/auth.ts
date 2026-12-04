import { NextFunction, Request, Response } from 'express';
import { Role } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/appError.js';
import { timingSafeCompare } from '../utils/crypto.js';
import { verifyAccessToken } from '../utils/jwt.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export const ADMIN_SESSION_COOKIE = 'ems_admin_session';
export const ADMIN_CSRF_COOKIE = 'ems_admin_csrf';
export const EMPLOYEE_SESSION_COOKIE = 'ems_employee_session';
export const EMPLOYEE_CSRF_COOKIE = 'ems_employee_csrf';

export function resolvePortalHeader(req: Request): 'ADMIN' | 'EMPLOYEE' | null {
  const raw = req.headers['x-ems-portal'];
  if (typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase();
  if (upper === 'ADMIN' || upper === 'EMPLOYEE') return upper;
  return null;
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const portal = resolvePortalHeader(req);
    const cookieName =
      portal === 'ADMIN'
        ? ADMIN_SESSION_COOKIE
        : portal === 'EMPLOYEE'
          ? EMPLOYEE_SESSION_COOKIE
          : env.COOKIE_NAME;

    const token = req.cookies?.[cookieName] as string | undefined;
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      throw new AppError(401, 'INVALID_TOKEN', 'Session expired or invalid');
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        mustChangePassword: true,
        employee: {
          select: {
            id: true,
            status: true,
            deletedAt: true
          }
        }
      }
    });

    if (!user || !user.isActive) {
      throw new AppError(401, 'ACCOUNT_INACTIVE', 'Account is inactive or unavailable');
    }

    if (user.employee && (user.employee.deletedAt || user.employee.status !== 'ACTIVE')) {
      throw new AppError(403, 'EMPLOYEE_INACTIVE', 'Employee profile is inactive');
    }

    req.authUser = {
      id: user.id,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      mustChangePassword: user.mustChangePassword,
      employeeId: user.employee?.id ?? null
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function verifyCsrf(req: Request, _res: Response, next: NextFunction) {
  if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    return next();
  }

  const portal = resolvePortalHeader(req);
  const csrfCookieName =
    portal === 'ADMIN'
      ? ADMIN_CSRF_COOKIE
      : portal === 'EMPLOYEE'
        ? EMPLOYEE_CSRF_COOKIE
        : env.CSRF_COOKIE_NAME;

  const cookieToken = req.cookies?.[csrfCookieName] as string | undefined;
  const headerToken = req.headers['x-csrf-token'];

  if (
    !cookieToken ||
    typeof headerToken !== 'string' ||
    !timingSafeCompare(cookieToken, headerToken)
  ) {
    return next(new AppError(403, 'CSRF_INVALID', 'Invalid or missing CSRF token'));
  }

  return next();
}

export function requirePasswordChanged(req: Request, _res: Response, next: NextFunction) {
  if (!req.authUser) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
  }
  if (req.authUser.mustChangePassword) {
    return next(
      new AppError(
        403,
        'PASSWORD_CHANGE_REQUIRED',
        'You must change your temporary password before continuing'
      )
    );
  }
  return next();
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.authUser) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
    }
    if (!roles.includes(req.authUser.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'Insufficient permissions for this resource'));
    }
    return next();
  };
}
