import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { corsMiddleware } from './config/cors.js';
import { openApiSpec } from './config/openapi.js';
import { prisma } from './config/prisma.js';
import { compressionMiddleware } from './middleware/compression.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFoundHandler } from './middleware/notFound.js';
import { attendanceRouter } from './modules/attendance/attendance.routes.js';
import {
  auditLogsRouter,
  settingsRouter
} from './modules/audit-logs/audit-logs.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { aiRouter } from './modules/ai/ai.routes.js';
import { departmentsRouter } from './modules/departments/departments.routes.js';
import { employeesRouter } from './modules/employees/employees.routes.js';
import { followupsRouter } from './modules/followups/followups.routes.js';
import { leavesRouter } from './modules/leaves/leaves.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import { permissionsRouter } from './modules/permissions/permissions.routes.js';
import { projectsRouter } from './modules/projects/projects.routes.js';
import { reportsRouter } from './modules/reports/reports.routes.js';
import { tasksRouter } from './modules/tasks/tasks.routes.js';
import { sendError, sendSuccess } from './utils/apiResponse.js';
import { asyncHandler } from './utils/asyncHandler.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(corsMiddleware);
  app.use(compressionMiddleware);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/', (_req, res) => {
    return sendSuccess(
      res,
      {
        service: 'ems-backend',
        status: 'ok',
        apiBase: '/api/v1',
        health: '/api/v1/health',
        docs: '/api/v1/docs'
      },
      'EMS Backend API is running'
    );
  });

  app.get(
    '/api/v1/health',
    asyncHandler(async (_req, res) => {
      try {
        await prisma.$queryRaw`SELECT 1`;
        return sendSuccess(
          res,
          {
            status: 'ok',
            database: 'connected',
            workerPid: process.pid,
            timestamp: new Date().toISOString()
          },
          'Service healthy'
        );
      } catch {
        return sendError(res, 503, 'DATABASE_UNAVAILABLE', 'Database connection failed');
      }
    })
  );

  app.get('/api/v1/docs.json', (_req, res) => {
    res.json(openApiSpec);
  });
  app.use('/api/v1/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/departments', departmentsRouter);
  app.use('/api/v1/employees', employeesRouter);
  app.use('/api/v1/projects', projectsRouter);
  app.use('/api/v1/tasks', tasksRouter);
  app.use('/api/v1/attendance', attendanceRouter);
  app.use('/api/v1/leaves', leavesRouter);
  app.use('/api/v1/permissions', permissionsRouter);
  app.use('/api/v1/followups', followupsRouter);
  app.use('/api/v1/reports', reportsRouter);
  app.use('/api/v1/notifications', notificationsRouter);
  app.use('/api/v1/audit-logs', auditLogsRouter);
  app.use('/api/v1/settings', settingsRouter);
  app.use('/api/v1/ai', aiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
