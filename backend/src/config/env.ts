import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { z } from 'zod';

const candidateEnvPaths = [
  path.resolve(__dirname, '../../.env'),
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), 'backend/.env')
];

const envFilePath = candidateEnvPaths.find((p) => fs.existsSync(p));
if (envFilePath) {
  dotenv.config({ path: envFilePath });
} else {
  dotenv.config();
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  COOKIE_NAME: z.string().default('ems_session'),
  CSRF_COOKIE_NAME: z.string().default('ems_csrf'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  ORG_TIMEZONE: z.string().default('Asia/Kolkata'),
  PUNCH_IN_CUTOFF_TIME: z.string().regex(/^\d{2}:\d{2}$/).default('10:00'),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  LOGIN_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  ADMIN_SETUP_KEY: z.string().optional(),
  AI_PROVIDER: z.enum(['auto', 'openai', 'gemini', 'local']).default('auto'),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_BASE_URL: z.string().default('https://api.openai.com/v1'),
  AI_MODEL: z.string().default('gpt-4o-mini'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-2.0-flash'),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(25000)
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  if (!envFilePath) {
    console.error('Missing backend/.env. Copy backend/.env.example to backend/.env and configure your credentials.');
  }
  process.exit(1);
}

export const env = parsed.data;
