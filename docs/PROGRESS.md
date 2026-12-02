# Progress

## Now

- Phase: P1 (admin dashboard). `main` has P1-01…P1-11, P1-13…P1-15, P1-17, P1-18; P1-12 on branch feat/p1-12-refunds (not merged yet).
- Next task: P1-16 Marketing (coupons; banners/storefront sections managed here for P2), then P1-19 legacy import (needs client export), P1-20 deploy.
- DB has 0 orders; next real order #79, first invoice KFE-2627-00001. Owner kamathfoodadmin@gmail.com. Run: `pnpm dev` from the project folder; if API changes don't show up, restart `pnpm dev` (nest watch can serve a stale build).
- Owner to-do: Supabase → Authentication → leaked-password protection; enter GSTIN/FSSAI/phone in Settings → Store details; add SUPABASE_SECRET_KEY to apps/api/.env for staff invites.
- In progress: —
- Last reviewed sha: —
- Dev: `pnpm install` · `pnpm dev` (admin :3000 — or :3001 if busy, then set CORS_ORIGINS to include it — API :4000, health at /health) · `pnpm lint|typecheck|test|build`.
- Blockers: Razorpay test keys, Meta WhatsApp Cloud API app + approved OTP template, client data export (products/customers/orders CSV).

## P1 — Admin dashboard (spec §5–7, §10–13)

- [x] P1-01 Monorepo scaffold: pnpm + Turborepo, apps/admin, apps/api, packages/{db,shared,ui,api-client}, TS strict, ESLint/Prettier, CI (lint+typecheck+test)
- [x] P1-02 Design tokens + base UI kit in packages/ui from design/preview.html (colors, type, buttons, chips, tags, cards, drawer, table)
- [x] P1-03 Prisma schema v1 (§5) + migrations + seed (sample menu) on Supabase
- [x] P1-04 API core: NestJS modules skeleton, Supabase JWT guard, roles guard, zod validation, Swagger → api-client generation
- [x] P1-05 Staff auth in admin (email+password), role-based nav, staff management
- [x] P1-06 Shared pricing/GST utils (packages/shared) + 100% unit tests
- [x] P1-07 Menu: categories tree (drag order), products with variants, images (Supabase Storage), availability/sold-out, time slots
- [x] P1-08 Order domain: OrderService.transition state machine (§6) + OrderEvent + tests
- [x] P1-09 Orders workspace UI: live board, table view, filters, order drawer
- [x] P1-10 Realtime: Supabase Realtime subscriptions, new-order sound + browser notification
- [x] P1-11 Quick bill (POS) + manual phone/WhatsApp orders, keyboard shortcuts
- [x] P1-12 Payments: record cash/UPI/card, COD collection on deliver, refunds (owner/manager; full after cancel or part as goodwill; negative payment rows; refunded column in reports; dashboard flag)
- [x] P1-13 Invoices: gapless FY numbering, kitchen ticket + bill on one 80mm slip with tear line (client request), 80mm bill, A4 tax invoice / PDF, print audit trail
- [x] P1-14 Customers: list (search, sort, pages), profile (totals, unpaid, latest orders, notes, GSTIN), address book, returning-customer lookup in Quick bill
- [x] P1-15 Settings: store details (GSTIN/FSSAI/contact/address/invoice prefix), delivery fee/free-above/minimum/areas, pickup on/off, weekly hours, round-off + bill footer, live accepting-orders switch (payments → P1-12/P2; packaging/notifications deferred)
- [ ] P1-16 Marketing: coupons, banners, storefront sections
- [x] P1-17 Dashboard KPIs + sales chart + top dishes + low stock (+ channels, sales breakdown, needs-attention; live refresh)
- [x] P1-18 Reports: daily sales, orders, dishes sold, payments, GST summary (HSN/rate, CGST/SGST), customers — on-screen + CSV (XLSX/PDF + GSTR-1 JSON deferred; no BullMQ, see D-20)
- [ ] P1-19 Legacy import script (dedupe products → variants, review CSV first)
- [ ] P1-20 Deploy: admin → Vercel, API → Railway, envs, Sentry; UAT with client

## P2 — Customer website (spec §8, §10–11)

- [ ] P2-01 apps/storefront scaffold + SEO base
- [ ] P2-02 Home, category, product (variant sheet), search
- [ ] P2-03 Location/zone check, cart, coupons
- [ ] P2-04 WhatsApp OTP login (Supabase Send SMS Hook → API → Meta)
- [ ] P2-05 Checkout: address (form + map pin), COD + Razorpay (webhook source of truth)
- [ ] P2-06 Order tracking page (realtime), invoice download, cancel rules
- [ ] P2-07 WhatsApp order notifications (templates, BullMQ)
- [ ] P2-08 Account: orders, addresses, reorder
- [ ] P2-09 Customer Expo app (reuses api-client) + FCM push

