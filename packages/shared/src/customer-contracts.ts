import { z } from 'zod';
import { AddressInputSchema, OrderSummarySchema } from './order-contracts.js';

/** Blank → null for optional text fields edited in forms. */
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable();

export const CUSTOMER_SORTS = ['recent', 'orders', 'spent', 'name'] as const;
export const CUSTOMER_PAGE_SIZE = 50;

export const CustomerListQuerySchema = z.object({
  search: z.string().trim().max(60).optional(),
  sort: z.enum(CUSTOMER_SORTS).default('recent'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export type CustomerListQuery = z.input<typeof CustomerListQuerySchema>;

export const CustomerRowSchema = z.object({
  id: z.string().uuid(),
  name: z.string().nullable(),
  phone: z.string(),
  source: z.string(),
  /** Orders that were not cancelled */
  orderCount: z.number().int(),
  spentPaise: z.number().int(),
  lastOrderAt: z.string().nullable(),
  createdAt: z.string(),
});
export type CustomerRow = z.infer<typeof CustomerRowSchema>;

export const CustomerListSchema = z.object({
  customers: z.array(CustomerRowSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});
export type CustomerList = z.infer<typeof CustomerListSchema>;

/** A saved address. `area` is stored in addresses.line2. */
export const SavedAddressSchema = z.object({
  id: z.string().uuid(),
  label: z.string().nullable(),
  line1: z.string(),
  area: z.string().nullable(),
  landmark: z.string().nullable(),
  city: z.string(),
  pincode: z.string().nullable(),
  isDefault: z.boolean(),
});
export type SavedAddress = z.infer<typeof SavedAddressSchema>;

export const CustomerDetailSchema = CustomerRowSchema.extend({
  email: z.string().nullable(),
  gstin: z.string().nullable(),
  notes: z.string().nullable(),
  firstOrderAt: z.string().nullable(),
  cancelledCount: z.number().int(),
  /** Unpaid balance across delivered/picked-up orders */
  duePaise: z.number().int(),
  addresses: z.array(SavedAddressSchema),
  /** Latest 20 orders, newest first */
  orders: z.array(OrderSummarySchema),
});
export type CustomerDetail = z.infer<typeof CustomerDetailSchema>;

/** Quick bill: who is this phone number? */
export const CustomerLookupSchema = z.object({
  customer: z
    .object({
      id: z.string().uuid(),
      name: z.string().nullable(),
      phone: z.string(),
      notes: z.string().nullable(),
      orderCount: z.number().int(),
      lastOrderAt: z.string().nullable(),
      addresses: z.array(SavedAddressSchema),
    })
    .nullable(),
});
export type CustomerLookup = z.infer<typeof CustomerLookupSchema>;

export const UpdateCustomerSchema = z
  .object({
    name: optText(80),
    email: z
      .string()
      .trim()
      .email('Enter a valid email')
      .or(z.literal(''))
      .transform((v) => (v === '' ? null : v))
      .nullable(),
    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .regex(
        /^(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])?$/,
        'GSTIN is 15 characters, e.g. 29ABCDE1234F1Z5',
      )
      .transform((v) => (v === '' ? null : v))
      .nullable(),
    notes: optText(500),
  })
  .partial()
  .refine((o) => Object.keys(o).length > 0, { message: 'Nothing to update' });
export type UpdateCustomer = z.input<typeof UpdateCustomerSchema>;

export const SaveAddressSchema = AddressInputSchema.extend({
  label: z.string().trim().max(30).optional(),
  isDefault: z.boolean().optional(),
});
export type SaveAddress = z.input<typeof SaveAddressSchema>;

/** Same place? Compares house/street + area loosely (case, spaces, punctuation). */
export function sameAddress(
  a: { line1: string; area?: string | null },
  b: { line1: string; area?: string | null },
): boolean {
  const k = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return k(a.line1) === k(b.line1) && k(a.area) === k(b.area);
}
