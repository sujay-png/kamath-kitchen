'use client';

import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { ApiRequestError } from '@kfe/api-client';
import {
  REPORT_INFO,
  REPORT_KINDS,
  formatINR,
  reportToCsv,
  type Report,
  type ReportCell,
  type ReportColumn,
  type ReportKind,
} from '@kfe/shared';
import { Button, Card, EmptyState, PageHeader, Table, TBody, TD, TH, THead, TR, cn } from '@kfe/ui';
import { api } from '@/lib/api';
import { dateTimeIST, todayIST } from '@/lib/format';

/** Rows drawn on screen; the CSV always has everything. */
const SHOW = 200;

type Preset = 'today' | 'yesterday' | 'week' | 'month' | 'lastMonth' | 'fy';
const PRESETS: { value: Preset; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'week', label: 'Last 7 days' },
  { value: 'month', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: 'fy', label: 'This financial year' },
];

const ymd = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.toISOString().slice(0, 10);
};

function presetRange(p: Preset): { from: string; to: string } {
  const today = todayIST();
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  switch (p) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday': {
      const t = ymd(y, m, d - 1);
      return { from: t, to: t };
    }
    case 'week':
      return { from: ymd(y, m, d - 6), to: today };
    case 'month':
      return { from: ymd(y, m, 1), to: today };
    case 'lastMonth':
      return { from: ymd(y, m - 1, 1), to: ymd(y, m, 0) };
    case 'fy':
      return { from: ymd(m >= 4 ? y : y - 1, 4, 1), to: today };
  }
}

