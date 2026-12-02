'use client';

import { useEffect, useRef, useState } from 'react';
import { formatINR, type Dashboard } from '@kfe/shared';

/** Brand red for this period, dark grey for the comparison (validated: contrast + CVD pass). */
const CURRENT = 'var(--color-brand)';
const PREVIOUS = '#71717a';
const H = 220;
const M = { top: 12, right: 8, bottom: 24, left: 52 };

const IST = 'Asia/Kolkata';
const hourLabel = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hour12: true, timeZone: IST })
    .format(new Date(iso))
    .replace(' ', '')
    .toLowerCase();
const dayLabel = (iso: string, long: boolean) =>
  new Intl.DateTimeFormat('en-IN', {
    ...(long ? { day: 'numeric', month: 'short' } : { weekday: 'short' }),
    timeZone: IST,
  }).format(new Date(iso));

/** ₹ axis ticks: full under ₹10,000, compact (₹12K) above. */
function axisINR(paise: number, max: number) {
  const r = paise / 100;
  if (max / 100 < 10_000) return `₹${r.toLocaleString('en-IN')}`;
  return r >= 100_000
    ? `₹${(r / 100_000).toFixed(1).replace(/\.0$/, '')}L`
    : `₹${Math.round(r / 1000)}K`;
}

/** A "nice" axis maximum and step so ticks land on round numbers. */
function niceScale(max: number) {
  if (max <= 0) return { top: 100_000, step: 25_000 }; // ₹1,000 with nothing sold yet
  const rough = max / 4;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= rough)!;
  return { top: Math.ceil(max / step) * step, step };
}

