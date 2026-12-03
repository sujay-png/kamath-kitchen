# Decisions (append-only; newest last)

Format: `## D-NN <title> (YYYY-MM-DD)` + Decision / Why / Alternatives rejected. Keep each ≤5 lines.

## D-01 Scope & priority (2026-12-01)

Custom system for one client: admin dashboard → customer website (then customer app) → delivery app. Not a SaaS clone.

## D-02 Stack (2026-12-01)

Next.js (storefront, admin) on Vercel · NestJS API on Railway/Render · Supabase (Postgres, Auth, Realtime, Storage, Mumbai) · Prisma · Expo for apps · Razorpay · FCM push · Firebase RTDB for rider location only.
Why: NestJS structure for 5 clients/roles; always-on API avoids serverless cold starts; Supabase cheapest/simplest at this scale.
Rejected: Express (no structure), all-on-Vercel backend (no WebSockets/jobs), AWS (DevOps overhead), Firebase for orders realtime/auth (dual source of truth).

## D-03 OTP (2026-12-01)

WhatsApp Cloud API OTP via Supabase Send SMS Hook. SMS fallback deferred (Firebase Phone Auth or 2Factor/Fast2SMS + DLT) — decide on real failure rates.

## D-04 Orders = invoices (2026-12-01)

Single Order entity; invoice is a numbered document derived from it; payment recorded once on the order. Counter/POS bills are orders with channel=counter.

## D-05 Food order lifecycle (2026-12-01)

new → preparing → ready → out_for_delivery → delivered | picked_up; cancelled. No package/shipment steps. One primary action per state.

## D-06 Visual design v2 (2026-12-01)

`design/preview.html` (v2) is the reference; v1 archived in `design/archive/`. Inter, zinc neutrals, brand red #D7262E used only for primary actions/ADD. Website = single-kitchen menu page (category rail · item rows with photo + ADD · sticky cart), weight/portion picker sheet, one-page checkout, tracking. Admin = board-first Orders + side drawer, list view, dashboard, menu with inline variants, quick bill. No emoji, no decorative gradients, real food photos. Sample photos are Wikimedia Commons placeholders → replace with client photography. Status: awaiting client approval.

## D-07 Tooling versions (2026-12-01)

pnpm 11 (build scripts allowed via `allowBuilds` in pnpm-workspace.yaml), Node 24, TypeScript 6.0 (not 7: typescript-eslint supports <6.1), Next 16, Tailwind 4, Vitest everywhere (API uses unplugin-swc for decorator metadata). Packages are ESM with NodeNext + `.js` import suffixes; the API is CommonJS and loads them via Node's require(esm).

## D-08 Supabase project (2026-12-01)

Project `kamath-food-express`, ref `pfymhalgenovbfzfnhcp`, region ap-south-1 (Mumbai), Postgres 17, org `kamathfoodexpress` (Free plan). Old Tokyo project `thpfrijuxfliacqaykhx` was empty → paused; owner deletes it from the dashboard. Agents with the Supabase connector use this ref; keys go only in local `.env` files.

## D-09 UI kit rules (2026-12-01)

Corners: buttons/inputs 8px, cards/tables/panels/dialogs 10px — never larger (user rule). Status and payment are quiet coloured text (optional 6px dot), never tinted rounded pills (user feedback). Brand red only for the single primary action on a screen. Icons: lucide-react. Components live in `packages/ui`; check `/ui` in the admin before adding new patterns.

## D-10 Database conventions (2026-12-01)

Prisma 7 (`prisma-client` generator, ESM, driver adapter `@prisma/adapter-pg`); client output gitignored, built by `pnpm -F @kfe/db build`. Migrations are SQL files in `packages/db/prisma/migrations`, generated with `prisma migrate diff` and applied through the Supabase connector (no DB password in agent hands). RLS on, no policies: only the API (table owner) reads/writes; add narrow read policies when Realtime needs them. Money in paise, GST in basis points, times-of-day in minutes.

## D-11 API contracts: shared zod, no OpenAPI codegen (2026-12-01)

Request/response shapes are zod schemas in `packages/shared/src/contracts.ts`. The API validates input with `ZodPipe(schema)`; `packages/api-client` is a hand-written typed fetch client that parses responses with the same schemas. Replaces spec §3's Swagger→codegen step (one source of truth, no generator). Add Swagger later only if outside integrators need docs.
Auth: Supabase access tokens verified against the project JWKS (ES256), `iss`=<SUPABASE_URL>/auth/v1, `aud`=authenticated; access requires an active `staff_members` row with that `user_id`. ESLint `consistent-type-imports` is off in apps/api because Nest DI needs runtime imports.

