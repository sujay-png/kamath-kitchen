-- Dish photos (P1-19): public-read Supabase Storage bucket "menu".
-- Uploads go only through the API (secret key / signed upload URLs); no client write policies.
-- Path: <store_id>/dishes/<product_id>/<file>. Max 5 MB, images only.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('menu', 'menu', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;
