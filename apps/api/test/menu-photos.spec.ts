import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { MenuPhotos } from '../src/menu/menu-photos.js';

const env = loadEnv({
  DATABASE_URL: 'postgresql://u:p@db.example.com:6543/postgres',
  SUPABASE_URL: 'https://abc.supabase.co',
});
const store = '11111111-1111-4111-8111-111111111111';
const own = `https://abc.supabase.co/storage/v1/object/public/menu/${store}/dishes/x/1.webp`;

describe('MenuPhotos', () => {
  const photos = new MenuPhotos(env);

  it("accepts the store's own uploads only", () => {
    expect(() => photos.assertOwn(store, [own])).not.toThrow();
    expect(() => photos.assertOwn(store, undefined)).not.toThrow();
    expect(() => photos.assertOwn(store, ['https://example.com/dosa.jpg'])).toThrow(
      /Upload photos from this page/,
    );
    const otherStore = own.replace(store, '22222222-2222-4222-8222-222222222222');
    expect(() => photos.assertOwn(store, [otherStore])).toThrow();
  });

  it('says what is missing when the secret key is not set', async () => {
    await expect(photos.uploadUrl(store, { contentType: 'image/jpeg' })).rejects.toMatchObject({
      response: { code: 'photos_not_configured' },
    });
  });
});
