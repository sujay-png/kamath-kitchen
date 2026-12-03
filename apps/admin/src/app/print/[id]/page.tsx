'use client';

import { use, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ApiRequestError } from '@kfe/api-client';
import {
  STATUS_LABEL,
  amountInWords,
  formatINR,
  taxFromInclusive,
  type OrderDetail,
  type Store,
} from '@kfe/shared';
import { api } from '@/lib/api';
import { PRINT_MSG } from '@/components/print-dialog';

/**
 * Printable layouts for one order. Shown in a pop-up over the console (?embed=1, PrintDialog)
 * or on its own; prints itself when ?auto=1. The browser's print dialog picks the printer (thermal roll or A4 / Save as PDF).
 *
 *   kind=combined  80 mm: kitchen ticket ✂ tear line ✂ customer bill (default)
 *   kind=receipt   80 mm: customer bill only
 *   kind=kot       80 mm: kitchen ticket only
 *   kind=invoice   A4 tax invoice
 */
type Kind = 'combined' | 'receipt' | 'kot' | 'invoice';
const KINDS: { value: Kind; label: string }[] = [
  { value: 'combined', label: 'Kitchen ticket + bill (80 mm)' },
  { value: 'receipt', label: 'Bill only (80 mm)' },
  { value: 'kot', label: 'Kitchen ticket only (80 mm)' },
  { value: 'invoice', label: 'A4 invoice / PDF' },
];

const IST = 'Asia/Kolkata';
const fmtDate = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: IST,
  }).format(new Date(iso));
const fmtTime = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: IST }).format(
    new Date(iso),
  );
const rs = (p: number) => formatINR(p).replace('₹', '');

const typeLabel = (o: OrderDetail) =>
  o.channel === 'counter'
    ? 'COUNTER'
    : `${o.channel === 'phone' ? 'PHONE · ' : ''}${o.fulfilment === 'delivery' ? 'DELIVERY' : 'PICKUP'}`;

