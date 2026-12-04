import { Writable } from 'stream';
import pino from 'pino';
import { env } from './env.js';

const LEVEL_LABELS: Record<number, string> = {
  10: 'TRACE',
  20: 'DEBUG',
  30: 'INFO',
  40: 'WARN',
  50: 'ERROR',
  60: 'FATAL'
};

const devStream = new Writable({
  write(chunk, _encoding, callback) {
    const raw = chunk.toString().trim();
    if (!raw) {
      callback();
      return;
    }
    try {
      const parsed = JSON.parse(raw) as {
        level?: number;
        msg?: string;
        port?: number;
        signal?: string;
        path?: string;
        method?: string;
        err?: { message?: string };
      };
      const level = LEVEL_LABELS[parsed.level ?? 30] ?? 'INFO';
      const extras = [
        parsed.port !== undefined ? `port=${parsed.port}` : null,
        parsed.method && parsed.path ? `${parsed.method} ${parsed.path}` : null,
        parsed.signal ? `signal=${parsed.signal}` : null,
        parsed.err?.message ? `error="${parsed.err.message}"` : null
      ]
        .filter(Boolean)
        .join(' ');
      const suffix = extras ? ` (${extras})` : '';
      const out = `[ems-backend] ${level}: ${parsed.msg ?? ''}${suffix}\n`;
      if ((parsed.level ?? 30) >= 50) {
        process.stderr.write(out);
      } else {
        process.stdout.write(out);
      }
    } catch {
      process.stdout.write(`${raw}\n`);
    }
    callback();
  }
});

export const logger = pino(
  {
    level: env.NODE_ENV === 'test' ? 'silent' : 'info',
    base: { service: 'ems-backend', env: env.NODE_ENV }
  },
  env.NODE_ENV === 'development' ? devStream : undefined
);
