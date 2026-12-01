'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { canAccess } from '@kfe/shared';
import { api } from '@/lib/api';
import { playChime } from '@/lib/chime';
import { supabase } from '@/lib/supabase';
import { useStaff } from './staff-provider';

type Connection = 'connecting' | 'live' | 'offline';

type LiveOrders = {
  /** Bumps whenever any order in the store changes — pages refetch when it changes. */
  version: number;
  /** Orders waiting to be accepted (badge on the Orders menu item). */
  newCount: number;
  connection: Connection;
  soundOn: boolean;
  setSoundOn: (on: boolean) => void;
  notifyPermission: NotificationPermission | 'unsupported';
  askNotifyPermission: () => Promise<void>;
  testChime: () => Promise<boolean>;
};

const Ctx = createContext<LiveOrders | null>(null);

export function useLiveOrders(): LiveOrders {
  const v = useContext(Ctx);
  if (!v) throw new Error('useLiveOrders must be used inside <LiveOrdersProvider>');
  return v;
}

const SOUND_KEY = 'kfe.sound';
const FALLBACK_POLL_MS = 60_000;

/**
 * Subscribes to Supabase Realtime changes on this store's orders (RLS limits rows to staff of
 * the store). Realtime is only a "something changed" signal — data is always re-read from the API.
 * Plays a chime and shows a browser notification when a new order needs accepting.
 */
export function LiveOrdersProvider({ children }: { children: ReactNode }) {
  const { me } = useStaff();
  const router = useRouter();
  const enabled = canAccess(me.role, '/orders');
  const [version, setVersion] = useState(0);
  const [newCount, setNewCount] = useState(0);
  const [connection, setConnection] = useState<Connection>('connecting');
  const [soundOn, setSoundOnState] = useState(true);
  const [notifyPermission, setNotifyPermission] =
    useState<LiveOrders['notifyPermission']>('unsupported');
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;
  const bumpTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setSoundOnState(localStorage.getItem(SOUND_KEY) !== 'off');
    setNotifyPermission(
      typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
    );
  }, []);

  const setSoundOn = useCallback((on: boolean) => {
    setSoundOnState(on);
    localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
    if (on) void playChime();
  }, []);

  const refreshCount = useCallback(async () => {
    try {
      const res = await api.orders.list({ view: 'board', status: 'new' });
      setNewCount(res.orders.length);
    } catch {
      /* the page shows its own errors */
    }
  }, []);

  // Coalesce bursts of changes (one action can touch the row several times).
  const bump = useCallback(() => {
    if (bumpTimer.current) clearTimeout(bumpTimer.current);
    bumpTimer.current = setTimeout(() => {
      setVersion((v) => v + 1);
      void refreshCount();
    }, 250);
  }, [refreshCount]);

  const announce = useCallback(
    (row: { id?: string; number?: number; status?: string }) => {
      if (row.status !== 'new') return;
      if (soundRef.current) void playChime();
      if (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted' &&
        document.hidden
      ) {
        const n = new Notification(`New order #${row.number ?? ''}`, {
          body: 'Waiting to be accepted',
          tag: `order-${row.id}`,
        });
        n.onclick = () => {
          window.focus();
          router.push('/orders');
          n.close();
        };
      }
    },
    [router],
  );

  useEffect(() => {
    if (!enabled) return;
    void refreshCount();
    const sb = supabase();
    let channel: RealtimeChannel | null = null;
    let cancelled = false;

    (async () => {
      // Realtime checks the row-level read rule with this person's login.
      const { data } = await sb.auth.getSession();
      if (data.session) sb.realtime.setAuth(data.session.access_token);
      if (cancelled) return;
      channel = sb
        .channel(`orders:${me.store.id}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'orders', filter: `store_id=eq.${me.store.id}` },
          (payload) => {
            if (payload.eventType === 'INSERT')
              announce(payload.new as { id: string; number: number; status: string });
            bump();
          },
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            setConnection('live');
            bump(); // catch anything missed while connecting
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            setConnection('offline');
          }
        });
    })();

    // Keep the realtime login fresh when Supabase refreshes the session.
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => {
      if (session) sb.realtime.setAuth(session.access_token);
    });

    // Safety net: if the live connection drops, still refresh now and then.
    const poll = setInterval(bump, FALLBACK_POLL_MS);
    const onOnline = () => bump();
    window.addEventListener('online', onOnline);

    return () => {
      cancelled = true;
      clearInterval(poll);
      window.removeEventListener('online', onOnline);
      sub.subscription.unsubscribe();
      if (channel) void sb.removeChannel(channel);
    };
  }, [enabled, me.store.id, announce, bump, refreshCount]);

  const askNotifyPermission = useCallback(async () => {
    if (typeof Notification === 'undefined') return;
    setNotifyPermission(await Notification.requestPermission());
  }, []);

  return (
    <Ctx.Provider
      value={{
        version,
        newCount,
        connection,
        soundOn,
        setSoundOn,
        notifyPermission,
        askNotifyPermission,
        testChime: playChime,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}
