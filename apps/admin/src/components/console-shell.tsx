'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Bell, LogOut, Menu as MenuIcon, Plus, Search, X } from 'lucide-react';
import { canAccess, formatHHMM, openNow, type StaffRole } from '@kfe/shared';
import { Card, EmptyState, IconButton, Input, Kbd, Switch, buttonClass, cn } from '@kfe/ui';
import { NAV, titleFor } from '@/lib/nav';
import { useStore } from '@/lib/use-store';
import { useLiveOrders } from './live-orders';
import { useStaff } from './staff-provider';

const ROLE_LABEL: Record<StaffRole, string> = {
  owner: 'Owner',
  manager: 'Manager',
  cashier: 'Cashier',
  kitchen: 'Kitchen',
  rider: 'Rider',
};

const initials = (name: string) =>
  name
    .split(/s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');

export function ConsoleShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { me } = useStaff();
  const [mobileNav, setMobileNav] = useState(false);
  const canBill = canAccess(me.role, '/quick-bill');

  // Close the mobile menu after navigating.
  useEffect(() => setMobileNav(false), [pathname]);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[232px_minmax(0,1fr)]">
      {/* Sidebar — fixed on large screens, slide-over on small */}
      <div
        className={cn(
          'fixed inset-0 z-40 bg-zinc-900/30 lg:hidden',
          mobileNav ? 'block' : 'hidden',
        )}
        onClick={() => setMobileNav(false)}
        aria-hidden
      />
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-[232px] border-r border-line bg-surface transition-transform lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0',
          mobileNav ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <Sidebar pathname={pathname} onClose={() => setMobileNav(false)} />
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-canvas/90 px-4 backdrop-blur lg:px-6">
          <IconButton label="Open menu" className="lg:hidden" onClick={() => setMobileNav(true)}>
            <MenuIcon />
          </IconButton>
          <span className="text-[13px] font-semibold text-ink">{titleFor(pathname)}</span>
          <Input
            leading={<Search />}
            id="console-search"
            placeholder="Search orders, customers, dishes"
            trailing={<Kbd>F3</Kbd>}
            wrapperClassName="ml-auto hidden w-80 md:flex"
            aria-label="Search"
          />
          <IconButton label="Notifications" className="ml-auto md:ml-0">
            <Bell />
          </IconButton>
          {canBill ? (
            <Link href="/quick-bill" className={buttonClass({ variant: 'primary' })}>
              <Plus /> New bill
              <Kbd className="hidden border-white/30 bg-transparent text-white sm:inline-grid">
                F2
              </Kbd>
            </Link>
          ) : null}
        </header>
        <main className="px-4 py-6 lg:px-6">
          {canAccess(me.role, pathname) ? (
            children
          ) : (
            <Card>
              <EmptyState
                title="This section is not part of your role"
                description={`Signed in as ${ROLE_LABEL[me.role].toLowerCase()}. Ask the owner if you need access.`}
              />
            </Card>
          )}
        </main>
      </div>
      <GlobalShortcuts canBill={canBill} />
    </div>
  );
}