export default function PrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const search = useSearchParams();
  const kind = (
    KINDS.some((k) => k.value === search.get('kind')) ? search.get('kind') : 'combined'
  ) as Kind;
  const auto = search.get('auto') === '1';
  const embedded =
    search.get('embed') === '1' && typeof window !== 'undefined' && window.parent !== window;
  const tell = (msg: string) => window.parent.postMessage(msg, window.location.origin);
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [store, setStore] = useState<Store | null>(null);
  const [error, setError] = useState<string | null>(null);
  const printedOnce = useRef(false);
  const [saving, setSaving] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.orders.get(id), api.store()]).then(
      ([o, s]) => {
        setOrder(o);
        setStore(s);
      },
      (e: unknown) =>
        setError(e instanceof ApiRequestError ? e.message : 'Could not load this order.'),
    );
  }, [id]);

  // In the pop-up: close it once the print dialog is done (printed or cancelled).
  useEffect(() => {
    if (!embedded) return;
    const done = () => tell(PRINT_MSG.done);
    window.addEventListener('afterprint', done);
    return () => window.removeEventListener('afterprint', done);
  });

  /**
   * Saves the layout on screen as a PDF file (the same look as the print). The PDF tools
   * load only when someone clicks Download, so the page itself stays light.
   */
  async function downloadPdf() {
    const paper = document.querySelector<HTMLElement>('.paper-a4, .paper-thermal');
    if (!paper || !order) return;
    setSaving(true);
    setPdfError(null);
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas-pro'),
        import('jspdf'),
      ]);
      const a4 = kind === 'invoice';
      const pageW = a4 ? 210 : 80; // mm: A4, or the 80 mm roll
      // Lay the copy out at true paper width (the pop-up may be narrower than a page),
      // so the file is one A4 sheet / one slip like the print.
      const canvas = await html2canvas(paper, {
        scale: 2,
        backgroundColor: '#ffffff',
        windowWidth: 1400,
        onclone: (doc) => {
          const p = doc.querySelector<HTMLElement>('.paper-a4, .paper-thermal');
          if (!p) return;
          p.style.boxShadow = 'none';
          p.style.boxSizing = 'border-box';
          p.style.width = `${pageW}mm`;
          if (a4) p.style.minHeight = '297mm';
        },
      });
      const imgH = (canvas.height * pageW) / canvas.width;
      const pageH = a4 ? Math.max(297, imgH) : imgH;
      const pdf = new jsPDF({ unit: 'mm', format: [pageW, pageH], orientation: 'portrait' });
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, pageW, imgH);
      const base = order.invoiceNumber ?? `order-${order.number}`;
      pdf.save(`${base}${a4 ? '' : kind === 'kot' ? '-kitchen' : '-bill'}.pdf`);
    } catch {
      setPdfError('Could not make the PDF. Use Print → Save as PDF instead.');
    } finally {
      setSaving(false);
    }
  }

  function doPrint() {
    window.print();
    // Audit trail (fire and forget).
    if (kind === 'combined') {
      void api.orders.printed(id, 'kot').catch(() => {});
      void api.orders.printed(id, 'receipt').catch(() => {});
    } else {
      void api.orders
        .printed(id, kind === 'kot' ? 'kot' : kind === 'invoice' ? 'invoice' : 'receipt')
        .catch(() => {});
    }
  }

  useEffect(() => {
    if (auto && order && store && !printedOnce.current) {
      printedOnce.current = true;
      setTimeout(doPrint, 300); // let fonts/layout settle
    }
  }, [auto, order, store]);

  const thermal = kind !== 'invoice';

  return (
    <div className="min-h-dvh bg-sunken print:bg-white">
      <style>{thermal ? THERMAL_CSS : A4_CSS}</style>

      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-line bg-surface px-4 py-2.5">
        <span className="text-[13px] font-semibold">
          {order ? `Order #${order.number}` : 'Print'}
        </span>
        <select
          value={kind}
          onChange={(e) => {
            const u = new URL(window.location.href);
            u.searchParams.set('kind', e.target.value);
            u.searchParams.delete('auto');
            window.location.replace(u.toString());
          }}
          className="h-8 rounded-md border border-line bg-surface px-2 text-[13px]"
          aria-label="Layout"
        >
          {KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </select>
        {pdfError ? (
          <span className="text-[12.5px] font-medium text-danger">{pdfError}</span>
        ) : null}
        <button
          type="button"
          onClick={() => void downloadPdf()}
          disabled={!order || saving}
          className="ml-auto h-8 rounded-md border border-line px-3 text-[13px] font-semibold disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Download PDF'}
        </button>
        <button
          type="button"
          onClick={doPrint}
          disabled={!order}
          className="h-8 rounded-md bg-ink px-3 text-[13px] font-semibold text-white disabled:opacity-50"
        >
          Print
        </button>
        <button
          type="button"
          onClick={() => (embedded ? tell(PRINT_MSG.close) : window.close())}
          className="h-8 rounded-md border border-line px-3 text-[13px] font-semibold"
        >
          Close
        </button>
      </div>

      <div className="flex justify-center p-6 print:block print:p-0">
        {error ? (
          <p className="text-[13px] text-danger">{error}</p>
        ) : !order || !store ? (
          <p className="text-[13px] text-ink-muted">Loading…</p>
        ) : thermal ? (
          <div className="paper-thermal">
            {kind !== 'receipt' ? <KitchenTicket o={order} /> : null}
            {kind === 'combined' ? <TearLine /> : null}
            {kind !== 'kot' ? <Receipt o={order} s={store} /> : null}
          </div>
        ) : (
          <A4Invoice o={order} s={store} />
        )}
      </div>
    </div>
  );
}

// ── Kitchen ticket ─────────────────────────────────────────

