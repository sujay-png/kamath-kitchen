-- Development seed: the store, its categories and a sample of the real menu with sizes.
-- Idempotent: safe to run again (upserts on natural keys). Full menu comes from the legacy import (P1-19).
-- Prices are integer paise. Breakfast window 07:00–11:00 = 420–660 min.

BEGIN;

INSERT INTO stores (slug, name, legal_name, phone, whatsapp, address_line1, city, state, pincode, invoice_prefix, settings, updated_at)
VALUES ('kamath-food-express', 'Kamath Food Express', 'Kamath Caterers', NULL, NULL,
        'Near Chitra Junction, Dongerkery Road', 'Mangaluru', 'Karnataka', '575003', 'KFE',
        '{"checkout":{"minOrderPaise":0},"delivery":{"defaultFeePaise":3000,"freeAbovePaise":49900},"invoice":{"layout":"thermal_80"}}',
        now())
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, updated_at = now();

WITH s AS (SELECT id FROM stores WHERE slug = 'kamath-food-express')
INSERT INTO categories (store_id, name, slug, sort_order, available_from_min, available_to_min, updated_at)
SELECT s.id, c.name, c.slug, c.sort, c.f, c.t, now()
FROM s, (VALUES
  ('Breakfast', 'breakfast', 1, 420, 660),
  ('Lunch', 'lunch', 2, 720, 900),
  ('Sweets & Payasa', 'sweets-payasa', 3, NULL, NULL),
  ('Pickles & Podi', 'pickles-podi', 4, NULL, NULL),
  ('Bakery', 'bakery', 5, NULL, NULL)
) AS c(name, slug, sort, f, t)
ON CONFLICT (store_id, slug) DO UPDATE SET name = EXCLUDED.name, sort_order = EXCLUDED.sort_order, updated_at = now();

