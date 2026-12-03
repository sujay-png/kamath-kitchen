import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { PhotoUpload, PhotoUploadRequest } from '@kfe/shared';
import { ENV, type Env } from '../config/env.js';

export const PHOTO_BUCKET = 'menu';
const EXT: Record<PhotoUploadRequest['contentType'], string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/**
 * Dish photos in Supabase Storage (public bucket "menu", migration 20261203000100).
 * The browser uploads straight to a one-time signed URL; the API only hands those out
 * and checks that saved photo URLs are this store's own uploads.
 */
@Injectable()
export class MenuPhotos {
  private readonly log = new Logger(MenuPhotos.name);
  private readonly client: SupabaseClient | null;
  private readonly publicBase: string;

  constructor(@Inject(ENV) env: Env) {
    this.client = env.SUPABASE_SECRET_KEY
      ? createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
          auth: { persistSession: false, autoRefreshToken: false },
        })
      : null;
    this.publicBase = `${env.SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/public/${PHOTO_BUCKET}/`;
  }

  /** Public URLs of this store's photos start with this. */
  prefix(storeId: string): string {
    return `${this.publicBase}${storeId}/`;
  }

  async uploadUrl(storeId: string, req: PhotoUploadRequest): Promise<PhotoUpload> {
    if (!this.client) {
      throw new ServiceUnavailableException({
        code: 'photos_not_configured',
        message:
          'Photo upload needs the Supabase secret key on the server. Add SUPABASE_SECRET_KEY to the API settings.',
      });
    }
    const path = `${storeId}/dishes/${req.productId ?? 'new'}/${randomUUID()}.${EXT[req.contentType]}`;
    const { data, error } = await this.client.storage
      .from(PHOTO_BUCKET)
      .createSignedUploadUrl(path);
    if (error || !data) {
      throw new ServiceUnavailableException({
        code: 'photo_upload_failed',
        message: `Could not prepare the upload: ${error?.message ?? 'unknown error'}`,
      });
    }
    return { uploadUrl: data.signedUrl, url: `${this.publicBase}${path}` };
  }

  /** Refuses photo URLs that are not this store's uploads (no hot-linking other sites). */
  assertOwn(storeId: string, urls: string[] | undefined): void {
    const bad = urls?.find((u) => !u.startsWith(this.prefix(storeId)));
    if (bad) {
      throw new BadRequestException({
        code: 'validation_failed',
        message: 'Upload photos from this page; links to other sites are not allowed.',
        details: [{ path: 'images', message: 'Upload photos from this page' }],
      });
    }
  }

  /** Deletes photos taken off a dish. Best effort: a leftover file only costs storage. */
  async remove(storeId: string, urls: string[]): Promise<void> {
    const paths = urls
      .filter((u) => u.startsWith(this.prefix(storeId)))
      .map((u) => decodeURIComponent(u.slice(this.publicBase.length)));
    if (!this.client || !paths.length) return;
    const { error } = await this.client.storage.from(PHOTO_BUCKET).remove(paths);
    if (error) this.log.warn(`Could not delete ${paths.length} photo(s): ${error.message}`);
  }
}
