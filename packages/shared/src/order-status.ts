/** Food order lifecycle (spec §6, decision D-05). */
export const ORDER_STATUSES = [
  'new',
  'preparing',
  'ready',
  'out_for_delivery',
  'delivered',
  'picked_up',
  'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const FULFILMENT_TYPES = ['delivery', 'pickup', 'dine_in'] as const;
export type FulfilmentType = (typeof FULFILMENT_TYPES)[number];

export const ORDER_CHANNELS = ['online', 'counter', 'phone'] as const;
export type OrderChannel = (typeof ORDER_CHANNELS)[number];

export const PAYMENT_STATUSES = [
  'unpaid',
  'partially_paid',
  'paid',
  'refunded',
  'partially_refunded',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const TERMINAL_STATUSES: readonly OrderStatus[] = ['delivered', 'picked_up', 'cancelled'];
export const isTerminal = (s: OrderStatus): boolean => TERMINAL_STATUSES.includes(s);
