# @kfe/db

- `prisma/schema.prisma` — source of truth for tables (spec §5). Money in paise, tax in basis points.
- `prisma/migrations/*` — SQL applied to DEV `ygpkaisgtstnlvmlsjwt` first, then LIVE `pfymhalgenovbfzfnhcp` (D-08, D-24). A fresh project = all migrations in order + `seed.sql`.
- `prisma/seed.sql` — idempotent dev seed (store, categories, sample menu, coupon, counters).
- `scripts/import-legacy.ts` — Shoopy menu/customer import (D-25): from the repo root, `node packages/db/scripts/import-legacy.ts plan`, then `apply` and `photos` with `--env <file> --project <ref>`. Input and review sheet live in the git-ignored `data/legacy/`.

Changing the schema: edit `schema.prisma` → `pnpm -F @kfe/db migrate:diff` shows the SQL → save it as a new
`prisma/migrations/<timestamp>_<name>/migration.sql` → apply (Supabase connector `apply_migration`, or
`migrate:deploy` with `DATABASE_URL`). Migrations 0000–0200 were applied through the connector; before the first
`migrate:deploy`, mark them applied with `prisma migrate resolve --applied <name>`.
