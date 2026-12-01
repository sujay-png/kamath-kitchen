# Cloud Kitchen Platform — Build Spec

Agent brief. Terse by design. Follow decisions as stated; ask before changing any.

## 0. Context

- Client: cloud kitchen / caterer in Mangalore (KA, India). Veg South Indian menu: breakfast, lunch, pickles, sweets, bakery, dairy. Sells by weight variants (250g/500g/750g/1kg) and portions (Half/Full).
- **We are building the client's own custom system** — a bespoke order-management dashboard, customer website and delivery app, designed around this kitchen's workflow. It is NOT a clone or replica of any SaaS. The client currently uses a generic e-commerce SaaS; it was reviewed only to learn what the client relies on today (features, settings, data) and what slows staff down. Do not mirror its UI, naming, structure or copy. Own brand, own professional design.
- Client data today: ~800 product rows (many duplicates), 26 categories (6 top-level, nested subcats), ~44 orders lifetime, mostly COD, delivery + pickup, single location.
- **Deliverables, in priority order:**
  1. **Admin dashboard** (web) — orders, billing, menu, customers, delivery, reports, settings. Build first.
  2. **Customer website** (web storefront) — browse, order, pay, track. Customer Android app (Expo) after the website, reusing its API.
  3. **Delivery app** (rider Android APK).

## 1. Key client requirements (priority)

1. **Orders + Invoices unified in ONE screen.** In the current tool they are separate lists with separate numbers and separately tracked payment status → staff confusion. In ours: an invoice is a document generated from an order; payment is recorded once on the order.
2. **Fewer clicks per order.** One obvious primary action per order state. Target: new order → delivered in ≤4 clicks.
3. Professional, clean theme (storefront + admin). Mobile-first storefront.
4. Customer e-commerce storefront (menu browse, variants, cart, checkout, order tracking).
5. Counter/walk-in billing (POS) in the same Orders screen.

## 2. Stack (decided)

| Layer                    | Choice                                                                                                                                                |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language                 | TypeScript everywhere                                                                                                                                 |
| Monorepo                 | pnpm workspaces + Turborepo                                                                                                                           |
| Storefront               | Next.js (App Router, SSR/ISR for SEO), Tailwind, shadcn/ui                                                                                            |
| Admin                    | Next.js (separate app), Tailwind, shadcn/ui, TanStack Table/Query                                                                                     |
| Mobile (customer, rider) | React Native + Expo (EAS Build → APK/AAB), Expo Router                                                                                                |
| API                      | NestJS on Railway or Render (always-on, no cold starts)                                                                                               |
| DB                       | Supabase Postgres (Mumbai region), Prisma ORM, migrations via Prisma                                                                                  |
| Auth                     | Supabase Auth (customers: phone OTP; staff: email+password)                                                                                           |
| OTP delivery             | WhatsApp Cloud API (Meta) via Supabase **Send SMS Hook** → NestJS endpoint. SMS fallback deferred (Firebase Phone Auth or 2Factor/Fast2SMS+DLT later) |
| Realtime                 | Supabase Realtime (Postgres changes on orders, RLS-scoped)                                                                                            |
| Rider live location      | Firebase Realtime Database (ephemeral, high-frequency) — phase 2                                                                                      |
| Push                     | Firebase Cloud Messaging via Expo Notifications                                                                                                       |
| Jobs/cron                | BullMQ + Redis (Railway) or @nestjs/schedule for light jobs                                                                                           |
| Payments                 | Razorpay (UPI/cards/netbanking), webhooks → NestJS. COD supported                                                                                     |
| Messaging                | WhatsApp Cloud API template messages for order updates                                                                                                |
| Maps                     | Google Maps Platform or Ola Maps (geocode, map-pin address, distance)                                                                                 |
| Storage                  | Supabase Storage (product images), image transforms via Next/Image                                                                                    |
| Hosting                  | Vercel (storefront, admin), Railway/Render (API, Redis), Supabase                                                                                     |
| Observability            | Sentry (all apps), pino logs                                                                                                                          |

