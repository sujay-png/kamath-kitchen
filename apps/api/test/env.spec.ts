import { describe, expect, it } from 'vitest';
import { databaseLabel, loadEnv } from '../src/config/env.js';

const db = 'postgresql://u:p@db.example.com:6543/postgres';

describe('loadEnv', () => {
  it('uses local defaults in development', () => {
    const env = loadEnv({ DATABASE_URL: db });
    expect(env.PORT).toBe(4000);
    expect(env.CORS_ORIGINS).toBe('http://localhost:3000');
  });

  it('takes the port Railway gives', () => {
    expect(loadEnv({ DATABASE_URL: db, PORT: '8080' }).PORT).toBe(8080);
  });

  it('refuses localhost URLs in production', () => {
    expect(() => loadEnv({ NODE_ENV: 'production', DATABASE_URL: db })).toThrow(
      /CORS_ORIGINS: set the live admin URL[\s\S]*ADMIN_URL: set the live admin URL/,
    );
  });

  it('accepts live URLs in production', () => {
    const env = loadEnv({
      NODE_ENV: 'production',
      DATABASE_URL: db,
      CORS_ORIGINS: 'https://admin.kamathfood.in',
      ADMIN_URL: 'https://admin.kamathfood.in',
    });
    expect(env.NODE_ENV).toBe('production');
  });

  it('needs a database URL', () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL/);
  });
});

describe('databaseLabel', () => {
  it('names the Supabase project without the password', () => {
    const label = databaseLabel(
      'postgresql://postgres.abcdefgh:s3cret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres',
    );
    expect(label).toBe('Supabase project abcdefgh (aws-0-ap-south-1.pooler.supabase.com)');
    expect(label).not.toContain('s3cret');
  });

  it('falls back to the host for other databases', () => {
    expect(databaseLabel('postgresql://u:p@localhost:5432/db')).toBe('localhost');
  });
});
