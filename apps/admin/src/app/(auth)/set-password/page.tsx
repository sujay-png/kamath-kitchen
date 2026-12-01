'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Lock } from 'lucide-react';
import { Button, Card, Input } from '@kfe/ui';
import { Field } from '@/components/field-label';
import { supabase } from '@/lib/supabase';

/**
 * Landing page for staff invite links. Supabase redirects here with the session in the URL
 * hash (#access_token=…&refresh_token=…); we store it, then the person chooses a password.
 */
export default function SetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState<'checking' | 'ok' | 'invalid'>('checking');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const hash = new URLSearchParams(window.location.hash.slice(1));
      const access_token = hash.get('access_token');
      const refresh_token = hash.get('refresh_token');
      if (access_token && refresh_token) {
        const { error: err } = await supabase().auth.setSession({ access_token, refresh_token });
        window.history.replaceState(null, '', window.location.pathname);
        setReady(err ? 'invalid' : 'ok');
        return;
      }
      const { data } = await supabase().auth.getSession();
      setReady(data.session ? 'ok' : 'invalid');
    })();
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setError('Use at least 8 characters.');
    if (password !== confirm) return setError('The two passwords do not match.');
    setError(null);
    setBusy(true);
    const { error: err } = await supabase().auth.updateUser({ password });
    setBusy(false);
    if (err) return setError('Could not save the password. Try again.');
    router.replace('/orders');
  }

  if (ready === 'checking') {
    return <Card className="p-6 text-[13px] text-ink-muted">Checking your invite…</Card>;
  }
  if (ready === 'invalid') {
    return (
      <Card className="p-6">
        <h1 className="text-lg font-bold tracking-tight">This link has expired</h1>
        <p className="mt-1 text-[13px] text-ink-muted">
          Ask your manager to send a new invite, or sign in if you already have a password.
        </p>
        <Button className="mt-5" block onClick={() => router.replace('/login')}>
          Go to sign in
        </Button>
      </Card>
    );
  }
  return (
    <Card className="p-6">
      <h1 className="text-lg font-bold tracking-tight">Choose a password</h1>
      <p className="mt-1 text-[13px] text-ink-muted">You will use it to sign in to the console.</p>
      <form onSubmit={onSubmit} className="mt-5 flex flex-col gap-4" noValidate>
        <Field label="New password" hint="At least 8 characters">
          <Input
            leading={<Lock />}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <Field label="Confirm password">
          <Input
            leading={<Lock />}
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </Field>
        {error ? (
          <p role="alert" className="text-[13px] font-medium text-danger">
            {error}
          </p>
        ) : null}
        <Button type="submit" variant="primary" size="lg" block loading={busy}>
          Save and continue
        </Button>
      </form>
    </Card>
  );
}
