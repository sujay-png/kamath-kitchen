'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ApiRequestError } from '@kfe/api-client';
import type { Me } from '@kfe/shared';
import { Button, Card } from '@kfe/ui';
import { api } from '@/lib/api';
import { supabase } from '@/lib/supabase';

type StaffCtx = { me: Me; signOut: () => Promise<void> };
const Ctx = createContext<StaffCtx | null>(null);

export function useStaff(): StaffCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStaff must be used inside <StaffProvider>');
  return v;
}

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; me: Me }
  | { kind: 'error'; title: string; message: string; canRetry: boolean };

/** Loads the signed-in staff member from the API and gates the console on it. */
export function StaffProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: 'loading' });

  const signOut = useCallback(async () => {
    await supabase().auth.signOut();
    router.replace('/login');
    router.refresh();
  }, [router]);

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      setState({ kind: 'ready', me: await api.me() });
    } catch (e) {
      if (
        e instanceof ApiRequestError &&
        (e.code === 'unauthorized' || e.code === 'invalid_token')
      ) {
        await signOut();
        return;
      }
      if (e instanceof ApiRequestError && e.code === 'not_staff') {
        setState({
          kind: 'error',
          title: 'No access yet',
          message:
            'You are signed in, but this account is not on the staff list. Ask the owner or a manager to add you.',
          canRetry: false,
        });
        return;
      }
      setState({
        kind: 'error',
        title: 'Cannot reach the kitchen server',
        message:
          e instanceof ApiRequestError && e.code === 'network'
            ? 'The kitchen server is not responding. Check the internet connection; if it still fails, the server needs restarting.'
            : 'Something went wrong while loading your account. Try again in a moment.',
        canRetry: true,
      });
    }
  }, [signOut]);

  useEffect(() => {
    void load();
    // Signing out in another tab also signs out here.
    const { data } = supabase().auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') router.replace('/login');
    });
    return () => data.subscription.unsubscribe();
  }, [load, router]);

  if (state.kind === 'loading') {
    return (
      <div className="grid min-h-dvh place-items-center text-[13px] text-ink-muted" aria-busy>
        Loading the console…
      </div>
    );
  }
  if (state.kind === 'error') {
    return (
      <div className="grid min-h-dvh place-items-center px-4">
        <Card className="w-full max-w-sm p-6">
          <h1 className="text-lg font-bold tracking-tight">{state.title}</h1>
          <p className="mt-1 text-[13px] text-ink-muted">{state.message}</p>
          <div className="mt-5 flex gap-2">
            {state.canRetry ? (
              <Button variant="dark" onClick={() => void load()}>
                Try again
              </Button>
            ) : null}
            <Button onClick={() => void signOut()}>Sign out</Button>
          </div>
        </Card>
      </div>
    );
  }
  return <Ctx.Provider value={{ me: state.me, signOut }}>{children}</Ctx.Provider>;
}