## P3 — Delivery app (spec §9)

- [ ] P3-01 apps/rider-app Expo scaffold, staff OTP login
- [ ] P3-02 Assigned orders, navigation deep link, call customer
- [ ] P3-03 Pickup/deliver with OTP, cash collected
- [ ] P3-04 Live location → Firebase RTDB; admin live map; customer tracking map
- [ ] P3-05 Auto/manual assignment, COD reconciliation report

## Follow-ups

- Quick bill: coupon is only checked on save (no preview of the discount yet).
- Customers: wallet balance column unused until P2; profile shows the latest 20 orders only (full history via Reports → Orders).
- Reports: CSV only (opens in Excel). XLSX/PDF, GSTR-1 JSON (B2B/B2CS tables), rider and abandoned-cart reports not built. GST summary assumes intra-state (CGST+SGST); inter-state/IGST to add when the website takes out-of-state orders.
- Settings: "Accepting orders" and opening hours are stored and shown but not yet enforced on staff-made orders (they matter for the website in P2). Delivery is one flat fee for now; distance-based zones (shipping_zones table) not built.
- Quick bill: no barcode scanning yet (products have no barcodes).

- Realtime does not send DELETE events (Supabase cannot filter deletes by store). Orders are never deleted in the app (only cancelled), so boards only go stale after manual DB deletes — press Refresh.

- Dish photos: upload to Supabase Storage (bucket + signed upload URL from API) — not built yet; `products.images` column is ready.
- Menu: category add/rename uses the browser prompt dialog — replace with an inline form when polishing.
- Menu: time-of-day availability (breakfast window) is stored per category but not editable in the UI yet.

- Customer website + mobile design v2 NOT approved — redesign before P2 starts. Admin layout approved to build.

## Log

