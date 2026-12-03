/**
 * API contracts shared by the NestJS API (validation) and the clients (types).
 * Zod schemas are the single source of truth for request/response shapes (decision D-11).
 */
import { z } from 'zod';
import { StoreSettingsSchema } from './store-settings.js';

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
  email: z.string().nullable(),
  addressLine1: z.string().nullable(),
  addressLine2: z.string().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  pincode: z.string().nullable(),
  timezone: z.string(),
  invoicePrefix: z.string(),
  isAcceptingOrders: z.boolean(),
  settings: StoreSettingsSchema,
});
export type Store = z.infer<typeof StoreSchema>;

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable();

export const UpdateStoreSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter the store name').max(80),
    legalName: optText(120),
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
    fssaiNo: z
      .string()
      .trim()
      .regex(/^(\d{14})?$/, 'FSSAI licence number is 14 digits')
      .transform((v) => (v === '' ? null : v))
      .nullable(),
    phone: optText(20),
    whatsapp: optText(20),
    email: z
      .string()
      .trim()
      .email('Enter a valid email')
      .or(z.literal(''))
      .transform((v) => (v === '' ? null : v))
      .nullable(),
    addressLine1: optText(120),
    addressLine2: optText(120),
    city: optText(40),
    state: optText(40),
    pincode: z
      .string()
      .trim()
      .regex(/^(\d{6})?$/, 'Pincode is 6 digits')
      .transform((v) => (v === '' ? null : v))
      .nullable(),
    invoicePrefix: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{2,6}$/, '2–6 letters or digits, e.g. KFE'),
    isAcceptingOrders: z.boolean(),
    settings: StoreSettingsSchema,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateStore = z.input<typeof UpdateStoreSchema>;

// ── Me (signed-in staff member) ─────────────────────────

export const MeSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  email: z.string().nullable(),
  role: StaffRoleSchema,
  store: z.object({ id: z.string().uuid(), name: z.string(), slug: z.string() }),
});
export type Me = z.infer<typeof MeSchema>;

// ── Staff ──────────────────────────────────────────────

export const StaffMemberSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  role: StaffRoleSchema,
  active: z.boolean(),
  /** false until the person accepts the invite and has a login */
  hasLogin: z.boolean(),
  createdAt: z.string(),
});
export type StaffMember = z.infer<typeof StaffMemberSchema>;

export const StaffListSchema = z.object({ staff: z.array(StaffMemberSchema) });
export type StaffList = z.infer<typeof StaffListSchema>;

export const InviteStaffSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ]{10,15}$/, 'Enter a valid phone number')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  role: StaffRoleSchema,
});
export type InviteStaff = z.input<typeof InviteStaffSchema>;

export const UpdateStaffSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    role: StaffRoleSchema.optional(),
    active: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type UpdateStaff = z.infer<typeof UpdateStaffSchema>;

/** Which console sections each role may open. Owners see everything. */
export const ROLE_ACCESS: Record<StaffRole, readonly string[]> = {
  owner: ['*'],
  manager: ['*'],
  cashier: ['/orders', '/quick-bill', '/customers', '/menu'],
  kitchen: ['/orders'],
  rider: [],
};

export function canAccess(role: StaffRole, path: string): boolean {
  const allowed = ROLE_ACCESS[role];
  return allowed.includes('*') || allowed.some((p) => path === p || path.startsWith(p + '/'));
}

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
  categoryIds: z.array(z.string().uuid()),
  hsnCode: z.string().nullable(),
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

// ── Menu editing ───────────────────────────────────────

const paise = z.number().int('Use whole paise').min(0, 'Cannot be negative').max(10_000_000);
const minuteOfDay = z.number().int().min(0).max(1440);

export const VariantInputSchema = z.object({
  /** Present when editing an existing size */
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, 'Name the size, e.g. "1 kg" or "Regular"').max(40),
  pricePaise: paise,
  mrpPaise: paise.nullable().optional(),
  /** null = stock not tracked */
  stockQty: z.number().int().min(0).nullable().optional(),
  lowStockThreshold: z.number().int().min(0).max(10_000).optional(),
  isAvailable: z.boolean().optional(),
});
export type VariantInput = z.infer<typeof VariantInputSchema>;

export const MAX_DISH_PHOTOS = 6;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** 5 MB, same as the storage bucket limit. */
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/** POST /v1/menu/photos — ask for a one-time upload link. */
export const PhotoUploadRequestSchema = z.object({
  contentType: z.enum(PHOTO_TYPES, { message: 'Use a JPG, PNG or WebP photo' }),
  /** The dish it is for (empty while adding a new dish). */
  productId: z.string().uuid().nullable().optional(),
});
export type PhotoUploadRequest = z.infer<typeof PhotoUploadRequestSchema>;

export const PhotoUploadSchema = z.object({
  /** PUT the file here (valid ~2 hours, once). */
  uploadUrl: z.string().url(),
  /** Public URL to save on the dish after the upload. */
  url: z.string().url(),
});
export type PhotoUpload = z.infer<typeof PhotoUploadSchema>;

export const DishInputSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter a dish name').max(80),
    description: z.string().trim().max(500).nullable().optional(),
    categoryIds: z.array(z.string().uuid()).max(10).default([]),
    isVeg: z.boolean().default(true),
    isBestseller: z.boolean().default(false),
    status: z.enum(['active', 'hidden', 'archived']).default('active'),
    /** GST in basis points: 0, 500, 1200, 1800, 2800 */
    taxRateBps: z
      .number()
      .int()
      .refine((v) => [0, 500, 1200, 1800, 2800].includes(v), 'Pick a GST rate')
      .default(500),
    hsnCode: z.string().trim().max(10).nullable().optional(),
    /** Photo URLs, first = main. Omit to keep the current photos. Must be this store's uploads. */
    images: z
      .array(z.string().url())
      .max(MAX_DISH_PHOTOS, `At most ${MAX_DISH_PHOTOS} photos`)
      .optional(),
    variants: z.array(VariantInputSchema).min(1, 'Add at least one size').max(12),
  })
  .refine((d) => new Set(d.variants.map((v) => v.name.toLowerCase())).size === d.variants.length, {
    message: 'Each size needs a different name',
    path: ['variants'],
  });
export type DishInput = z.input<typeof DishInputSchema>;

export const VariantPatchSchema = z
  .object({
    isAvailable: z.boolean().optional(),
    stockQty: z.number().int().min(0).nullable().optional(),
    pricePaise: paise.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export type VariantPatch = z.infer<typeof VariantPatchSchema>;

export const CategoryInputSchema = z.object({
  name: z.string().trim().min(1, 'Enter a category name').max(40),
  isVisible: z.boolean().optional(),
  availableFromMin: minuteOfDay.nullable().optional(),
  availableToMin: minuteOfDay.nullable().optional(),
});
export type CategoryInput = z.infer<typeof CategoryInputSchema>;

export const CategoryPatchSchema = CategoryInputSchema.partial().refine(
  (v) => Object.keys(v).length > 0,
  'Nothing to update',
);
export type CategoryPatch = z.infer<typeof CategoryPatchSchema>;

export const ReorderSchema = z.object({ ids: z.array(z.string().uuid()).min(1).max(200) });
export type Reorder = z.infer<typeof ReorderSchema>;

export const MenuQuerySchema = z.object({
  /** Include hidden/archived products (admin views) */
  includeHidden: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});
export type MenuQuery = z.infer<typeof MenuQuerySchema>;
