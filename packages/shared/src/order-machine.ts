/**
 * Order lifecycle (spec §6, decision D-05). Pure rules shared by the API (enforcement) and
 * the console (which button to show). No I/O here.
 *
 *   new ─accept→ preparing ─mark_ready→ ready ─dispatch→ out_for_delivery ─deliver→ delivered
 *                                          └──hand_over (pickup / dine-in)──────────→ picked_up
 *   new | preparing | ready ─cancel→ cancelled
 */
import type { FulfilmentType, OrderStatus } from './order-status.js';

export const ORDER_ACTIONS = [
  'accept',
  'mark_ready',
  'dispatch',
  'hand_over',
  'deliver',
  'cancel',
] as const;
export type OrderAction = (typeof ORDER_ACTIONS)[number];

type Rule = {
  from: readonly OrderStatus[];
  to: OrderStatus;
  fulfilment?: readonly FulfilmentType[];
};

const RULES: Record<OrderAction, Rule> = {
  accept: { from: ['new'], to: 'preparing' },
  mark_ready: { from: ['preparing'], to: 'ready' },
  dispatch: { from: ['ready'], to: 'out_for_delivery', fulfilment: ['delivery'] },
  hand_over: { from: ['ready'], to: 'picked_up', fulfilment: ['pickup', 'dine_in'] },
  deliver: { from: ['out_for_delivery'], to: 'delivered' },
  cancel: { from: ['new', 'preparing', 'ready'], to: 'cancelled' },
};

export type TransitionCheck =
  { ok: true; to: OrderStatus } | { ok: false; reason: 'wrong_status' | 'wrong_fulfilment' };

export function checkTransition(
  order: { status: OrderStatus; fulfilment: FulfilmentType },
  action: OrderAction,
): TransitionCheck {
  const rule = RULES[action];
  if (!rule.from.includes(order.status)) return { ok: false, reason: 'wrong_status' };
  if (rule.fulfilment && !rule.fulfilment.includes(order.fulfilment)) {
    return { ok: false, reason: 'wrong_fulfilment' };
  }
  return { ok: true, to: rule.to };
}

/** Actions allowed right now, main action first. */
export function availableActions(order: {
  status: OrderStatus;
  fulfilment: FulfilmentType;
}): OrderAction[] {
  return ORDER_ACTIONS.filter((a) => checkTransition(order, a).ok).sort(
    (a, b) => Number(a === 'cancel') - Number(b === 'cancel'),
  );
}

/** The single forward step the board shows as its big button (never cancel). */
export function primaryAction(order: {
  status: OrderStatus;
  fulfilment: FulfilmentType;
}): OrderAction | null {
  return availableActions(order).find((a) => a !== 'cancel') ?? null;
}

export const ACTION_LABEL: Record<OrderAction, string> = {
  accept: 'Accept order',
  mark_ready: 'Mark ready',
  dispatch: 'Send for delivery',
  hand_over: 'Hand over',
  deliver: 'Mark delivered',
  cancel: 'Cancel order',
};

export const STATUS_LABEL: Record<OrderStatus, string> = {
  new: 'New',
  preparing: 'Preparing',
  ready: 'Ready',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  picked_up: 'Picked up',
  cancelled: 'Cancelled',
};

/** Which timestamp column each target status stamps. */
export const STATUS_TIMESTAMP: Partial<
  Record<OrderStatus, 'acceptedAt' | 'readyAt' | 'dispatchedAt' | 'completedAt' | 'cancelledAt'>
> = {
  preparing: 'acceptedAt',
  ready: 'readyAt',
  out_for_delivery: 'dispatchedAt',
  delivered: 'completedAt',
  picked_up: 'completedAt',
  cancelled: 'cancelledAt',
};

/**
 * Indian financial year label for a date in IST, e.g. 1 Dec 2026 → "2627", 15 Mar 2027 → "2627",
 * 1 Apr 2027 → "2728".
 */
export function financialYear(date: Date): string {
  const ist = new Date(date.getTime() + 330 * 60_000);
  const y = ist.getUTCFullYear();
  const start = ist.getUTCMonth() >= 3 ? y : y - 1;
  return `${String(start % 100).padStart(2, '0')}${String((start + 1) % 100).padStart(2, '0')}`;
}

/** e.g. ("KFE", "2627", 42) → "KFE-2627-00042" */
export const formatInvoiceNumber = (prefix: string, fy: string, seq: number): string =>
  `${prefix}-${fy}-${String(seq).padStart(5, '0')}`;
