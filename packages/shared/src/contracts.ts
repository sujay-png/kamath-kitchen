/**
 * API contracts shared by the NestJS API (validation) and the clients (types).
 * Zod schemas are the single source of truth for request/response shapes (decision D-11).
 */
import { z } from 'zod';

export const StaffRoleSchema = z.enum(['owner', 'manager', 'cashier', 'kitchen', 'rider']);
export type StaffRole = z.infer<typeof StaffRoleSchema>;

export const ApiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.unknown().optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

// ── Store ──────────────────────────────────────────────

export const StoreSchema = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  name: z.string(),
  legalName: z.string().nullable(),
  gstin: z.string().nullable(),
  fssaiNo: z.string().nullable(),
  phone: z.string().nullable(),
  whatsapp: z.string().nullable(),
  addressLine1: z.string().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  pincode: z.string().nullable(),
  timezone: z.string(),
  invoicePrefix: z.string(),
  isAcceptingOrders: z.boolean(),
});
export type Store = z.infer<typeof StoreSchema>;

// ── Me (signed-in staff member) ─────────────────────────

export const MeSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  email: z.string().nullable(),
  role: StaffRoleSchema,
  store: z.object({ id: z.string().uuid(), name: z.string(), slug: z.string() }),
});
export type Me = z.infer<typeof MeSchema>;

// ── Menu ───────────────────────────────────────────────

export const MenuVariantSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  pricePaise: z.number().int(),
  mrpPaise: z.number().int().nullable(),
  stockQty: z.number().int().nullable(),
  lowStockThreshold: z.number().int(),
  isAvailable: z.boolean(),
  isDefault: z.boolean(),
});
export type MenuVariant = z.infer<typeof MenuVariantSchema>;

export const MenuProductSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  images: z.array(z.string()),
  isVeg: z.boolean(),
  isBestseller: z.boolean(),
  status: z.enum(['active', 'hidden', 'archived']),
  taxRateBps: z.number().int(),
  variants: z.array(MenuVariantSchema),
});
export type MenuProduct = z.infer<typeof MenuProductSchema>;

export const MenuCategorySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  isVisible: z.boolean(),
  availableFromMin: z.number().int().nullable(),
  availableToMin: z.number().int().nullable(),
  products: z.array(MenuProductSchema),
});
export type MenuCategory = z.infer<typeof MenuCategorySchema>;

export const MenuResponseSchema = z.object({
  categories: z.array(MenuCategorySchema),
  /** Products not linked to any category */
  uncategorized: z.array(MenuProductSchema),
});
export type MenuResponse = z.infer<typeof MenuResponseSchema>;

export const MenuQuerySchema = z.object({
  /** Include hidden/archived products (admin views) */
  includeHidden: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});
export type MenuQuery = z.infer<typeof MenuQuerySchema>;
