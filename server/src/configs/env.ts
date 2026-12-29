import { z } from 'zod';

/** docker compose passes blank keys through as empty strings; treat those as unset. */
const optional = z
  .string()
  .optional()
  .transform((value) => (value === undefined || value.trim() === '' ? undefined : value));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  INSTANCE_ID: z.string().min(1).default('local'),
  /** Set where one service has to do everything: the API then also runs the background jobs. */
  RUN_WORKERS: z.stringbool().default(false),
  /** Set to serve the built Angular app from the API as well, instead of from nginx. */
  CLIENT_DIR: optional,
  /** The header in which the host's own proxy puts the visitor's address. Visitors must not be able to set it. */
  CLIENT_IP_HEADER: optional.transform((value) => value?.toLowerCase()),
  /** Broadcasts kept in Redis for nodes that lag. Lower it where Redis has little memory. */
  SOCKET_STREAM_MAXLEN: z.coerce.number().int().positive().default(10_000),
  LOG_LEVEL: z.string().default('info'),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, 'must be a mongodb:// or mongodb+srv:// URI'),
  MONGODB_USERNAME: optional,
  MONGODB_PASSWORD: optional,
  MONGODB_DB_NAME: z.string().min(1).default('qbit'),
  REDIS_URL: z.string().regex(/^rediss?:\/\//, 'must be a redis:// or rediss:// URL'),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().regex(/^\d+[smhd]$/, 'must look like 30m, 12h or 7d').default('12h'),
  /** Each step doubles the time a sign-in and a guess take. 10 is the accepted minimum. */
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(14).default(12),
  /** The one account that sees the admin console. */
  ADMIN_EMAIL: optional.transform((value) => value?.trim().toLowerCase()),
  /** Only used to create that account the first time. */
  ADMIN_PASSWORD: optional,
  /** Where people open Qbit. Links in emails start with it, never with a request's Host header. */
  APP_URL: z
    .url({ protocol: /^https?$/ })
    .default('http://localhost:8080')
    .transform((url) => url.replace(/\/+$/, '')),
  SMTP_HOST: z.string().min(1).default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_USER: optional,
  SMTP_PASSWORD: optional,
  MAIL_FROM: optional.transform((value) => value ?? 'Qbit <no-reply@example.com>'),
  SEED_HOST_EMAIL: optional,
  SEED_HOST_PASSWORD: optional,
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Report names and reasons only: the values may be secrets.
  const reasons = parsed.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Invalid environment:\n${reasons.join('\n')}`);
}

export const env = parsed.data;
