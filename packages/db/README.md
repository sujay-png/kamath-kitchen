# @kfe/db

- `prisma/schema.prisma` — source of truth for tables (spec §5). Money in paise, tax in basis points.
- `prisma/migrations/*` — SQL applied to Supabase project `pfymhalgenovbfzfnhcp` (D-08).
- `prisma/seed.sql` — idempotent dev seed (store, categories, sample menu, coupon, counters).

Changing the schema: edit `schema.prisma` → `pnpm -F @kfe/db migrate:diff` shows the SQL → save it as a new
`prisma/migrations/<timestamp>_<name>/migration.sql` → apply (Supabase connector `apply_migration`, or
`migrate:deploy` with `DATABASE_URL`). Migrations 0000–0200 were applied through the connector; before the first
`migrate:deploy`, mark them applied with `prisma migrate resolve --applied <name>`.
