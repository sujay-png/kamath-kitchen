import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// DATABASE_URL is only needed for commands that talk to the database (migrate deploy, studio).
// Schema validation, client generation and SQL diffs work without it.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env['DATABASE_URL'] ?? '' },
});
