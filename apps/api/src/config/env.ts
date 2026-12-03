import { z } from 'zod';

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    CORS_ORIGINS: z.string().default('http://localhost:3000'),
    DATABASE_URL: z.string().url(),
    /** e.g. https://<ref>.supabase.co — used to verify Supabase Auth tokens via JWKS */
    SUPABASE_URL: z.string().url().default('https://pfymhalgenovbfzfnhcp.supabase.co'),
    /** Supabase secret key (sb_secret_…). Server-only; enables staff invites. Optional. */
    SUPABASE_SECRET_KEY: z.string().min(1).optional(),
    /** Where invite links land (the admin app). */
    ADMIN_URL: z.string().url().default('http://localhost:3000'),
  })
  // In production the localhost defaults are always a mistake: say so at boot.
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    const local = /localhost|127.0.0.1/;
    if (local.test(env.CORS_ORIGINS))
      ctx.addIssue({ code: 'custom', path: ['CORS_ORIGINS'], message: 'set the live admin URL' });
    if (local.test(env.ADMIN_URL))
      ctx.addIssue({ code: 'custom', path: ['ADMIN_URL'], message: 'set the live admin URL' });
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

/** Which database this process talks to (never the password), so dev vs live is obvious in logs. */
export function databaseLabel(url: string): string {
  try {
    const u = new URL(url);
    const ref = /^postgres\.(\w+)$/.exec(decodeURIComponent(u.username))?.[1];
    return ref ? `Supabase project ${ref} (${u.hostname})` : u.hostname;
  } catch {
    return 'unreadable DATABASE_URL';
  }
}

export const ENV = Symbol('ENV');
