'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Store, UpdateStore } from '@kfe/shared';
import { api } from './api';

/**
 * Store profile + settings shared across the console. One fetch per page load, kept in sync
 * between components (sidebar, Quick bill, Settings) through a small in-memory cache + event.
 */
let cache: Store | null = null;
let inflight: Promise<Store> | null = null;
const EVENT = 'kfe:store-updated';

function load(): Promise<Store> {
  inflight ??= api.store().then(
    (s) => {
      cache = s;
      inflight = null;
      return s;
    },
    (e: unknown) => {
      inflight = null;
      throw e;
    },
  );
  return inflight;
}

export function useStore() {
  const [store, setStore] = useState<Store | null>(cache);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const onUpdate = () => setStore(cache);
    window.addEventListener(EVENT, onUpdate);
    if (!cache) load().then(setStore, setError);
    return () => window.removeEventListener(EVENT, onUpdate);
  }, []);

  const update = useCallback(async (patch: UpdateStore) => {
    const next = await api.updateStore(patch);
    cache = next;
    window.dispatchEvent(new Event(EVENT));
    return next;
  }, []);

  return { store, error, update };
}
