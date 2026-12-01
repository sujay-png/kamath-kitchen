import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';

export * from './generated/prisma/client.js';

/**
 * Creates a Prisma client over node-postgres.
 * Use Supabase's pooled connection string (port 6543, transaction mode) for the running API.
 */
export function createDb(connectionString = process.env['DATABASE_URL']): PrismaClient {
  if (!connectionString) throw new Error('DATABASE_URL is not set');
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}