## 3. Architecture

```
[Storefront Next.js]  [Admin Next.js]  [Customer Expo]  [Rider Expo]
        \                 |                 |               /
         \---- HTTPS REST (OpenAPI) -> [NestJS API] -------/
                              |            |         \
                       [Supabase PG]   [Redis/BullMQ]  [Razorpay, WhatsApp, FCM, Maps]
                              |
              Supabase Realtime -> admin/kitchen/customer subscribe to order changes
Rider app -> Firebase RTDB (location) -> admin map + customer tracking (phase 2)
```

Rules:

- **NestJS is the only writer** of business data. Clients never write tables directly. Supabase client SDK used in apps only for auth session + realtime subscriptions + image upload (signed URLs from API).
- API verifies Supabase JWT (JWKS). Roles in `staff_members.role` / JWT custom claim.
- RLS enabled on all tables; realtime reads limited: customer sees own orders, staff see store orders.
- OpenAPI generated from NestJS (Swagger) → typed client generated into `packages/api-client` (orval or openapi-typescript).
- Money = integer paise. Time = UTC in DB, display Asia/Kolkata.
- Idempotency keys on order create + payment webhooks.

## 4. Monorepo layout

```
apps/
  storefront/   Next.js customer site
  admin/        Next.js admin panel
  api/          NestJS
  customer-app/ Expo
  rider-app/    Expo (phase 2)
packages/
  db/           Prisma schema, migrations, seed
  api-client/   generated typed client + TanStack Query hooks
  ui/           shared design tokens (Tailwind preset), web components
  shared/       zod schemas, enums (order status etc.), money/GST utils
```

## 5. Data model (core; Prisma)

Multi-tenant ready: every table has `store_id` (one store now; allows more kitchens/brands later).

- **Store**: name, slug, logo, favicon, legal_name, business_type, gstin, fssai_no, address, lat/lng, contact phone/email/whatsapp, socials, settings (JSONB, typed by zod: checkout, delivery, payments, invoice, notifications, login, display).
- **Location** (optional, phase 3): address, lat/lng, zones. Orders route by zone.
- **StaffMember**: user_id (Supabase), role: `owner|manager|cashier|kitchen|rider`, active.
- **Customer**: user_id?, name, phone (unique per store), email?, gstin?, wallet_balance, notes, created_via (`online|counter|manual`).
- **Address**: customer_id, label, line1, line2, landmark, city, state, pincode, lat/lng.
- **Category**: parent_id (tree, 2 levels), name, slug, image, sort, visible.
- **Product**: name, slug, description, images[], veg flag, status (`active|hidden|archived`), tax_rate (e.g. 5), hsn, categories (m2m), tags, available_from/to (time-of-day e.g. breakfast 7–11), sort.
- **Variant**: product_id, name (e.g. "1 kg", "Half"), option values {weight|portion}, sku, price, mrp, stock (nullable = untracked), low_stock_threshold, is_default.
- **AddonGroup / Addon** (phase 2): extras like ghee, extra chutney.
- **Collection** (storefront sections): type `product_grid|banner|mini_banner|html|category_grid`, items, sort, visible.
- **Banner**: image (desktop+mobile), link, sort, active window.
- **Coupon**: code, type `flat|percent`, value, max_discount, min_order, scope (`order|category|product`), per_customer_limit, total_limit, customer_ids?, starts/ends, active.
- **ShippingZone**: name, type `radius|polygon|pincodes`, geometry/pincodes, fee, free_above, min_order, eta_minutes, active.
- **Order** (single source of truth; covers online, counter/POS, phone/WhatsApp):
  - number (`ORD-000123`, per-store sequence), channel `online|counter|phone`, fulfilment `delivery|pickup|dine_in`
  - customer_id?, guest name/phone, address snapshot (JSONB), scheduled_for?
  - status (see §6), payment_status `unpaid|partially_paid|paid|refunded|partially_refunded`, payment_mode `cod|online|cash|upi|card|wallet`
  - subtotal, discount, coupon_id, delivery_fee, packaging_fee, tax_total, round_off, total, amount_paid, amount_due (all paise)
  - rider_id?, delivery_otp (hashed), notes (customer), internal_note
  - kot_printed_at, invoice_no?, invoice_issued_at?, cancel_reason, source meta (utm)