function KitchenTicket({ o }: { o: OrderDetail }) {
  return (
    <section className="t-section">
      <div className="t-row t-small">
        <span>KITCHEN ORDER</span>
        <span>{fmtTime(o.placedAt)}</span>
      </div>
      <div className="t-kot-no">#{o.number}</div>
      <div className="t-center t-bold">{typeLabel(o)}</div>
      {o.customerName ? <div className="t-center t-small">{o.customerName}</div> : null}
      <hr className="t-rule" />
      <table className="t-items t-kot-items">
        <tbody>
          {o.lines.map((l) => (
            <tr key={l.id}>
              <td className="t-qty">{l.quantity} ×</td>
              <td>
                <span className="t-bold">{l.name}</span>
                {l.variantName ? <span> ({l.variantName})</span> : null}
                {l.note ? <div className="t-note">» {l.note}</div> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {o.customerNote ? (
        <>
          <hr className="t-rule" />
          <div className="t-note t-bold">NOTE: {o.customerNote}</div>
        </>
      ) : null}
      <div className="t-row t-small t-mt">
        <span>{o.lines.reduce((a, l) => a + l.quantity, 0)} items</span>
        <span>{STATUS_LABEL[o.status]}</span>
      </div>
    </section>
  );
}

function TearLine() {
  return (
    <div className="t-tear" aria-hidden>
      <span>✂</span>
      <span className="t-tear-dash" />
      <span className="t-small">tear here</span>
      <span className="t-tear-dash" />
    </div>
  );
}

// ── 80 mm customer bill ────────────────────────────────────

function useTaxRows(o: OrderDetail) {
  return useMemo(() => {
    const byRate = new Map<number, { taxable: number; tax: number }>();
    for (const l of o.lines) {
      const tax = taxFromInclusive(l.lineTotalPaise, l.taxRateBps);
      const row = byRate.get(l.taxRateBps) ?? { taxable: 0, tax: 0 };
      row.taxable += l.lineTotalPaise - tax;
      row.tax += tax;
      byRate.set(l.taxRateBps, row);
    }
    return [...byRate.entries()]
      .filter(([rate]) => rate > 0)
      .map(([rate, r]) => ({
        rate,
        taxable: r.taxable,
        cgst: Math.floor(r.tax / 2),
        sgst: r.tax - Math.floor(r.tax / 2),
      }));
  }, [o]);
}

function StoreHeader({ s, small }: { s: Store; small?: boolean }) {
  return (
    <>
      <div className={small ? 't-center t-bold t-store' : 'a4-store'}>{s.name}</div>
      <div className={small ? 't-center t-small' : 'a4-muted'}>
        {[s.addressLine1, s.city, s.pincode].filter(Boolean).join(', ')}
        {s.phone ? <> · Ph {s.phone}</> : null}
      </div>
      {s.gstin || s.fssaiNo ? (
        <div className={small ? 't-center t-small' : 'a4-muted'}>
          {s.gstin ? `GSTIN ${s.gstin}` : ''}
          {s.gstin && s.fssaiNo ? ' · ' : ''}
          {s.fssaiNo ? `FSSAI ${s.fssaiNo}` : ''}
        </div>
      ) : null}
    </>
  );
}

function PaymentLine({ o }: { o: OrderDetail }) {
  if (o.paymentStatus === 'paid') {
    const modes = [...new Set(o.payments.map((p) => p.mode.toUpperCase()))].join(' + ');
    return <>PAID{modes ? ` · ${modes}` : ''}</>;
  }
  return (
    <>
      {o.paymentMode === 'cod' ? 'CASH ON DELIVERY' : 'TO PAY'} · ₹{rs(o.amountDuePaise)}
    </>
  );
}

function Receipt({ o, s }: { o: OrderDetail; s: Store }) {
  const taxRows = useTaxRows(o);
  return (
    <section className="t-section">
      <StoreHeader s={s} small />
      <div className="t-center t-bold t-mt">{s.gstin ? 'TAX INVOICE' : 'BILL'}</div>
      <hr className="t-rule" />
      <div className="t-row t-small">
        <span>{o.invoiceNumber ?? 'Invoice pending'}</span>
        <span>
          {fmtDate(o.placedAt)} {fmtTime(o.placedAt)}
        </span>
      </div>
      <div className="t-row t-small">
        <span>Order #{o.number}</span>
        <span>{typeLabel(o)}</span>
      </div>
      {o.customerName || o.customerPhone ? (
        <div className="t-small">
          {o.customerName ?? ''}
          {o.customerName && o.customerPhone ? ' · ' : ''}
          {o.customerPhone ?? ''}
        </div>
      ) : null}
      {o.address ? (
        <div className="t-small">
          {[o.address.line1, o.address.area, o.address.landmark].filter(Boolean).join(', ')}
        </div>
      ) : null}
      <hr className="t-rule" />
      <table className="t-items">
        <thead>
          <tr>
            <th className="t-left">Item</th>
            <th>Qty</th>
            <th>Amt</th>
          </tr>
        </thead>
        <tbody>
          {o.lines.map((l) => (
            <tr key={l.id}>
              <td className="t-left">
                {l.name}
                {l.variantName ? ` (${l.variantName})` : ''}
                <div className="t-small">@ {rs(l.unitPricePaise)}</div>
              </td>
              <td>{l.quantity}</td>
              <td>{rs(l.lineTotalPaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <hr className="t-rule" />
      <Totals o={o} />
      {taxRows.length ? (
        <div className="t-small t-mt">
          {taxRows.map((r) => (
            <div key={r.rate} className="t-row">
              <span>
                GST {r.rate / 100}% on {rs(r.taxable)}
              </span>
              <span>
                C {rs(r.cgst)} + S {rs(r.sgst)}
              </span>
            </div>
          ))}
          <div className="t-center">Prices include GST</div>
        </div>
      ) : null}
      <hr className="t-rule" />
      <div className="t-center t-bold">
        <PaymentLine o={o} />
      </div>
      <div className="t-center t-small t-mt">
        {s.settings.billing.footerNote}
        {s.whatsapp ? ` · WhatsApp ${s.whatsapp}` : ''}
      </div>
    </section>
  );
}

function Totals({ o }: { o: OrderDetail }) {
  return (
    <div className="t-totals">
      <div className="t-row">
        <span>Item total</span>
        <span>{rs(o.bill.subtotalPaise)}</span>
      </div>
      {o.bill.discountPaise ? (
        <div className="t-row">
          <span>Coupon {o.couponCode}</span>
          <span>−{rs(o.bill.discountPaise)}</span>
        </div>
      ) : null}
      {o.bill.deliveryFeePaise ? (
        <div className="t-row">
          <span>Delivery</span>
          <span>{rs(o.bill.deliveryFeePaise)}</span>
        </div>
      ) : null}
      {o.bill.packagingFeePaise ? (
        <div className="t-row">
          <span>Packaging</span>
          <span>{rs(o.bill.packagingFeePaise)}</span>
        </div>
      ) : null}
      {o.bill.roundOffPaise ? (
        <div className="t-row">
          <span>Round off</span>
          <span>{rs(o.bill.roundOffPaise)}</span>
        </div>
      ) : null}
      <div className="t-row t-grand">
        <span>TOTAL</span>
        <span>₹{rs(o.bill.totalPaise)}</span>
      </div>
    </div>
  );
}

// ── A4 invoice ─────────────────────────────────────────────

function A4Invoice({ o, s }: { o: OrderDetail; s: Store }) {
  const taxRows = useTaxRows(o);
  return (
    <article className="paper-a4">
      <header className="a4-head">
        <div>
          <StoreHeader s={s} />
          {s.legalName && s.legalName !== s.name ? (
            <div className="a4-muted">{s.legalName}</div>
          ) : null}
        </div>
        <div className="a4-right">
          <div className="a4-title">{s.gstin ? 'Tax Invoice' : 'Invoice'}</div>
          <div>
            <b>{o.invoiceNumber ?? 'Invoice pending'}</b>
          </div>
          <div className="a4-muted">
            {fmtDate(o.placedAt)}, {fmtTime(o.placedAt)}
          </div>
          <div className="a4-muted">Order #{o.number}</div>
        </div>
      </header>

      <section className="a4-parties">
        <div>
          <div className="a4-label">Billed to</div>
          <div>
            <b>{o.customerName ?? (o.channel === 'counter' ? 'Walk-in customer' : 'Customer')}</b>
          </div>
          {o.customerPhone ? <div>{o.customerPhone}</div> : null}
          {o.address ? (
            <div>
              {[
                o.address.line1,
                o.address.area,
                o.address.landmark,
                o.address.city,
                o.address.pincode,
              ]
                .filter(Boolean)
                .join(', ')}
            </div>
          ) : null}
        </div>
        <div className="a4-right">
          <div className="a4-label">Supply</div>
          <div>{typeLabel(o)}</div>
          <div className="a4-muted">Place of supply: {s.state ?? 'Karnataka'}</div>
        </div>
      </section>

      <table className="a4-table">
        <thead>
          <tr>
            <th className="a4-left">#</th>
            <th className="a4-left">Item</th>
            <th>HSN/SAC</th>
            <th>Qty</th>
            <th>Rate</th>
            <th>Taxable</th>
            <th>GST</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {o.lines.map((l, i) => {
            const tax = taxFromInclusive(l.lineTotalPaise, l.taxRateBps);
            return (
              <tr key={l.id}>
                <td className="a4-left">{i + 1}</td>
                <td className="a4-left">
                  {l.name}
                  {l.variantName ? ` (${l.variantName})` : ''}
                  {l.discountPaise ? (
                    <div className="a4-muted">Discount {rs(l.discountPaise)}</div>
                  ) : null}
                </td>
                <td>{l.hsnCode ?? '—'}</td>
                <td>{l.quantity}</td>
                <td>{rs(l.unitPricePaise)}</td>
                <td>{rs(l.lineTotalPaise - tax)}</td>
                <td>
                  {l.taxRateBps / 100}%<div className="a4-muted">{rs(tax)}</div>
                </td>
                <td>{rs(l.lineTotalPaise)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <section className="a4-bottom">
        <div className="a4-words">
          <div className="a4-label">Amount in words</div>
          <div>{amountInWords(o.bill.totalPaise)}</div>
          {taxRows.length ? (
            <table className="a4-tax">
              <thead>
                <tr>
                  <th className="a4-left">GST rate</th>
                  <th>Taxable</th>
                  <th>CGST</th>
                  <th>SGST</th>
                </tr>
              </thead>
              <tbody>
                {taxRows.map((r) => (
                  <tr key={r.rate}>
                    <td className="a4-left">{r.rate / 100}%</td>
                    <td>{rs(r.taxable)}</td>
                    <td>{rs(r.cgst)}</td>
                    <td>{rs(r.sgst)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          <div className="a4-muted a4-mt">
            Payment: <PaymentLine o={o} />
          </div>
        </div>
        <div className="a4-sum">
          <Totals o={o} />
          <div className="a4-muted">Prices include GST</div>
        </div>
      </section>

      <footer className="a4-foot">
        <div className="a4-muted">This is a computer-generated invoice.</div>
        <div className="a4-sign">For {s.legalName ?? s.name}</div>
      </footer>
    </article>
  );
}

// ── Print CSS ──────────────────────────────────────────────

const THERMAL_CSS = `
@page { size: 80mm auto; margin: 0; }
@media print { .no-print { display: none !important; } html, body { background: #fff; } }
.paper-thermal { width: 76mm; background: #fff; color: #000; padding: 3mm 2mm 6mm; font: 12px/1.35 ui-monospace, 'Courier New', monospace; box-shadow: 0 2px 10px rgba(0,0,0,.12); }
@media print { .paper-thermal { box-shadow: none; width: 72mm; padding: 0 2mm 4mm; } }
.t-section { padding: 1mm 0; }
.t-row { display: flex; justify-content: space-between; gap: 6px; }
.t-center { text-align: center; }
.t-bold { font-weight: 700; }
.t-small { font-size: 10.5px; }
.t-mt { margin-top: 4px; }
.t-store { font-size: 15px; }
.t-kot-no { text-align: center; font-size: 30px; font-weight: 800; line-height: 1.1; margin: 2px 0; }
.t-rule { border: 0; border-top: 1px dashed #000; margin: 4px 0; }
.t-items { width: 100%; border-collapse: collapse; }
.t-items th { font-size: 10.5px; text-align: right; border-bottom: 1px solid #000; padding-bottom: 2px; }
.t-items td { text-align: right; vertical-align: top; padding: 2px 0; }
.t-items .t-left, .t-items th.t-left { text-align: left; }
.t-kot-items td { text-align: left; font-size: 14px; }
.t-kot-items .t-qty { width: 9mm; font-weight: 800; white-space: nowrap; }
.t-note { font-size: 12px; }
.t-totals .t-row { padding: 1px 0; }
.t-grand { font-size: 15px; font-weight: 800; border-top: 1px solid #000; margin-top: 3px; padding-top: 3px !important; }
.t-tear { display: flex; align-items: center; gap: 4px; margin: 6mm 0 5mm; color: #000; }
.t-tear-dash { flex: 1; border-top: 2px dashed #000; }
`;

const A4_CSS = `
@page { size: A4; margin: 12mm; }
@media print { .no-print { display: none !important; } html, body { background: #fff; } .paper-a4 { box-shadow: none !important; padding: 0 !important; } }
.paper-a4 { width: 186mm; min-height: 260mm; background: #fff; color: #18181b; padding: 12mm; font: 12px/1.45 Inter, ui-sans-serif, system-ui, sans-serif; box-shadow: 0 2px 10px rgba(0,0,0,.12); display: flex; flex-direction: column; }
.a4-head { display: flex; justify-content: space-between; gap: 16px; padding-bottom: 12px; border-bottom: 2px solid #18181b; }
.a4-store { font-size: 20px; font-weight: 800; letter-spacing: -0.01em; }
.a4-title { font-size: 18px; font-weight: 700; }
.a4-muted { color: #71717a; font-size: 11px; }
.a4-label { color: #71717a; font-size: 10.5px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; margin-bottom: 2px; }
.a4-right { text-align: right; }
.a4-parties { display: flex; justify-content: space-between; gap: 16px; padding: 12px 0; }
.a4-table { width: 100%; border-collapse: collapse; margin-top: 4px; }
.a4-table th { background: #f4f4f5; font-size: 10.5px; font-weight: 600; text-align: right; padding: 6px 8px; border-bottom: 1px solid #e4e4e7; }
.a4-table td { text-align: right; padding: 6px 8px; border-bottom: 1px solid #f0f0f1; vertical-align: top; font-variant-numeric: tabular-nums; }
.a4-table .a4-left, .a4-tax .a4-left { text-align: left; }
.a4-bottom { display: flex; justify-content: space-between; gap: 24px; margin-top: 14px; }
.a4-words { flex: 1; }
.a4-tax { border-collapse: collapse; margin-top: 10px; font-size: 11px; }
.a4-tax th, .a4-tax td { text-align: right; padding: 3px 8px; border-bottom: 1px solid #f0f0f1; }
.a4-sum { width: 70mm; }
.a4-sum .t-row { display: flex; justify-content: space-between; padding: 2px 0; font-variant-numeric: tabular-nums; }
.a4-sum .t-grand { font-size: 15px; font-weight: 800; border-top: 1px solid #18181b; margin-top: 4px; padding-top: 6px; }
.a4-mt { margin-top: 10px; }
.a4-foot { margin-top: auto; display: flex; justify-content: space-between; align-items: flex-end; padding-top: 24px; }
.a4-sign { border-top: 1px solid #18181b; padding-top: 4px; min-width: 60mm; text-align: center; font-size: 11px; }
`;
