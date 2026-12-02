import { z } from 'zod';
import { ORDER_ACTIONS } from './order-machine.js';
import { FULFILMENT_TYPES, ORDER_STATUSES, PAYMENT_STATUSES } from './order-status.js';

export const OrderStatusSchema = z.enum(ORDER_STATUSES);
export const FulfilmentSchema = z.enum(FULFILMENT_TYPES);
export const PaymentStatusSchema = z.enum(PAYMENT_STATUSES);
export const OrderChannelSchema = z.enum(['online', 'counter', 'phone']);
/** Modes staff can record by hand. Online (Razorpay) payments arrive by webhook in P2. */
export const ManualPaymentModeSchema = z.enum(['cash', 'upi', 'card']);
export const PaymentModeSchema = z.enum([
  'cod',
  'cash',
  'upi',
  'card',
  'netbanking',
  'wallet',
  'online',
]);
export const OrderActionSchema = z.enum(ORDER_ACTIONS);

const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ]{10,15}$/, 'Enter a valid phone number');

// ── Create (counter / phone) ────────────────────────────

export const AddressInputSchema = z.object({
  line1: z.string().trim().min(1, 'Enter the house / street').max(120),
  area: z.string().trim().min(1, 'Enter the area').max(60),
  landmark: z.string().trim().max(80).optional(),
  city: z.string().trim().max(40).default('Mangaluru'),
  pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, '6-digit pincode')
    .optional(),
});
export type AddressInput = z.input<typeof AddressInputSchema>;

export const CreateOrderSchema = z
  .object({
    channel: z.enum(['counter', 'phone']),
    fulfilment: FulfilmentSchema,
    customer: z
      .object({
        name: z.string().trim().max(80).optional(),
        phone: phone.optional(),
      })
      .default({}),
    address: AddressInputSchema.optional(),
    items: z
      .array(
        z.object({
          variantId: z.string().uuid(),
          quantity: z.number().int().min(1).max(500),
          note: z.string().trim().max(120).optional(),
        }),
      )
      .min(1, 'Add at least one dish')
      .max(100),
    deliveryFeePaise: z.number().int().min(0).max(100_000).default(0),
    couponCode: z.string().trim().toUpperCase().max(30).optional(),
    note: z.string().trim().max(300).optional(),
    /** Paid now at the counter */
    payment: z.object({ mode: ManualPaymentModeSchema }).optional(),
    /** Counter bills usually skip "New" — the kitchen starts straight away. */
    startPreparing: z.boolean().default(false),
  })
  .refine((o) => o.fulfilment !== 'delivery' || !!o.address, {
    message: 'Delivery orders need an address',
    path: ['address'],
  })
  .refine((o) => o.fulfilment !== 'delivery' || !!o.customer.phone, {
    message: 'Delivery orders need a phone number',
    path: ['customer', 'phone'],
  });
export type CreateOrder = z.input<typeof CreateOrderSchema>;

// ── Actions & payments ─────────────────────────────────

export const OrderActionInputSchema = z.object({
  action: OrderActionSchema,
  /** cancel */
  reason: z.string().trim().min(1).max(200).optional(),
  /** dispatch — manual rider until the delivery app (P3) */
  rider: z.object({ name: z.string().trim().min(1).max(60), phone: phone.optional() }).optional(),
  /** deliver / hand_over on an unpaid order: money collected at the door */
  collected: z.object({ mode: ManualPaymentModeSchema }).optional(),
});
export type OrderActionInput = z.input<typeof OrderActionInputSchema>;

export const RecordPaymentSchema = z.object({
  mode: ManualPaymentModeSchema,
  /** Defaults to the full amount due */
  amountPaise: z.number().int().min(1).max(10_000_000).optional(),
  note: z.string().trim().max(120).optional(),
});
export type RecordPayment = z.input<typeof RecordPaymentSchema>;