2026-12-01 P0 — spec written (docs/BUILD_SPEC.md), design preview built (design/preview.html), agent handoff docs set up.
2026-12-01 P0 — design v2: clean food-delivery-style website (desktop+mobile), checkout, tracking; admin orders/list/drawer, dashboard, menu, quick bill. Verify: open design/preview.html; direct links #!a-orders, #!s-menu&m (mobile), #!s-checkout.
2026-12-01 P1-01 done — pnpm 11 + Turborepo monorepo; apps/admin (Next 16, Tailwind 4), apps/api (NestJS, /health, vitest+swc), packages/shared (money, order enums), stubs db/ui/api-client, CI. verify: pnpm lint && pnpm typecheck && pnpm test && pnpm build
2026-12-01 P1-02 done — packages/ui: Tailwind 4 tokens (src/tokens.css), Button/IconButton, quiet Status + Meta (replaces tinted pills), Input/Kbd, Switch, Segmented, Card/PageHeader/EmptyState, Table, Drawer (<dialog>), Money, VegMark, Meter; 6 tests. Admin showcase at /ui. verify: pnpm -F @kfe/ui test && pnpm build, then pnpm -F @kfe/admin dev → http://localhost:3000/ui
2026-12-01 P1-03 done — Prisma 7 schema (15 tables, enums, paise/bps conventions), migrations init + enable_rls + fk_indexes applied to Supabase pfymhalgenovbfzfnhcp via connector, idempotent seed.sql (store, 5 categories, 17 dishes, 27 sizes, KFE100, order counter 78). Advisors: only intentional "RLS no policy" notes. Also: admin console shell + routes. verify: pnpm -F @kfe/db build; Supabase list_tables; pnpm -F @kfe/admin dev → /orders
2026-12-01 P1-04 done — API core: env validation (zod), PrismaService over @kfe/db, global AuthGuard (Supabase ES256 JWKS via jose, issuer+audience checked, staff lookup cached 60s, @Public/@Roles/@CurrentStaff), ZodPipe, error filter {code,message,details}; endpoints GET /health (db ping, 503 when down), /v1/me, /v1/store, /v1/menu; packages/api-client typed fetch client. 10 API + 3 client tests. Live check: menu read from Mumbai DB in ~250ms. verify: pnpm test; pnpm -F @kfe/api build && pnpm -F @kfe/api start → curl localhost:4000/health
2026-12-01 P1-05 done — Admin: Supabase email+password login (/login), invite landing (/set-password), Next 16 proxy.ts redirects signed-out users (getClaims), StaffProvider loads /v1/me (no-access + offline screens), role-filtered nav + per-page access (ROLE_ACCESS in shared), sign out. API: GET/POST/PATCH /v1/staff (invite via Supabase admin, rules: only owners make/change owners, no self role/access change, keep ≥1 active owner), StaffCache invalidation. Settings index + Settings → Staff & roles page. 16 API tests. verify: pnpm test; run API + admin, visit /orders signed out → /login
2026-12-01 P1-06 done — packages/shared/src/pricing.ts: priceOrder (tax-inclusive default, coupon spread across lines, CGST/SGST vs IGST, fee GST, round-off), evaluateCoupon, allocate; 22 tests, 100% coverage enforced in vitest.config. verify: pnpm -F @kfe/shared test
2026-12-01 P1-07 done — API: POST/PUT /v1/menu/dishes (sizes create/update/delete in one transaction, unique slugs), PATCH /v1/menu/sizes/:id (sold-out/stock/price; cashiers allowed), categories create/update/reorder; GET /v1/menu returns categoryIds+hsnCode, archived hidden. Admin /menu: category rail (reorder, hide, rename, add), search + filters, per-size sold-out switches (optimistic), stock text, add/edit dish drawer with sizes editor, GST/HSN, remove (archive). Verified live in browser + DB. verify: pnpm -F @kfe/api test; /menu
2026-12-01 P1-08 done — shared order-machine (actions accept/mark_ready/dispatch/hand_over/deliver/cancel, primaryAction, IST financial year, invoice format; 100% covered). API /v1/orders: list (board/list, search, counts), detail, create (counter/phone; stock reserve, customer upsert by phone, coupon rules, priceOrder, order no. + invoice counters), actions (optimistic lock, invoice on accept, rider on dispatch, cash collect on close, cancel restores stock), payments (part/full). order_items.position migration. Live flow test passed + data restored. verify: pnpm test; live script pattern in log
2026-12-01 P1-09 done — Admin /orders: stats strip, board (cards with age meter, quiet payment text, one primary button; dispatch/collect open the panel), list view by day with search, order panel (progress, customer call/WhatsApp, items & bill, payments + record payment, activity, cancel with reason). Polls every 10s. Tested in browser with 4 temporary orders (removed). verify: /orders
2026-12-01 merge — main fast-forwarded to feat/p1-08-orders (P1-01…P1-09); lint/typecheck/63 tests/build green on main.
2026-12-01 P1-10 done — migration orders_realtime: private.is_store_staff() + SELECT policy on orders for active staff, orders added to supabase_realtime publication (anon gets [] via REST; helper not exposed). Admin LiveOrdersProvider: Realtime postgres_changes on orders (store filter) → debounced refetch from API, chime (Web Audio) + desktop notification for new orders, sidebar badge with new-order count, live/connecting/offline indicator, 60s fallback poll, sound toggle saved per browser. Orders page reloads on change (no 10s polling). Tested: server-created order appeared without reload + chime; server-side accept moved card to Preparing; test data removed. verify: /orders shows "Live"
2026-12-01 P1-11 done — Admin /quick-bill: dish tiles from live menu (search with Enter-to-add, category chips, inline size picker, sold-out/low-stock, in-bill counts), bill panel (Counter / Phone·Pickup / Phone·Delivery, phone+name, address for delivery, qty steppers, auto delivery fee editable, GST preview via shared priceOrder, coupon + kitchen note, Cash/UPI/Card/Pay later, send-straight-to-kitchen switch), save via POST /v1/orders (Ctrl+Enter), field errors from API, hold/resume bills (browser storage, max 10). Bug found in test and fixed: switching order type now resets payment default (phone = Pay later). Tested in browser: delivery #79 ₹360 + counter #80 ₹60 saved with invoices, appeared live on board; test data removed. verify: /quick-bill
2026-12-01 P1-13 done — /print/[id]?kind=combined|receipt|kot|invoice&auto=1 (browser print, 80mm @page or A4). Combined = kitchen ticket (big order no., type, items, notes, no prices) + dashed ✂ tear line + customer bill (store header, invoice no., items, totals, GST 5% split CGST/SGST, payment line) — requested by client so the top can be torn off for the kitchen. A4: HSN/SAC, taxable/GST per line, tax summary by rate, amount in words (shared words.ts, Indian lakh/crore, 100% covered). "Tax Invoice" title only when store GSTIN is set. API: order lines now include discount/taxRateBps/hsnCode; POST /v1/orders/:id/printed logs a "printed" event and stamps kotPrintedAt. Print button in order panel; Quick bill "Print after saving" switch (opens tab on click to avoid popup blockers) + reprint link. Tested in browser with a temp order (removed). verify: open any order → Print
2026-12-02 P1-15 done — shared store-settings (zod defaults, readSettings tolerant of bad JSON, deliveryFeeFor, openNow in IST, formatHHMM) + UpdateStoreSchema (GSTIN/FSSAI/pincode/prefix checks; blanks → null). API: GET /v1/store returns settings with defaults; PATCH /v1/store (owner/manager); order create refuses delivery/pickup when off (counter exempt), enforces delivery minimum, rounds when on. Admin: Settings → Store details, Settings → Ordering & delivery, sidebar Accepting-orders switch saves + "Closes 9:30 PM" from today's hours, Quick bill fee from settings + Round off line, bill footer note from settings; useStore() shared cache. Bug found in browser test and fixed: regexes had lost their backslashes (real pincodes were refused) — test with real values added. Tested in browser: bad GSTIN/fee refused, saves OK, accepting switch off→reload→on, Quick bill fee ₹30. Store data left as it was. verify: pnpm -F @kfe/shared test; /settings/store, /settings/ordering
2026-12-02 P1-14 done — shared customer-contracts (list query/rows, detail, lookup, UpdateCustomer with GSTIN check, SaveAddress, sameAddress). API /v1/customers (manager/cashier): list (one SQL query with order count, spent, last order; search name/phone; sort recent/orders/spent/name; 50 per page), detail (totals, cancelled, unpaid on finished orders, addresses, latest 20 orders), lookup?phone=, PATCH, address add/edit/remove (keeps one default). Phone delivery orders save new addresses to the customer's book (deduped). Admin: /customers list, /customers/[id] profile (Call/WhatsApp, stats, orders open the order panel, details + staff notes, address book), Quick bill shows returning customer + note, fills name and default address, saved-address chips. Tested in browser with temp order #79 (new → returning, search, note, add/default/remove address); test data removed, counters + stock restored. verify: pnpm test; /customers, Quick bill phone 10 digits
2026-12-02 P1-17 done — shared dashboard.ts (IST windows: today vs same weekday last week up to the same time; 7/30 days vs the previous 7/30; percentChange; DashboardSchema; tested). API GET /v1/dashboard?range= (owner/manager): per-hour/day sales for both windows in one SQL query, channels + gross→net breakdown, top 5 dishes, right-now attention counts (new, ready, out, finished-but-unpaid, sold out), low stock. Admin /dashboard: 4 KPI cards with change, sales chart (brand bars = this period, grey line = comparison, hover tooltip, hidden table for screen readers; colours validated), channels, breakdown, top dishes, needs attention, running low; refreshes on every order change. Also: Menu table now has separate aligned columns (Available · Size · Price · Stock today) and shows "Bestseller" as text instead of an unexplained star (client feedback). Tested with 8 temp orders (numbers 9001–9008) — all totals matched by hand; removed. verify: /dashboard, /menu
2026-12-02 P1-18 done — shared reports.ts (kinds + labels, IST day bounds, max 366 days / 20k rows, ReportSchema of typed columns + rows + totals, reportToCsv: rupees with 2 decimals, IST times, quoting, formula-injection guard; tested). API GET /v1/reports/:kind?from&to (owner/manager): sales (per IST day), orders (every order; totals skip cancelled), items (dish + size), payments (received only, who took it), gst (invoiced non-cancelled orders by HSN + rate, item tax per line exactly as billing, fees line carries the rest so totals match bills; CGST rounds down like the printed bill), customers (all, lifetime). Admin /reports: report list, date presets (today … this financial year) + custom dates, table with totals (first 200 rows), Download CSV with BOM for Excel. Tested with temp orders 9101–9103 + customer + payment: every figure matched by hand, CSV bytes checked; removed. verify: /reports
2026-12-02 P1-12 done — migration 20261202000100_order_refunded (orders.refunded_paise, applied via connector). Shared RecordRefundSchema; order detail bill has refundedPaise + refundablePaise; cancelled orders now show no amount due. API POST /v1/orders/:id/refunds (owner/manager; reason required; amount ≤ paid − refunded; optimistic lock on refunded_paise; negative payment row + refund_recorded event; payment status refunded / partially_refunded). Admin: order panel refund form (opens by itself on cancelled paid orders, "Give a refund…" link otherwise), refunds listed in red, payment labels Refund due / Refunded / Part refunded / Not paid; Dashboard "Cancelled, refund not given yet"; Reports: Refunded column in Daily sales + Orders, refunds as minus rows in Payments. Also: counter payments now show their amount in the activity log; bestseller star removed from Quick bill tiles. Tested end to end in a background tab (paid counter bill → cancel → over-refund blocked → ₹40 cash + ₹25 UPI → dashboard + reports checked); bug found and fixed (reason not pre-filled after cancelling with the panel open). Test data removed. verify: cancel a paid order → refund in its panel