function show(c: ReportColumn, v: ReportCell | undefined): string {
  if (v === null || v === undefined || v === '') return '—';
  if (c.type === 'money' && typeof v === 'number') return formatINR(v);
  if (c.type === 'percent' && typeof v === 'number') return `${v / 100}%`;
  if (c.type === 'datetime' && typeof v === 'string') return dateTimeIST(v);
  if (c.type === 'date' && typeof v === 'string')
    return new Intl.DateTimeFormat('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(`${v}T00:00:00Z`));
  return String(v);
}

const numeric = (c: ReportColumn) => c.type === 'money' || c.type === 'int' || c.type === 'percent';

export default function ReportsPage() {
  const [kind, setKind] = useState<ReportKind>('sales');
  const [preset, setPreset] = useState<Preset | null>('month');
  const [range, setRange] = useState(() => presetRange('month'));
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const info = REPORT_INFO[kind];

  useEffect(() => {
    if (!range.from || !range.to) return;
    let alive = true;
    setLoading(true);
    setError(null);
    api.report(kind, range.from, range.to).then(
      (r) => {
        if (!alive) return;
        setData(r);
        setLoading(false);
      },
      (e: unknown) => {
        if (!alive) return;
        setData(null);
        setLoading(false);
        setError(
          e instanceof ApiRequestError
            ? Array.isArray(e.details) && e.details.length
              ? (e.details as { message: string }[])[0]!.message
              : e.message
            : 'Could not load this report.',
        );
      },
    );
    return () => {
      alive = false;
    };
  }, [kind, range]);

  const r = data && data.kind === kind ? data : null;
  const rows = useMemo(() => r?.rows.slice(0, SHOW) ?? [], [r]);

  function download() {
    if (!r) return;
    // BOM so Excel opens ₹ and Kannada names correctly.
    const blob = new Blob(['﻿', reportToCsv(r)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = info.dated
      ? `kamath-${kind}-${r.from}${r.from === r.to ? '' : `-to-${r.to}`}.csv`
      : `kamath-${kind}-${todayIST()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <>
      <PageHeader
        title="Reports"
        description="Pick a report and dates. Download as CSV to open in Excel or send to your accountant."
        actions={
          <Button variant="dark" onClick={download} disabled={!r || r.rows.length === 0}>
            <Download /> Download CSV
          </Button>
        }
      />

      <div className="grid items-start gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
        <Card className="p-1.5">
          <nav aria-label="Reports" className="flex flex-col">
            {REPORT_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                aria-current={k === kind ? 'page' : undefined}
                className={cn(
                  'rounded-md px-3 py-2 text-left text-[13px] font-medium',
                  k === kind
                    ? 'bg-sunken text-ink'
                    : 'text-ink-soft hover:bg-raised hover:text-ink',
                )}
              >
                {REPORT_INFO[k].label}
              </button>
            ))}
          </nav>
        </Card>

        <div className="min-w-0">
          <div className="mb-3">
            <h2 className="text-base font-semibold">{info.label}</h2>
            <p className="text-[13px] text-ink-muted">{info.description}</p>
          </div>

          {info.dated ? (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap gap-1">
                {PRESETS.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => {
                      setPreset(p.value);
                      setRange(presetRange(p.value));
                    }}
                    className={cn(
                      'h-8 rounded-md border px-2.5 text-[12.5px] font-medium',
                      preset === p.value
                        ? 'border-ink bg-ink text-white'
                        : 'border-line bg-surface text-ink-soft hover:border-ink-muted',
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5 text-[13px] text-ink-muted">
                <input
                  type="date"
                  value={range.from}
                  max={range.to || undefined}
                  onChange={(e) => {
                    setPreset(null);
                    setRange((x) => ({ ...x, from: e.target.value }));
                  }}
                  className="h-8 rounded-md border border-line bg-surface px-2 text-ink outline-none focus:border-ink"
                  aria-label="From date"
                />
                to
                <input
                  type="date"
                  value={range.to}
                  min={range.from || undefined}
                  onChange={(e) => {
                    setPreset(null);
                    setRange((x) => ({ ...x, to: e.target.value }));
                  }}
                  className="h-8 rounded-md border border-line bg-surface px-2 text-ink outline-none focus:border-ink"
                  aria-label="To date"
                />
              </div>
            </div>
          ) : null}

          {error ? (
            <Card>
              <EmptyState title="Could not load this report" description={error} />
            </Card>
          ) : !r ? (
            <Card className="p-6 text-[13px] text-ink-muted">Loading…</Card>
          ) : r.rows.length === 0 ? (
            <Card>
              <EmptyState
                title="Nothing in this period"
                description={info.dated ? 'Try a wider date range.' : undefined}
              />
            </Card>
          ) : (
            <div className={cn(loading && 'opacity-60 transition-opacity')}>
              <Table>
                <THead>
                  <TR>
                    {r.columns.map((c) => (
                      <TH
                        key={c.key}
                        align={numeric(c) ? 'right' : 'left'}
                        className="whitespace-nowrap"
                      >
                        {c.label}
                      </TH>
                    ))}
                  </TR>
                </THead>
                <TBody>
                  {rows.map((row, i) => (
                    <TR key={i}>
                      {r.columns.map((c) => (
                        <TD
                          key={c.key}
                          align={numeric(c) ? 'right' : 'left'}
                          className="whitespace-nowrap"
                        >
                          {show(c, row[c.key])}
                        </TD>
                      ))}
                    </TR>
                  ))}
                  {r.totals ? (
                    <TR className="bg-raised font-semibold">
                      {r.columns.map((c, i) => (
                        <TD
                          key={c.key}
                          align={numeric(c) ? 'right' : 'left'}
                          className="whitespace-nowrap"
                        >
                          {i === 0 ? 'Total' : c.key in r.totals! ? show(c, r.totals![c.key]) : ''}
                        </TD>
                      ))}
                    </TR>
                  ) : null}
                </TBody>
              </Table>
              <p className="mt-2 text-xs text-ink-muted">
                {r.rows.length > SHOW
                  ? `Showing the first ${SHOW} of ${r.rows.length} rows — the CSV has all of them.`
                  : `${r.rows.length} ${r.rows.length === 1 ? 'row' : 'rows'}.`}
                {r.truncated ? ' This report hit the row limit — pick fewer days.' : ''}
                {kind === 'orders' ? ' Totals leave out cancelled orders.' : ''}
                {kind === 'gst'
                  ? ' Only orders with an invoice number; intra-state (CGST + SGST).'
                  : ''}
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
