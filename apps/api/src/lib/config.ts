import { z } from 'zod';

/**
 * Environment-driven configuration. Validated once at boot so the process
 * fails fast on misconfiguration rather than at first request.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(4000),
  API_HOST: z.string().default('0.0.0.0'),
  WEB_ORIGIN: z.string().url().default('http://localhost:5173'),

  DATABASE_URL: z.string().min(1),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 chars'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),
  TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(60),

  EMAIL_PROVIDER: z.enum(['console', 'resend', 'azure-acs']).default('console'),
  EMAIL_FROM: z.string().default('NForce Arena <no-reply@nforcearena.dev>'),
  RESEND_API_KEY: z.string().optional(),
  AZURE_ACS_CONNECTION_STRING: z.string().optional(),

  STORAGE_PROVIDER: z.enum(['none', 'r2', 'b2', 'azure-blob']).default('none'),
  STORAGE_BUCKET: z.string().default('nforce-arena'),

  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  RATE_LIMIT_WINDOW: z.string().default('1 minute'),
});

export type AppConfig = z.infer<typeof envSchema>;

let cached: AppConfig | null = null;

export function loadConfig(): AppConfig {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  cached = parsed.data;
  return cached;
}
