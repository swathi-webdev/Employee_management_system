import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { prisma } from './config/prisma.js';
import { realtimeHub } from './utils/realtimeHub.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, pid: process.pid }, 'Backend API server running');

  if (env.DATABASE_URL.includes('DB_USER:DB_PASSWORD')) {
    logger.warn(
      'backend/.env DATABASE_URL still contains placeholder DB_USER:DB_PASSWORD. Replace it with your PostgreSQL credentials (port 5434) and run migrations before logging in.'
    );
    return;
  }

  void prisma.$queryRaw`SELECT 1`
    .then(() => {
      logger.info('PostgreSQL database connection verified');
    })
    .catch((err: unknown) => {
      logger.error(
        { err },
        'PostgreSQL database connection failed. Verify DATABASE_URL in backend/.env and ensure PostgreSQL is running.'
      );
    });
});

server.on('error', async (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    logger.error(
      { port: env.PORT, code: err.code },
      `Port ${env.PORT} is already in use. Stop the existing process listening on port ${env.PORT} or set a different PORT in backend/.env.`
    );
  } else {
    logger.error({ err, port: env.PORT }, 'Backend server failed to start');
  }
  realtimeHub.closeAll();
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});

let isShuttingDown = false;

async function shutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info({ signal }, 'Shutting down backend server');
  realtimeHub.closeAll();
  server.closeAllConnections?.();

  const forceTimer = setTimeout(() => {
    void prisma.$disconnect().finally(() => process.exit(0));
  }, 1500);
  forceTimer.unref();

  server.close(async () => {
    clearTimeout(forceTimer);
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
