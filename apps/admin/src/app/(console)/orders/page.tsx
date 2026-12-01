'use client';

import { useState } from 'react';
import { Download, LayoutGrid, List, Search } from 'lucide-react';
import { Button, Card, EmptyState, Input, PageHeader, Segmented, cn } from '@kfe/ui';

const COLUMNS = [
  { key: 'new', label: 'New', dot: 'bg-brand' },
  { key: 'preparing', label: 'Preparing', dot: 'bg-amber-500' },
  { key: 'ready', label: 'Ready', dot: 'bg-success' },
  { key: 'out_for_delivery', label: 'Out for delivery', dot: 'bg-info' },
] as const;

const STATS = [
  { label: 'Active', dot: 'bg-ink' },
  ...COLUMNS.map((c) => ({ label: c.label, dot: c.dot })),
  { label: 'Completed', dot: 'bg-ink-faint' },
];

export default function OrdersPage() {
  const [view, setView] = useState<'board' | 'list'>('board');
  const today = new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Asia/Kolkata',
  }).format(new Date());

  return (
    <>
      <PageHeader
        title="Orders"
        description={`Today · ${today}`}
        actions={
          <>
            <Segmented
              label="Orders view"
              value={view}
              onValueChange={setView}
              options={[
                {
                  value: 'board',
                  label: (
                    <>
                      <LayoutGrid /> Board
                    </>
                  ),
                },
                {
                  value: 'list',
                  label: (
                    <>
                      <List /> List
                    </>
                  ),
                },
              ]}
            />
            <Button>
              <Download /> Export
            </Button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-3 overflow-hidden rounded-lg border border-line bg-surface sm:grid-cols-6">
        {STATS.map((s, i) => (
          <div
            key={s.label}
            className={cn('border-line-subtle px-4 py-3', i < STATS.length - 1 && 'sm:border-r')}
          >
            <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink-muted">
              <span className={cn('size-1.5 rounded-full', s.dot)} />
              {s.label}
            </p>
            <p className="mt-0.5 text-xl font-bold tabular-nums">0</p>
          </div>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input
          leading={<Search />}
          placeholder="Order no., name or phone"
          wrapperClassName="w-full sm:w-64"
          aria-label="Search orders"
        />
        <p className="ml-auto text-[12.5px] text-ink-muted">
          Live orders appear here once the API is connected (P1-08 to P1-10).
        </p>
      </div>

      {view === 'board' ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map((c) => (
            <section key={c.key} className="min-h-[420px] rounded-lg bg-sunken p-2">
              <h2 className="flex items-center gap-2 px-2 pt-1.5 pb-2.5 text-[13px] font-semibold">
                <span className={cn('size-2 rounded-full', c.dot)} />
                {c.label}
                <span className="font-medium text-ink-muted">0</span>
              </h2>
              <p className="px-2 py-8 text-center text-[12.5px] text-ink-faint">No orders</p>
            </section>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            title="No orders yet today"
            description="Every online, counter and phone order will be listed here with its bill and payment."
          />
        </Card>
      )}
    </>
  );
}