function Sidebar({ pathname, onClose }: { pathname: string; onClose: () => void }) {
  const { me, signOut } = useStaff();
  const { newCount } = useLiveOrders();
  const { store, update } = useStore();
  const [saving, setSaving] = useState(false);
  const accepting = store?.isAcceptingOrders ?? true;
  const hours = store ? openNow(store.settings) : null;
  const hoursText = !hours
    ? ''
    : hours.closesAt === null
      ? 'Closed today'
      : hours.open
        ? `Closes ${formatHHMM(hours.closesAt)}`
        : `Hours ${formatHHMM(hours.today.open)}–${formatHHMM(hours.today.close)}`;
  const canManage = me.role === 'owner' || me.role === 'manager';
  async function toggleAccepting(v: boolean) {
    setSaving(true);
    try {
      await update({ isAcceptingOrders: v });
    } finally {
      setSaving(false);
    }
  }
  return (
    <nav className="flex h-full flex-col px-2.5 py-3.5" aria-label="Main">
      <div className="mb-2.5 flex items-center gap-2.5 border-b border-line-subtle px-2 pb-3.5">
        <div className="grid size-8 shrink-0 place-items-center rounded-md bg-brand text-[15px] font-extrabold text-white">
          K
        </div>
        <div className="min-w-0 leading-tight">
          <p className="truncate text-[13.5px] font-bold">{me.store.name}</p>
          <p className="text-xs text-ink-muted">Chitra Junction</p>
        </div>
        <IconButton label="Close menu" className="ml-auto lg:hidden" onClick={onClose}>
          <X />
        </IconButton>
      </div>

      <div className="flex-1 overflow-y-auto">
        {NAV.map((group, gi) => (
          <div key={gi}>
            {group.section ? (
              <p className="px-2.5 pt-3 pb-1.5 text-[11px] font-semibold tracking-wider text-ink-faint uppercase">
                {group.section}
              </p>
            ) : null}
            {group.items
              .filter((item) => canAccess(me.role, item.href))
              .map((item) => {
                const active = pathname === item.href || pathname.startsWith(item.href + '/');
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex h-9 items-center gap-2.5 rounded-md px-2.5 text-[13.5px] font-medium text-ink-soft transition-colors hover:bg-sunken',
                      active && 'bg-sunken font-semibold text-ink',
                    )}
                  >
                    <Icon className={cn('size-[18px]', active && 'text-brand')} />
                    {item.label}
                    {item.soon ? (
                      <span className="ml-auto text-[10.5px] font-semibold text-ink-faint">
                        {item.soon}
                      </span>
                    ) : item.href === '/orders' && newCount > 0 ? (
                      <span
                        className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1.5 text-[11px] font-bold text-white tabular-nums"
                        aria-label={`${newCount} new orders`}
                      >
                        {newCount}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
          </div>
        ))}
      </div>

      <div className="mt-2 border-t border-line-subtle pt-2.5">
        {canManage ? (
          <div className="flex items-center gap-2.5 rounded-lg border border-line px-3 py-2.5">
            <div className="min-w-0">
              <p
                className={cn(
                  'text-[13px] font-semibold',
                  accepting ? 'text-success' : 'text-ink-muted',
                )}
              >
                {accepting ? 'Accepting orders' : 'Paused'}
              </p>
              <p className="text-xs text-ink-muted">{hoursText}</p>
            </div>
            <Switch
              className="ml-auto"
              checked={accepting}
              disabled={!store || saving}
              onCheckedChange={(v) => void toggleAccepting(v)}
              label="Accepting orders"
            />
          </div>
        ) : null}
        <div className="flex items-center gap-2.5 px-2 pt-3 pb-1">
          <div className="grid size-8 place-items-center rounded-full bg-sunken text-[11.5px] font-bold text-ink-soft">
            {initials(me.name)}
          </div>
          <div className="min-w-0 leading-tight">
            <p className="truncate text-[13px] font-semibold">{me.name}</p>
            <p className="text-xs text-ink-muted">{ROLE_LABEL[me.role]}</p>
          </div>
          <IconButton label="Sign out" className="ml-auto" onClick={() => void signOut()}>
            <LogOut />
          </IconButton>
        </div>
      </div>
    </nav>
  );
}

/**
 * F2 opens Quick bill, F3 goes to the search box, from anywhere in the console.
 * (Not Ctrl+K: Chrome keeps that for its own address-bar search.)
 */
function GlobalShortcuts({ canBill }: { canBill: boolean }) {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F2' && canBill) {
        e.preventDefault();
        router.push('/quick-bill');
      }
      if (e.key === 'F3') {
        e.preventDefault(); // instead of the browser's "find next"
        const box = document.getElementById('console-search') as HTMLInputElement | null;
        box?.focus();
        box?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router, canBill]);
  return null;
}