- **OrderItem**: order_id, variant_id, name/variant snapshot, qty, unit_price, tax_rate, hsn, discount, line_total, kitchen_status? (phase 2).
- **OrderEvent**: order_id, type (status_change, payment, note, print, notify), from/to, actor, payload, at. Powers the activity timeline + audit.
- **Payment**: order_id, mode, amount, provider (`razorpay|manual`), provider_ref, status, received_by, at. Refunds = negative rows with refund_ref.
- **Invoice number sequence**: per store per financial year, gapless, assigned when order is invoiced (on confirm by default). Format configurable: `{PREFIX}-{FY}-{seq}` e.g. `KFE-2627-00042`.
- **Cart** (abandoned carts): customer_id/session, items, updated_at, recovered_order_id.
- **Notification log**: channel, template, to, status, provider_ref.
- **Wishlist** (low priority).
- Later: Purchase (supplier bills), Estimate/Quotation (catering quotes → convert to order), Blog posts, CMS pages.

## 6. Order lifecycle (food-optimised; no parcel/package/ship steps)

```
new ──accept──> preparing ──mark ready──> ready ──(delivery) dispatch──> out_for_delivery ──deliver(OTP)──> delivered
  \                                          └──(pickup) hand over───────────────────────────────────────> picked_up
   └─reject/cancel──> cancelled   (cancel allowed until out_for_delivery; refund flow if paid)
counter (POS) orders: created as `delivered`/`picked_up` + paid in one step.
```

- Single primary button per state: Accept → Ready → Dispatch/Hand over → Delivered. Secondary: Cancel, Edit, Print, Assign rider.
- Settings: auto-accept paid online orders (default on), auto-accept COD (off), auto-print KOT on accept.
- Each transition writes OrderEvent, triggers notifications (§10), pushes realtime.
- Payment is independent of status but shown together. COD → "Collect ₹X" chip; marking delivered prompts "Cash collected? [Yes, cash] [UPI] [Not yet]".
- Returns: not needed for food; support cancel + refund only.

## 7. Admin panel (apps/admin)

Navigation (lean):

1. **Dashboard** — today: sales, orders, AOV, pending actions, live order counts per status, sales chart (today vs yesterday), gross→discounts→charges→net breakdown, low stock, top items.
2. **Orders** (the unified workspace — most important screen)
   - Tabs: `Active` (board) · `All` (table) · `Invoices` (filter of invoiced orders; same records) · `Abandoned carts`.
   - Board view: columns New / Preparing / Ready / Out for delivery; cards with timer, items, total, payment chip, primary action button. New-order sound + browser notification, realtime.
   - Table view: search, filters (date, status, payment status/mode, channel, fulfilment), bulk actions (accept, print KOT, print invoice, export).
   - Order drawer (side panel, not new page): customer + address + map link, items, bill breakdown, payment section (record payment / refund), rider assign, timeline (OrderEvent), actions, Print (KOT / invoice A4/A5/thermal 58/80mm), share invoice on WhatsApp, download PDF.
   - **New order / Quick bill (POS)** button: same drawer; customer search-or-guest, product search + barcode, qty, discount, charges, payment mode, Save & Print. Keyboard-first (F2 new bill, / search, Enter add, Ctrl+P print).
   - Invoice = rendered view of order; no separate invoice entity UI.
