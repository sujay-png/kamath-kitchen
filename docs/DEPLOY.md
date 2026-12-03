# Deploying Kamath Food Express

Live: admin https://kamath-kitchen.vercel.app · API https://kfeapi-production.up.railway.app (health at `/health`).

| Part           | Where                                    | Config in repo                        |
| -------------- | ---------------------------------------- | ------------------------------------- |
| Admin (Next)   | Vercel                                   | `apps/admin/vercel.json`              |
| API (NestJS)   | Railway (Docker)                         | `apps/api/Dockerfile`, `railway.json` |
| Database, auth | Supabase Mumbai (`pfymhalgenovbfzfnhcp`) | `packages/db/prisma/migrations`       |

The owner creates the accounts and pastes every secret into the dashboards. Secrets never go into git or chat.

## Company setup (once, reused for every client)

- **GitHub:** one organisation for the company; each client is a repo.
- **Railway:** one workspace for the company. Each client gets its own **project**, with a `production` environment (and `staging` when needed). Usage is shown per project, so each client's cost is clear.
- **Vercel:** one team for the company. Each client app is a project.

## 1. API on Railway

1. Railway → New project → Deploy from GitHub repo → pick `kamath-kitchen`. Name the project `kamath-food-express`.
2. Service → Settings (Railway pre-fills its own guesses when it splits a monorepo; they override ours, so check each):
   - **Builder:** Dockerfile, path `apps/api/Dockerfile`. Clear any custom build command.
   - **Start command:** `node dist/main.js` (or empty). A `pnpm …` start command fails: the image has no pnpm.
   - **Watch paths:** include `/apps/api/**` and `/packages/**`.
   - Railway may also create a service for `@kfe/admin`: delete it (the admin is on Vercel).
   - **Config file path:** `apps/api/railway.json` (it sets the Dockerfile, health check on `/health`, restart on failure, and only redeploys when API code changes).
   - **Root directory:** leave empty (the Docker build needs the whole repo).
   - **Region:** Southeast Asia (Singapore), the closest to the Mumbai database.
3. Service → Variables:

   | Variable              | Value                                                                             |
   | --------------------- | --------------------------------------------------------------------------------- |
   | `NODE_ENV`            | `production`                                                                      |
   | `DATABASE_URL`        | Supabase → Connect → **Transaction pooler** (port 6543) string                    |
   | `SUPABASE_URL`        | `https://pfymhalgenovbfzfnhcp.supabase.co`                                        |
   | `SUPABASE_SECRET_KEY` | Supabase → Project Settings → API Keys → secret key (for staff invites)           |
   | `CORS_ORIGINS`        | the admin's live URL, e.g. `https://admin.kamathfood.in` (comma-separate several) |
   | `ADMIN_URL`           | the same admin URL (invite links land here)                                       |

   Don't set `PORT`: Railway provides it. In production the API refuses to start if `CORS_ORIGINS` or `ADMIN_URL` still point at localhost, and the deploy log says which one.

4. Settings → Networking → **Generate domain** (or add `api.<client-domain>`). Open `https://<domain>/health`; it should show `{"status":"ok","db":"up"}`.

## 2. Admin on Vercel

1. Vercel → Add new project → import `kamath-kitchen`.
2. **Root directory:** `apps/admin`. Vercel reads `vercel.json` there (installs from the repo root and builds the shared packages first).
3. Environment variables (Production). These are built into the pages, so **redeploy after changing them**:

   | Variable                               | Value                                      |
   | -------------------------------------- | ------------------------------------------ |
   | `NEXT_PUBLIC_API_URL`                  | the Railway API URL from step 1.4          |
   | `NEXT_PUBLIC_SUPABASE_URL`             | `https://pfymhalgenovbfzfnhcp.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → API Keys → publishable key      |

4. Deploy. Add the custom domain (e.g. `admin.kamathfood.in`) under Settings → Domains.
5. Back in Railway, make sure `CORS_ORIGINS` and `ADMIN_URL` hold this final admin URL.

## 3. Supabase

- Authentication → URL configuration: **Site URL** = the admin URL; add `https://<admin-domain>/**` to **Redirect URLs**, so invite and password links work.
- Authentication → enable **leaked password protection**.
- Keep `localhost:3001` in the redirect list only while developing.

## Database migrations

Two projects (D-24): DEV `ygpkaisgtstnlvmlsjwt` for local work and tests, LIVE `pfymhalgenovbfzfnhcp` for Railway. Apply a new migration to DEV, test, then apply it to LIVE before pushing the code.

Migrations in `packages/db/prisma/migrations` are applied to the live database by hand (so far through the Supabase connector) **before** deploying code that needs them. The API never changes the schema on start-up. Do not run `prisma migrate deploy` against this database: there is no `_prisma_migrations` table (Supabase's own migration list records them instead), so Prisma would try to re-run every migration from the start.

## Updating

- Merge to `main` → Railway rebuilds the API (when API, shared or db code changed) and Vercel rebuilds the admin.
- Bad release: Railway → Deployments → previous one → **Redeploy**; Vercel → Deployments → previous one → **Promote to production**.

## Moving the API off Railway later

The same image runs anywhere with Docker (Fly.io, a VPS):

```
docker build -f apps/api/Dockerfile -t kfe-api .
docker run -p 4000:4000 --env-file apps/api/.env -e NODE_ENV=production kfe-api
```

On a VPS, put Nginx or Caddy in front for HTTPS and point `/health` at an uptime monitor.

## Not yet set up

- **Error tracking (Sentry):** needs a company Sentry account and a DSN per app. To add once the account exists.
- **Uptime alerts:** point a free monitor (e.g. UptimeRobot, Better Stack) at `/health`.
