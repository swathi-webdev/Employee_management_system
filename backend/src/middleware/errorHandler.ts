import { Prisma } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { logger } from '../config/logger.js';
import { sendError } from '../utils/apiResponse.js';
import { AppError } from '../utils/appError.js';

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return sendError(res, err.statusCode, err.code, err.message, err.details);
  }

  if (err instanceof ZodError) {
    const firstIssue = err.issues[0]?.message;
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      firstIssue || 'Validation failed',
      err.flatten().fieldErrors
    );
  }

  if (err instanceof Prisma.PrismaClientInitializationError) {
    logger.error({ err, path: req.path, method: req.method }, 'Database initialization error');
    return sendError(
      res,
      503,
      'DATABASE_UNAVAILABLE',
      'Database connection failed. Check PostgreSQL credentials and port in backend/.env.'
    );
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      return sendError(res, 409, 'CONFLICT', 'A record with these unique details already exists');
    }
    if (['P1000', 'P1001', 'P1003', 'P2021'].includes(err.code)) {
      logger.error({ err, path: req.path, method: req.method }, 'Database configuration/schema error');
      return sendError(
        res,
        503,
        'DATABASE_UNAVAILABLE',
        err.code === 'P2021'
          ? 'Database tables are missing. Run "npx prisma migrate deploy" in backend/.'
          : 'Database is unreachable or misconfigured. Check backend/.env DATABASE_URL.'
      );
    }
  }

  if (err instanceof Error && err.message.includes('not allowed by CORS')) {
    return sendError(res, 403, 'CORS_ERROR', err.message);
  }

  logger.error({ err, path: req.path, method: req.method }, 'Unhandled server error');
  return sendError(res, 500, 'INTERNAL_SERVER_ERROR', 'An unexpected error occurred');
}