-- products: (slug, name, description, category slug, bestseller, sort)
WITH s AS (SELECT id FROM stores WHERE slug = 'kamath-food-express')
INSERT INTO products (store_id, name, slug, description, is_bestseller, sort_order, hsn_code, updated_at)
SELECT s.id, p.name, p.slug, p.descr, p.bs, p.sort, '996331', now()
FROM s, (VALUES
  ('masala-dosa', 'Masala Dosa', 'Crisp dosa with potato palya, coconut chutney and sambar.', true, 1),
  ('akki-rawa-idly', 'Akki Rawa Idly', 'Soft rice-rava idlis, two pieces, with chutney and sambar.', true, 2),
  ('thuppa-dosa', 'Thuppa Dosa', 'Dosa roasted in pure ghee, served with chutney.', false, 3),
  ('bombay-rawa-idly', 'Bombay Rawa Idly', 'Rava idli with cashews, mustard and curry leaves.', false, 4),
  ('mushroom-masala-dosa', 'Mushroom Masala Dosa', 'Dosa filled with spiced mushroom masala.', false, 5),
  ('rawa-masala-dosa', 'Rawa Masala Dosa', 'Lacy rava dosa with potato palya.', false, 6),
  ('chapathi-with-gojju', 'Chapathi with Gojju', 'Two chapathis with sweet-tangy gojju.', false, 7),
  ('poori-with-chole', 'Poori with Chole', 'Three pooris with chole masala.', false, 8),
  ('pathrode', 'Pathrode', 'Steamed colocasia-leaf rolls, Mangalorean style.', false, 9),
  ('punjabi-dum-biriyani', 'Punjabi Dum Biriyani', 'Vegetable dum biriyani with raita.', true, 1),
  ('saaru', 'Saaru', 'Udupi-style rasam.', false, 2),
  ('daali-tove', 'Daali Tove', 'Konkani-style dal with ghee tempering.', false, 3),
  ('cheppi-kheeri', 'Cheppi Kheeri', 'Mild, creamy rice pudding — a festive Konkani classic.', true, 1),
  ('kadlebele-payasa', 'Kadlebele Payasa', 'Chana dal and jaggery payasa with coconut milk.', false, 2),
  ('green-chilly-pova-chutney', 'Green Chilly Pova Chutney', 'Spicy poha chutney powder.', false, 1),
  ('bimbuli-pickle', 'Bimbuli Pickle', 'Tangy bilimbi pickle, 200 g jar.', false, 2),
  ('muffin', 'Muffin', 'Freshly baked muffin.', false, 1)
) AS p(slug, name, descr, bs, sort)
ON CONFLICT (store_id, slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description,
  is_bestseller = EXCLUDED.is_bestseller, sort_order = EXCLUDED.sort_order, updated_at = now();

-- product ↔ category
WITH s AS (SELECT id FROM stores WHERE slug = 'kamath-food-express')
INSERT INTO product_categories (product_id, category_id, sort_order)
SELECT p.id, c.id, p.sort_order
FROM s
JOIN products p ON p.store_id = s.id
JOIN (VALUES
  ('masala-dosa', 'breakfast'), ('akki-rawa-idly', 'breakfast'), ('thuppa-dosa', 'breakfast'),
  ('bombay-rawa-idly', 'breakfast'), ('mushroom-masala-dosa', 'breakfast'), ('rawa-masala-dosa', 'breakfast'),
  ('chapathi-with-gojju', 'breakfast'), ('poori-with-chole', 'breakfast'), ('pathrode', 'breakfast'),
  ('punjabi-dum-biriyani', 'lunch'), ('saaru', 'lunch'), ('daali-tove', 'lunch'),
  ('cheppi-kheeri', 'sweets-payasa'), ('kadlebele-payasa', 'sweets-payasa'),
  ('green-chilly-pova-chutney', 'pickles-podi'), ('bimbuli-pickle', 'pickles-podi'),
  ('muffin', 'bakery')
) AS m(pslug, cslug) ON m.pslug = p.slug
JOIN categories c ON c.store_id = s.id AND c.slug = m.cslug
ON CONFLICT (product_id, category_id) DO NOTHING;

-- variants: (product slug, name, price paise, stock, available, sort)
WITH s AS (SELECT id FROM stores WHERE slug = 'kamath-food-express')
INSERT INTO variants (product_id, name, price_paise, stock_qty, is_available, is_default, sort_order, updated_at)
SELECT p.id, v.name, v.price, v.stock, v.avail, v.sort = 1, v.sort, now()
FROM s
JOIN products p ON p.store_id = s.id
JOIN (VALUES
  ('masala-dosa', 'Regular', 6500, 42, true, 1),
  ('akki-rawa-idly', 'Regular', 4500, 24, true, 1),
  ('thuppa-dosa', 'Regular', 6000, 30, true, 1),
  ('bombay-rawa-idly', 'Regular', 4500, 18, true, 1),
  ('mushroom-masala-dosa', 'Regular', 7500, 20, true, 1),
  ('rawa-masala-dosa', 'Regular', 5500, 22, true, 1),
  ('chapathi-with-gojju', 'Regular', 7000, 40, true, 1),
  ('poori-with-chole', 'Regular', 7000, 28, true, 1),
  ('pathrode', 'Regular', 4000, 0, false, 1),
  ('punjabi-dum-biriyani', 'Half', 9000, 16, true, 1),
  ('punjabi-dum-biriyani', 'Full', 16000, 10, true, 2),
  ('saaru', '250 g', 2500, 60, true, 1),
  ('saaru', '500 g', 5000, 30, true, 2),
  ('daali-tove', '500 g', 10000, 12, true, 1),
  ('daali-tove', '1 kg', 20000, 6, true, 2),
  ('cheppi-kheeri', '250 g', 5000, 20, true, 1),
  ('cheppi-kheeri', '500 g', 10000, 10, true, 2),
  ('cheppi-kheeri', '750 g', 15000, 1, true, 3),
  ('cheppi-kheeri', '1 kg', 20000, 3, true, 4),
  ('kadlebele-payasa', '250 g', 5000, 15, true, 1),
  ('kadlebele-payasa', '500 g', 10000, 8, true, 2),
  ('kadlebele-payasa', '1 kg', 20000, 2, true, 3),
  ('green-chilly-pova-chutney', '250 g', 6000, 3, true, 1),
  ('green-chilly-pova-chutney', '500 g', 12000, 9, true, 2),
  ('green-chilly-pova-chutney', '1 kg', 24000, 4, true, 3),
  ('bimbuli-pickle', '200 g jar', 6000, 14, true, 1),
  ('muffin', 'Regular', 3000, 2, true, 1)
) AS v(pslug, name, price, stock, avail, sort) ON v.pslug = p.slug
ON CONFLICT (product_id, name) DO UPDATE SET price_paise = EXCLUDED.price_paise, stock_qty = EXCLUDED.stock_qty,
  is_available = EXCLUDED.is_available, sort_order = EXCLUDED.sort_order, updated_at = now();

-- Coupon KFE100: ₹100 off above ₹500, once per customer
WITH s AS (SELECT id FROM stores WHERE slug = 'kamath-food-express')
INSERT INTO coupons (store_id, code, type, value, min_order_paise, per_customer_limit, updated_at)
SELECT s.id, 'KFE100', 'flat', 10000, 50000, 1, now() FROM s
ON CONFLICT (store_id, code) DO NOTHING;

-- Counters start at the legacy system's last numbers so new orders continue the sequence.
WITH s AS (SELECT id FROM stores WHERE slug = 'kamath-food-express')
INSERT INTO store_counters (store_id, key, value)
SELECT s.id, k.key, k.value FROM s, (VALUES ('order', 78)) AS k(key, value)
ON CONFLICT (store_id, key) DO NOTHING;

COMMIT;
