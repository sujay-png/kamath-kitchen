-- Lock every app table behind Row Level Security.
-- The NestJS API connects as the table owner and is the only writer (AGENTS.md hard rule).
-- Browser/app clients using the anon or authenticated keys get no access until explicit
-- read policies are added (e.g. for Supabase Realtime on orders in P1-10).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'stores', 'staff_members', 'customers', 'addresses', 'categories', 'products',
    'product_categories', 'variants', 'orders', 'order_items', 'order_events', 'payments',
    'store_counters', 'coupons', 'shipping_zones'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