3. **Menu** (catalog): products with inline variants (one product, many variants — fixes the duplicate-product problem in the client's current data), categories (drag reorder, nesting), add-ons, availability toggle (sold out today), time-slot availability, bulk edit price/stock, CSV import/export, images.
4. **Customers**: list, profile (orders, LTV, addresses, wallet), notes, export.
5. **Marketing**: coupons, banners, storefront sections (collections), announcement bar.
6. **Reports**: orders, order items, daily sales summary, payments, GST sales (HSN-wise), GSTR-1 export, customers, rider deliveries, abandoned carts. Formats CSV/XLSX/PDF. Async generation (BullMQ) + "recent exports" list.
7. **Riders** (phase 2): riders list, live map, assignments, COD cash-in-hand reconciliation.
8. **Settings** (grouped, one page per group):
   - Store: details, legal (GSTIN, FSSAI), address, contact, socials, domain
   - Storefront: theme colours/logo, header, footer, SEO, policies/pages, about us
   - Checkout: min order, rounding, tax display, cart note, guest checkout
   - Delivery: zones (radius/polygon/pincode), fees, free-above, prepaid free delivery, delivery/pickup modes, map-pin address, delivery OTP (show on order page / WhatsApp), operating hours & holidays, prep time / ETA
   - Packaging charge: off | per order | per item | by order value
   - Payments: COD on/off, online on/off (Razorpay keys), payment-mode rules (fee on small COD, discount on prepaid), auto refund on cancel, bank details/UPI QR on invoice
   - Invoices: layout (A4, A5, thermal 58/80), prefix/numbering, note, terms, signature, logo on thermal
   - Notifications: matrix of events × channels (WhatsApp/SMS/email/push) for customer and staff
   - Login: browse-first vs force sign-in, guest checkout, OTP channel
   - Staff & roles
   - Integrations: webhooks out, analytics (GA4, Meta pixel), scripts

Roles: owner (all), manager (all but billing/staff), cashier (orders/POS/customers), kitchen (board: accept/ready only), rider (rider app only).

## 8. Storefront (apps/storefront) + customer app

Pages: Home (hero banners, category tiles, curated sections, best sellers) · Category (subcat chips, veg filter, sort) · Product (images, variant selector e.g. weight chips, qty, add-ons, Add to cart / Buy now) · Search · Cart (bill details, coupon, min-order msg, delivery/pickup toggle) · Checkout (OTP login or guest, address via form or map pin, delivery slot/ASAP, payment COD/online) · Order status (live timeline, rider, delivery OTP, invoice download, cancel if allowed) · Account (orders, addresses, wishlist, wallet) · CMS pages (about, policies, contact) · Floating WhatsApp button.
Requirements:

- Mobile-first, Lighthouse ≥90, SSR/ISR product+category pages, JSON-LD (Product, Restaurant), sitemap, OG images.
- "Select your location" → zone check → show deliverable/ETA/fee before cart.
- Store open/closed state + scheduled ordering when closed.
- Sold-out and time-slot-unavailable items shown disabled.
- Customer Expo app: same flows, push notifications, saved addresses, reorder. Shares api-client + shared packages.

## 9. Rider app (phase 2)

Login (staff phone OTP) · assigned orders list · order detail (address, map nav deep link, call customer, COD amount) · Picked up / Delivered with OTP entry · cash collected · live location to Firebase RTDB while on duty · daily earnings/COD summary.

## 10. Notifications

Events: otp, order_placed, order_accepted, order_ready (pickup), out_for_delivery (with rider + OTP), delivered, cancelled, refund_processed, invoice (PDF link). Staff: new_order (push to admin PWA/app + sound), low_stock daily digest.
Channels: WhatsApp templates (primary), FCM push (apps), email (optional, Resend/SES). All sends via BullMQ queue with retry; logged in NotificationLog.

## 11. Payments

- Razorpay Orders API: API creates RZP order on checkout → client completes → webhook `payment.captured` is the source of truth (verify signature, idempotent) → Payment row → order paid → auto-accept if enabled.
- Unpaid online orders auto-cancel after 15 min (job).
- Refunds via Razorpay API from order drawer; partial supported.
- Manual payments (cash/UPI/card) recorded from drawer/POS.

## 12. GST & invoices

- Per-item tax rate + HSN. Intra-state → CGST+SGST split; inter-state → IGST (by place of supply).
- Store setting: prices inclusive or exclusive of tax.
- Invoice PDF server-side (React-PDF or Puppeteer on API); thermal print via browser print CSS (58/80mm) from admin.
- Gapless invoice numbers per financial year (DB sequence row with `SELECT … FOR UPDATE`).

## 13. Importing the client's existing data

- Client exports from their current tool's Reports: Products CSV, Customers, Orders with items (CSV/XLSX).
- Script `packages/db/scripts/import-legacy.ts`: dedupe products by normalised name → merge weight/portion duplicates into one product with variants; drop offline duplicates after owner review (output a review CSV first). Map categories tree. Import customers (phone as key). Optionally import past orders as read-only history.
- Download and re-host product images to Supabase Storage.

## 14. Phases (priority: admin → customer → delivery)

- **P1 — Admin dashboard:** monorepo + db schema, API core, staff auth + roles, menu mgmt (products/variants/categories/images), unified Orders workspace (board + table + drawer), POS quick bill + phone/WhatsApp manual orders, invoices/print (A4 + thermal 80mm), payments recording, customers, delivery zones/fees settings, coupons, banners/storefront sections (managed here, shown in P2), dashboard, core reports (orders, items, daily sales, GST), legacy data import, realtime + new-order alerts, rider assignment by name/phone (manual until P3). Usable on its own: staff run counter + phone orders from day one.
- **P2 — Customer website:** storefront (browse→cart→checkout), customer WhatsApp OTP login, address/map pin + zone check, COD + Razorpay, live order status page, WhatsApp order notifications, SEO. Then customer Expo app (same API) + push.
- **P3 — Delivery app:** rider Expo app (§9), auto/manual assignment, live location (Firebase RTDB), delivery OTP, COD cash reconciliation, admin live map, customer live tracking.
- **Later:** add-ons, KOT kitchen display mode, abandoned cart recovery, payment-mode rules, wallet, GSTR-1, estimates/catering quotes, purchases, multi-location/brands, aggregator sync (Swiggy/Zomato via UrbanPiper), loyalty.

## 15. Conventions

- Strict TS, ESLint + Prettier, zod for all external input (DTOs mirror zod via nestjs-zod).
- REST, plural resources, cursor pagination, `?filter` params; errors `{code,message,details}`.
- Prisma transactions for order create/status/payment; status changes only via `OrderService.transition(orderId, action, actor)` enforcing §6.
- Feature folders in NestJS: `orders`, `catalog`, `customers`, `payments`, `delivery`, `promotions`, `notifications`, `reports`, `settings`, `auth`, `riders`.
- Tests: unit (order state machine, pricing/tax calc, coupon rules — must be 100% covered), e2e for checkout + payment webhook.
- Pricing calc lives in `packages/shared/pricing.ts`, used by API (authoritative) and clients (preview).
- Env per app via `.env.example`; never commit secrets.
- UI: accessible (WCAG AA), light theme primary + dark admin option; design tokens in `packages/ui`.

## 16. Non-goals / don'ts

- This is a custom build for one client, not a SaaS clone. Don't mirror any existing platform's UI, wording, brand or assets.
- Don't model "packages/shipments" for food orders (no courier flow in P1).
- Don't create separate products for each weight — use variants.
- Don't let clients write directly to DB tables.
- Don't keep a separate invoice list/payment state — invoices derive from orders.
