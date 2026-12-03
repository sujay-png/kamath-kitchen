'use client';

import { useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { ApiRequestError } from '@kfe/api-client';
import { MAX_DISH_PHOTOS, MAX_PHOTO_BYTES, PHOTO_TYPES } from '@kfe/shared';
import { IconButton } from '@kfe/ui';
import { api } from '@/lib/api';

const MAX_SIDE = 1600;
type PhotoType = (typeof PHOTO_TYPES)[number];

/** Shrinks big phone photos to 1600 px WebP before upload; small files go as they are. */
async function prepare(file: File): Promise<Blob> {
  if (!(PHOTO_TYPES as readonly string[]).includes(file.type))
    throw new Error('Use a JPG, PNG or WebP photo.');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= 1_500_000) return file;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.85));
  if (!blob) throw new Error('Could not read this photo.');
  if (blob.size > MAX_PHOTO_BYTES) throw new Error('This photo is too large (over 5 MB).');
  return blob;
}

async function upload(file: File, productId: string | null): Promise<string> {
  const blob = await prepare(file);
  const contentType = (blob.type || file.type) as PhotoType;
  const { uploadUrl, url } = await api.dishes.photoUpload({ contentType, productId });
  const res = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'content-type': contentType },
    body: blob,
  });
  if (!res.ok) throw new Error(`Upload failed (${res.status}). Try again.`);
  return url;
}

/** Photo picker for the dish panel. The first photo is the main one on the menu and website. */
export function DishPhotos({
  productId,
  photos,
  onChange,
}: {
  productId: string | null;
  photos: string[];
  onChange: (next: string[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // Uploads finish one by one; keep the latest list so none overwrite another.
  const latest = useRef(photos);
  latest.current = photos;

  async function add(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const room = MAX_DISH_PHOTOS - latest.current.length;
    const list = [...files].slice(0, Math.max(0, room));
    if (files.length > room) setError(`A dish can have ${MAX_DISH_PHOTOS} photos.`);
    for (const f of list) {
      setBusy((n) => n + 1);
      try {
        const url = await upload(f, productId);
        latest.current = [...latest.current, url];
        onChange(latest.current);
      } catch (e) {
        setError(e instanceof ApiRequestError || e instanceof Error ? e.message : 'Upload failed.');
      } finally {
        setBusy((n) => n - 1);
      }
    }
  }

  const makeMain = (u: string) => onChange([u, ...photos.filter((p) => p !== u)]);

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {photos.map((u, i) => (
          <figure key={u} className="group relative">
            <img
              src={u}
              alt={i === 0 ? 'Main photo' : `Photo ${i + 1}`}
              className="size-20 rounded-md border border-line object-cover"
            />
            <IconButton
              label={`Remove photo ${i + 1}`}
              onClick={() => onChange(photos.filter((p) => p !== u))}
              className="absolute top-1 right-1 size-6 bg-surface/90 opacity-0 shadow-sm group-focus-within:opacity-100 group-hover:opacity-100"
            >
              <X />
            </IconButton>
            <figcaption className="mt-1 text-center text-[11.5px]">
              {i === 0 ? (
                <span className="font-semibold text-ink-soft">Main</span>
              ) : (
                <button
                  type="button"
                  onClick={() => makeMain(u)}
                  className="text-ink-muted underline-offset-2 hover:text-ink hover:underline"
                >
                  Make main
                </button>
              )}
            </figcaption>
          </figure>
        ))}
        {photos.length < MAX_DISH_PHOTOS ? (
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={busy > 0}
            className="flex size-20 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-line text-[11.5px] font-medium text-ink-muted hover:bg-sunken hover:text-ink disabled:opacity-60"
          >
            <ImagePlus className="size-5" />
            {busy > 0 ? 'Uploading…' : 'Add photo'}
          </button>
        ) : null}
      </div>
      <input
        ref={input}
        type="file"
        accept={PHOTO_TYPES.join(',')}
        multiple
        hidden
        onChange={(e) => {
          void add(e.target.files);
          e.target.value = '';
        }}
      />
      {error ? (
        <p role="alert" className="mt-1.5 text-xs font-medium text-danger">
          {error}
        </p>
      ) : (
        <p className="mt-1.5 text-xs text-ink-muted">
          The main photo shows on the menu and website. Saved when you save the dish.
        </p>
      )}
    </div>
  );
}