/** Money given back. Owners and managers only; a reason is always kept. */
export const RecordRefundSchema = z.object({
  mode: ManualPaymentModeSchema,
  /** Defaults to everything still refundable */
  amountPaise: z.number().int().min(1).max(10_000_000).optional(),
  reason: z.string().trim().min(1, 'Say why the money is going back').max(200),
});
export type RecordRefund = z.input<typeof RecordRefundSchema>;

// ── Read models ────────────────────────────────────────

export const OrderSummarySchema = z.object({
  id: z.string().uuid(),
  number: z.number().int(),
  channel: OrderChannelSchema,
  fulfilment: FulfilmentSchema,
  status: OrderStatusSchema,
  paymentStatus: PaymentStatusSchema,
  paymentMode: PaymentModeSchema.nullable(),
  customerName: z.string().nullable(),
  customerPhone: z.string().nullable(),
  area: z.string().nullable(),
  items: z.array(
    z.object({ name: z.string(), variantName: z.string().nullable(), quantity: z.number().int() }),
  ),
  totalPaise: z.number().int(),
  amountDuePaise: z.number().int(),
  riderName: z.string().nullable(),
  invoiceNumber: z.string().nullable(),
  placedAt: z.string(),
  /** when the current status began */
  statusSince: z.string(),
});
export type OrderSummary = z.infer<typeof OrderSummarySchema>;

export const OrderListSchema = z.object({
  orders: z.array(OrderSummarySchema),
  counts: z.record(z.string(), z.number().int()),
});
export type OrderList = z.infer<typeof OrderListSchema>;

export const OrderDetailSchema = OrderSummarySchema.extend({
  address: AddressInputSchema.partial().nullable(),
  customerNote: z.string().nullable(),
  internalNote: z.string().nullable(),
  cancelReason: z.string().nullable(),
  riderPhone: z.string().nullable(),
  couponCode: z.string().nullable(),
  kotPrintedAt: z.string().nullable(),
  lines: z.array(
    z.object({
      id: z.string().uuid(),
      name: z.string(),
      variantName: z.string().nullable(),
      quantity: z.number().int(),
      unitPricePaise: z.number().int(),
      lineTotalPaise: z.number().int(),
      discountPaise: z.number().int(),
      taxRateBps: z.number().int(),
      hsnCode: z.string().nullable(),
      note: z.string().nullable(),
    }),
  ),
  bill: z.object({
    subtotalPaise: z.number().int(),
    discountPaise: z.number().int(),
    deliveryFeePaise: z.number().int(),
    packagingFeePaise: z.number().int(),
    taxPaise: z.number().int(),
    roundOffPaise: z.number().int(),
    totalPaise: z.number().int(),
    amountPaidPaise: z.number().int(),
    refundedPaise: z.number().int(),
    /** paid minus already refunded */
    refundablePaise: z.number().int(),
  }),
  payments: z.array(
    z.object({
      id: z.string().uuid(),
      mode: PaymentModeSchema,
      amountPaise: z.number().int(),
      provider: z.string(),
      createdAt: z.string(),
      receivedBy: z.string().nullable(),
    }),
  ),
  events: z.array(
    z.object({
      id: z.string().uuid(),
      type: z.string(),
      fromStatus: OrderStatusSchema.nullable(),
      toStatus: OrderStatusSchema.nullable(),
      actor: z.string().nullable(),
      note: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
});
export type OrderDetail = z.infer<typeof OrderDetailSchema>;

export const PrintKindSchema = z.enum(['kot', 'receipt', 'invoice']);
export type PrintKind = z.infer<typeof PrintKindSchema>;
export const PrintedSchema = z.object({ kind: PrintKindSchema });

export const OrderListQuerySchema = z.object({
  /** board: everything not finished + today's finished · list: one day */
  view: z.enum(['board', 'list']).default('board'),
  /** YYYY-MM-DD in IST, list view only */
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  status: OrderStatusSchema.optional(),
  q: z.string().trim().max(60).optional(),
});
export type OrderListQuery = z.infer<typeof OrderListQuerySchema>;
