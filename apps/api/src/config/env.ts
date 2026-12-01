import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  DATABASE_URL: z.string().url(),
  /** e.g. https://<ref>.supabase.co — used to verify Supabase Auth tokens via JWKS */
  SUPABASE_URL: z.string().url().default('https://pfymhalgenovbfzfnhcp.supabase.co'),
});

export type Env = z.infer<typeof EnvSchema>;

/** Parses process.env once at boot; fails fast with a readable list of problems. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid API environment:\n${problems.join('\n')}`);
  }
  return parsed.data;
}

export const ENV = Symbol('ENV');