## D-12 Staff auth & roles (2026-12-01)

Admin uses @supabase/ssr cookies; `src/proxy.ts` (Next 16's renamed middleware) only redirects — the API is the real gate. Role → sections map is `ROLE_ACCESS` in packages/shared (owner/manager: all; cashier: orders, quick bill, customers, menu; kitchen: orders; rider: none). Staff are invited by email through Supabase admin (server-side secret key); invite links land on /set-password. Only owners can create or change owners; nobody can change their own role or access; at least one active owner must remain.

## D-13 Pricing & menu rules (2026-12-01)

Menu prices include GST (5% default, HSN/SAC 996331). Coupons apply to items only, spread across lines so GST is on the discounted value; fees carry their own GST rate (0 by default). `priceOrder` in packages/shared is the only pricing code — the API is authoritative, clients only preview. Removing a dish archives it (orders keep name/price snapshots); removing a size deletes it. Cashiers may flip sold-out/stock; only managers/owners edit dishes and categories.

## D-14 Order handling rules (2026-12-01)

Invoice number is given when an order is accepted (counter bills: at creation) from a per-FY counter in the same transaction, so numbers are gapless. Stock is reserved when the order is created and returned on cancel. Cancel needs a reason and is allowed until the food leaves; a paid cancelled order records refundDuePaise (refund flow pending). Status changes use an optimistic lock (update where status = previous) so two staff clicking at once cannot double-move an order. Kitchen role may move orders but not cancel, create or take money.

## D-15 Live updates (2026-12-01)

Supabase Realtime postgres_changes on `orders` is only a "something changed" signal; the console always re-reads from the API. Browsers may SELECT orders only through policy `private.is_store_staff(store_id)` (security definer in a non-exposed schema). All other tables stay closed to browsers. New orders (status new) play a chime and, when the tab is in the background and permission is granted, show a desktop notification.

## D-16 Printing (2026-12-01)

Printing uses the browser's print dialog (no print server): the console opens /print/<order> in a new tab and prints it. Default slip is kitchen ticket + dashed tear line + customer bill on one 80 mm roll (client request: their kitchen has separate KOT software, so the ticket stub is torn off and handed over). Separate bill-only, ticket-only and A4 invoice layouts are on the same page. Silent printing (no dialog) would need the browser in kiosk mode or a local print helper — not done.

## D-17 Store settings (2026-12-02)

Store profile lives in `stores` columns; everything else (delivery fee/free-above/minimum/areas, pickup, weekly hours, round-off, bill footer) is one JSON `stores.settings` validated by `StoreSettingsSchema` in packages/shared, which fills defaults so old or partial JSON always reads. The API applies settings when pricing orders (fee, round-off, minimum, delivery/pickup off) — clients only preview. Hours are in IST as HH:MM, no overnight shifts. Only owners/managers change settings; the console keeps one cached copy (`useStore`) and updates every screen after a save.

## D-18 Customers (2026-12-02)

Customers are keyed by phone per store (E.164, normalized on save), created automatically by orders; there is no manual "add customer" (a customer without an order has nothing to show). Totals (orders, spent, last order) are computed from orders on read, not stored — no counters to drift; revisit with a materialized view only if the list gets slow. Cancelled orders don't count toward totals. Delivery addresses from phone orders go into the address book automatically, matched loosely on house/street + area so the same place isn't saved twice; area is stored in addresses.line2. Staff notes on a customer show in Quick bill when their number is typed.

## D-19 Dashboard numbers (2026-12-02)

Net sales = order totals (GST included) of non-cancelled orders by placed time, in IST. "Today" compares with the same weekday last week up to the same time of day (a Monday is never judged against a Sunday); 7/30 days compare with the previous 7/30 days up to the same point. Figures are computed on read with SQL aggregates (no stored daily totals) — fine at this kitchen's volume; add a daily rollup table only if it gets slow. "Needs attention" is always right now, not the chosen period. Chart colours: brand red bars for the current period, #71717a line for the comparison (checked with the dataviz validator: contrast and colour-blind separation pass).

## D-20 Reports (2026-12-02)

Reports are built on request by the API (plain SQL/Prisma) and returned as JSON: typed columns, rows and totals. The browser shows them and turns the same JSON into CSV (shared `reportToCsv`) — no export queue, no files stored. Replaces the BullMQ/XLSX/PDF plan in spec §6 for P1: at this kitchen's volume (hundreds of orders a day) a year of orders is a few MB and comes back in well under a second; revisit if a report gets slow. Limits: 366 days and 20,000 rows per report. Sales figures leave cancelled orders out everywhere. GST summary covers invoiced orders only and treats sales as intra-state.

## D-21 Refunds (2026-12-02)

A refund is a payment row with a negative amount (so a cash-up of the Payments report nets out) plus orders.refunded_paise. amount_paid_paise stays what was collected; refundable = paid − refunded. Only owners and managers record refunds, always with a reason; staff give the money first, then record it (no payment gateway refunds until Razorpay in P2). Allowed on any paid order: in full after a cancel (the panel opens by itself), or in part as goodwill on a finished order. Sales figures are by order and are not reduced by goodwill refunds — the Refunded column shows them next to sales.

## D-22 Coupons (2026-12-02)

One rule set (packages/shared couponBlock + evaluateCoupon, API findUsableCoupon) decides whether a code works — the Quick bill preview and order creation always agree, and the website will reuse it. Uses are counted with a conditional UPDATE (used_count < total_limit) so the last use can't be taken twice, and given back when an order is cancelled. Per-customer limits count non-cancelled orders by phone number. Coupons are paused, never deleted (orders reference them). Dates are whole IST days; ends_at is stored as the start of the day after the last day. Banners/storefront sections are deferred to P2 with the website design.

## D-23 Hosting (2026-12-03)

Confirms D-02: admin (and later the website) on Vercel, API on Railway, data on Supabase Mumbai, Firebase only for push (FCM) and rider location. Railway over a VPS (no server upkeep for a live ordering system nobody looks after full-time) and over Fly.io (dashboard-driven, one company workspace with a project per client and per-client usage, built-in staging/production environments). Trade-off: Railway's nearest region is Singapore, so each query crosses to the Mumbai database (small, acceptable for counter use). The API ships as a Docker image (apps/api/Dockerfile) so it can move to Fly.io's Mumbai region or a VPS without code changes. Schema migrations stay a manual step before deploy; the API never migrates on start-up.

## D-24 Separate dev database (2026-12-03)

Two Supabase projects in Mumbai: `pfymhalgenovbfzfnhcp` = LIVE (Railway + Vercel only) and `ygpkaisgtstnlvmlsjwt` = DEV (local `pnpm dev`, browser tests, test orders). Local .env files point at DEV; live values are kept in ignored `.env.live` files. Every migration is applied to DEV first, checked, then to LIVE before the code that needs it is pushed. The API logs which project it is connected to at start-up. DEV was built from the repo's migrations + seed.sql and its schema fingerprint matched LIVE exactly.

## D-25 Shoopy import + dish photos (2026-12-03)

Menu comes from the client's Shoopy export (P1-19). `packages/db/scripts/import-legacy.ts`: `plan` writes data/legacy/review.csv (one row per size; same dish across Shoopy products/offline copies merged by name; sizes from the weight column or the name, e.g. "Gujje Kabab Half"; duplicates kept as keep=no rows with the reason), the client may edit it, `apply` loads it (needs `--project <ref>` matching the env file) and replaces the sample menu, `photos` copies Shoopy images into Storage. Categories flattened to one level (Shoopy sub category, else top level) because the admin menu has no tree yet. Shoopy stock (always 10) not imported → stock not tracked; GST 5% / HSN 996331 by default (Shoopy had none). Customers: only real ones with a phone (9; tests and "CASH/COUNTER/Guest" skipped); Shoopy "due" amounts go into notes. No order history (18 orders, mostly tests). /data is git-ignored (client data; repo is public).
Photos: public Storage bucket `menu` (migration 20261203000100), path `<store>/dishes/<product>/<uuid>`. The browser shrinks to ≤1600 px WebP and PUTs to a one-time signed URL from POST /v1/menu/photos (managers); the API only accepts photo URLs under this store's prefix and deletes photos removed from a dish. First photo = main. Menu list is A–Z by dish name (client request); categories start A–Z but can be reordered.

## D-26 Bill PDFs in the browser (2026-12-03)

"Download PDF" turns the on-screen print layout into a PDF in the browser (html2canvas-pro → jsPDF image PDF), loaded only when clicked. Same look as the print, no server work, no headless Chrome on Railway. Trade-off: text in the PDF is an image (not selectable/searchable). Move to a server-rendered text PDF only if the client needs searchable invoices or emails them automatically (P2 WhatsApp/email invoices). Printing opens in a pop-up frame on the page (PrintDialog), not a new tab, so keyboard saves aren't popup-blocked.