export function SalesChart({
  series,
  compareLabel,
  currentLabel,
  firstHour = 0,
  lastHour = 23,
}: {
  series: Dashboard['series'];
  compareLabel: string;
  currentLabel: string;
  /** hour view: hours to show (IST), widened automatically to include any sales */
  firstHour?: number;
  lastHour?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Which buckets to draw: for hours, trim the night unless something sold then.
  let lo = 0;
  let hi = series.current.length - 1;
  if (series.unit === 'hour') {
    const sold = (i: number) => series.current[i]! > 0 || series.previous[i]! > 0;
    lo = firstHour;
    hi = lastHour;
    for (let i = 0; i < 24; i++) {
      if (!sold(i)) continue;
      lo = Math.min(lo, i);
      hi = Math.max(hi, i);
    }
  }
  const idx = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  const long = series.unit === 'day' && idx.length > 7;
  const label = (i: number) =>
    series.unit === 'hour' ? hourLabel(series.starts[i]!) : dayLabel(series.starts[i]!, long);

  const max = Math.max(0, ...idx.map((i) => Math.max(series.current[i]!, series.previous[i]!)));
  const { top, step } = niceScale(max);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);

  const plotW = width - M.left - M.right;
  const plotH = H - M.top - M.bottom;
  const band = plotW / idx.length;
  const barW = Math.min(24, band * 0.6);
  const x = (k: number) => M.left + band * k + band / 2;
  const y = (v: number) => M.top + plotH - (v / top) * plotH;
  const labelEvery = Math.ceil(idx.length / Math.max(1, Math.floor(plotW / 44)));

  // Comparison line stops at the bucket we are in now, so both periods cover the same stretch.
  const started = (i: number) => new Date(series.starts[i]!).getTime() <= Date.now();
  const prevPts = idx.flatMap((i, k) => (started(i) ? [`${x(k)},${y(series.previous[i]!)}`] : []));

  const hv = hover === null ? null : idx[hover]!;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-4 text-xs text-ink-muted">
        <span className="flex items-center gap-1.5">
          <i className="inline-block size-2.5 rounded-[3px]" style={{ background: CURRENT }} />
          {currentLabel}
        </span>
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-0.5 w-3.5 rounded" style={{ background: PREVIOUS }} />
          {compareLabel.charAt(0).toUpperCase() + compareLabel.slice(1)}
        </span>
      </div>
      <div ref={box} className="relative">
        <svg
          width={width}
          height={H}
          role="img"
          aria-label={`Sales by ${series.unit}, ${currentLabel.toLowerCase()} compared with ${compareLabel}`}
          onMouseLeave={() => setHover(null)}
          className="block"
        >
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={M.left}
                x2={width - M.right}
                y1={y(t)}
                y2={y(t)}
                stroke="var(--color-line-subtle)"
                strokeWidth={1}
              />
              <text
                x={M.left - 8}
                y={y(t)}
                dy="0.32em"
                textAnchor="end"
                className="fill-ink-muted text-[11px] tabular-nums"
              >
                {axisINR(t, top)}
              </text>
            </g>
          ))}
          {hover !== null ? (
            <rect
              x={M.left + band * hover}
              y={M.top}
              width={band}
              height={plotH}
              fill="var(--color-sunken)"
            />
          ) : null}
          {idx.map((i, k) => {
            const v = series.current[i]!;
            if (v <= 0) return null;
            const h = Math.max(2, y(0) - y(v));
            const r = Math.min(4, h, barW / 2);
            const bx = x(k) - barW / 2;
            const by = y(0) - h;
            // Rounded data-end, square at the baseline.
            const d = `M${bx},${y(0)}V${by + r}Q${bx},${by} ${bx + r},${by}H${bx + barW - r}Q${bx + barW},${by} ${bx + barW},${by + r}V${y(0)}Z`;
            return <path key={i} d={d} fill={CURRENT} />;
          })}
          <polyline
            points={prevPts.join(' ')}
            fill="none"
            stroke={PREVIOUS}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {hv !== null && started(hv) ? (
            <circle
              cx={x(hover!)}
              cy={y(series.previous[hv]!)}
              r={4}
              fill={PREVIOUS}
              stroke="var(--color-surface)"
              strokeWidth={2}
            />
          ) : null}
          <line
            x1={M.left}
            x2={width - M.right}
            y1={y(0)}
            y2={y(0)}
            stroke="var(--color-line)"
            strokeWidth={1}
          />
          {idx.map((i, k) =>
            k % labelEvery === 0 ? (
              <text
                key={i}
                x={x(k)}
                y={H - 6}
                textAnchor="middle"
                className="fill-ink-muted text-[11px]"
              >
                {label(i)}
              </text>
            ) : null,
          )}
          {idx.map((i, k) => (
            <rect
              key={i}
              x={M.left + band * k}
              y={M.top}
              width={band}
              height={plotH}
              fill="transparent"
              onMouseEnter={() => setHover(k)}
            />
          ))}
        </svg>
        {hv !== null ? (
          <div
            className="pointer-events-none absolute top-1 z-10 min-w-36 rounded-md border border-line bg-surface px-3 py-2 text-xs shadow-sm"
            style={{
              left: Math.min(Math.max(0, x(hover!) - 72), width - 150),
            }}
          >
            <p className="mb-1 font-semibold text-ink">
              {series.unit === 'hour'
                ? `${hourLabel(series.starts[hv]!)} – ${hourLabel(new Date(new Date(series.starts[hv]!).getTime() + 3_600_000).toISOString())}`
                : dayLabel(series.starts[hv]!, true)}
            </p>
            <p className="flex items-center justify-between gap-4 text-ink-soft">
              <span className="flex items-center gap-1.5">
                <i className="inline-block size-2 rounded-[2px]" style={{ background: CURRENT }} />
                {currentLabel}
              </span>
              <b className="tabular-nums">{formatINR(series.current[hv]!)}</b>
            </p>
            <p className="flex items-center justify-between gap-4 text-ink-soft">
              <span className="flex items-center gap-1.5">
                <i className="inline-block h-0.5 w-2.5 rounded" style={{ background: PREVIOUS }} />
                {compareLabel.charAt(0).toUpperCase() + compareLabel.slice(1)}
              </span>
              <b className="tabular-nums">{started(hv) ? formatINR(series.previous[hv]!) : '—'}</b>
            </p>
          </div>
        ) : null}
      </div>
      <table className="sr-only">
        <caption>Sales by {series.unit}</caption>
        <thead>
          <tr>
            <th>{series.unit === 'hour' ? 'Hour' : 'Day'}</th>
            <th>{currentLabel}</th>
            <th>{compareLabel}</th>
          </tr>
        </thead>
        <tbody>
          {idx.map((i) => (
            <tr key={i}>
              <td>{label(i)}</td>
              <td>{formatINR(series.current[i]!)}</td>
              <td>{formatINR(series.previous[i]!)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
