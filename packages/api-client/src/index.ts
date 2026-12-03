import {
  ApiErrorSchema,
  CouponCheckSchema,
  CouponListSchema,
  CouponSchema,
  type Coupon,
  type CouponCheck,
  type CouponInput,
  CustomerDetailSchema,
  DashboardSchema,
  ReportSchema,
  type Report,
  type ReportKind,
  type Dashboard,
  type DashboardRange,
  CustomerListSchema,
  CustomerLookupSchema,
  type CustomerDetail,
  type CustomerList,
  type CustomerListQuery,
  type CustomerLookup,
  type SaveAddress,
  type UpdateCustomer,
  MeSchema,
  OrderDetailSchema,
  OrderListSchema,
  MenuCategorySchema,
  MenuProductSchema,
  PhotoUploadSchema,
  MenuVariantSchema,
  MenuResponseSchema,
  StaffListSchema,
  StaffMemberSchema,
  StoreSchema,
  type CategoryInput,
  type CategoryPatch,
  type DishInput,
  type CreateOrder,
  type InviteStaff,
  type OrderActionInput,
  type OrderDetail,
  type OrderList,
  type RecordPayment,
  type RecordRefund,
  type MenuCategory,
  type MenuProduct,
  type PhotoUpload,
  type PhotoUploadRequest,
  type MenuVariant,
  type VariantPatch,
  type Me,
  type MenuResponse,
  type StaffMember,
  type Store,
  type UpdateStaff,
  type UpdateStore,
} from '@kfe/shared';
import { z, type ZodType } from 'zod';

const CategoryOnlySchema = MenuCategorySchema.omit({ products: true });

/** Error thrown for any non-2xx response, carrying the API's `{ code, message, details }`. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

export type ApiClientOptions = {
  /** e.g. http://localhost:4000 */
  baseUrl: string;
  /** Returns the current Supabase access token, or null when signed out. */
  getToken: () => Promise<string | null> | string | null;
  fetch?: typeof fetch;
};

export function createApiClient({ baseUrl, getToken, fetch: f = fetch }: ApiClientOptions) {
  const root = baseUrl.replace(/\/+$/, '');

  async function request<T>(path: string, schema: ZodType<T>, init: RequestInit = {}): Promise<T> {
    const token = await getToken();
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    if (init.body !== undefined) headers.set('Content-Type', 'application/json');
    if (token) headers.set('Authorization', `Bearer ${token}`);

    let res: Response;
    try {
      res = await f(`${root}${path}`, { ...init, headers });
    } catch {
      throw new ApiRequestError(0, 'network', 'Cannot reach the server. Check your connection.');
    }

    const text = await res.text();
    const body: unknown = text ? JSON.parse(text) : null;

    if (!res.ok) {
      const err = ApiErrorSchema.safeParse(body);
      throw err.success
        ? new ApiRequestError(res.status, err.data.code, err.data.message, err.data.details)
        : new ApiRequestError(res.status, 'error', `Request failed (${res.status})`);
    }
    return schema.parse(body);
  }

  return {
    me: (): Promise<Me> => request('/v1/me', MeSchema),
    store: (): Promise<Store> => request('/v1/store', StoreSchema),
    updateStore: (body: UpdateStore): Promise<Store> =>
      request('/v1/store', StoreSchema, { method: 'PATCH', body: JSON.stringify(body) }),
    menu: (opts: { includeHidden?: boolean } = {}): Promise<MenuResponse> =>
      request(`/v1/menu${opts.includeHidden ? '?includeHidden=true' : ''}`, MenuResponseSchema),
    dishes: {
      create: (body: DishInput): Promise<MenuProduct> =>
        request('/v1/menu/dishes', MenuProductSchema, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      update: (id: string, body: DishInput): Promise<MenuProduct> =>
        request(`/v1/menu/dishes/${encodeURIComponent(id)}`, MenuProductSchema, {
          method: 'PUT',
          body: JSON.stringify(body),
        }),
      /** One-time upload link; PUT the file to uploadUrl, then save url on the dish. */
      photoUpload: (body: PhotoUploadRequest): Promise<PhotoUpload> =>
        request('/v1/menu/photos', PhotoUploadSchema, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
    },
    sizes: {
      patch: (id: string, body: VariantPatch): Promise<MenuVariant> =>
        request(`/v1/menu/sizes/${encodeURIComponent(id)}`, MenuVariantSchema, {
          method: 'PATCH',
          body: JSON.stringify(body),
        }),
    },
    categories: {
      create: (body: CategoryInput): Promise<MenuCategory> =>
        request('/v1/menu/categories', MenuCategorySchema, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      update: (id: string, body: CategoryPatch): Promise<Omit<MenuCategory, 'products'>> =>
        request(`/v1/menu/categories/${encodeURIComponent(id)}`, CategoryOnlySchema, {
          method: 'PATCH',
          body: JSON.stringify(body),
        }),
      reorder: async (ids: string[]): Promise<void> => {
        await request('/v1/menu/categories/reorder', z.null(), {
          method: 'POST',
          body: JSON.stringify({ ids }),
        });
      },
    },
    orders: {
      list: (
        q: { view?: 'board' | 'list'; date?: string; status?: string; q?: string } = {},
      ): Promise<OrderList> => {
        const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]);
        return request(`/v1/orders${p.size ? `?${p}` : ''}`, OrderListSchema);
      },
      get: (id: string): Promise<OrderDetail> =>
        request(`/v1/orders/${encodeURIComponent(id)}`, OrderDetailSchema),
      create: (body: CreateOrder): Promise<OrderDetail> =>
        request('/v1/orders', OrderDetailSchema, { method: 'POST', body: JSON.stringify(body) }),
      act: (id: string, body: OrderActionInput): Promise<OrderDetail> =>
        request(`/v1/orders/${encodeURIComponent(id)}/actions`, OrderDetailSchema, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      printed: async (id: string, kind: 'kot' | 'receipt' | 'invoice'): Promise<void> => {
        await request(`/v1/orders/${encodeURIComponent(id)}/printed`, z.null(), {
          method: 'POST',
          body: JSON.stringify({ kind }),
        });
      },
      refund: (id: string, body: RecordRefund): Promise<OrderDetail> =>
        request(`/v1/orders/${encodeURIComponent(id)}/refunds`, OrderDetailSchema, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      pay: (id: string, body: RecordPayment): Promise<OrderDetail> =>
        request(`/v1/orders/${encodeURIComponent(id)}/payments`, OrderDetailSchema, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
    },
    dashboard: (range: DashboardRange = 'today'): Promise<Dashboard> =>
      request(`/v1/dashboard?range=${range}`, DashboardSchema),
    report: (kind: ReportKind, from: string, to: string): Promise<Report> =>
      request(`/v1/reports/${kind}?from=${from}&to=${to}`, ReportSchema),
    coupons: {
      list: async (): Promise<Coupon[]> => (await request('/v1/coupons', CouponListSchema)).coupons,
      create: (body: CouponInput): Promise<Coupon> =>
        request('/v1/coupons', CouponSchema, { method: 'POST', body: JSON.stringify(body) }),
      update: (id: string, body: CouponInput): Promise<Coupon> =>
        request(`/v1/coupons/${encodeURIComponent(id)}`, CouponSchema, {
          method: 'PUT',
          body: JSON.stringify(body),
        }),
      check: (code: string, subtotalPaise: number, phone?: string): Promise<CouponCheck> => {
        const p = new URLSearchParams({ code, subtotal: String(subtotalPaise) });
        if (phone) p.set('phone', phone);
        return request(`/v1/coupons/check?${p}`, CouponCheckSchema);
      },
    },
    customers: {
      list: (q: CustomerListQuery = {}): Promise<CustomerList> => {
        const p = new URLSearchParams(
          Object.entries(q)
            .filter(([, v]) => v !== undefined && v !== '')
            .map(([k, v]) => [k, String(v)]),
        );
        return request(`/v1/customers${p.size ? `?${p}` : ''}`, CustomerListSchema);
      },
      get: (id: string): Promise<CustomerDetail> =>
        request(`/v1/customers/${encodeURIComponent(id)}`, CustomerDetailSchema),
      lookup: (phone: string): Promise<CustomerLookup> =>
        request(`/v1/customers/lookup?phone=${encodeURIComponent(phone)}`, CustomerLookupSchema),
      update: (id: string, body: UpdateCustomer): Promise<CustomerDetail> =>
        request(`/v1/customers/${encodeURIComponent(id)}`, CustomerDetailSchema, {
          method: 'PATCH',
          body: JSON.stringify(body),
        }),
      addAddress: (id: string, body: SaveAddress): Promise<CustomerDetail> =>
        request(`/v1/customers/${encodeURIComponent(id)}/addresses`, CustomerDetailSchema, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      updateAddress: (id: string, addressId: string, body: SaveAddress): Promise<CustomerDetail> =>
        request(
          `/v1/customers/${encodeURIComponent(id)}/addresses/${encodeURIComponent(addressId)}`,
          CustomerDetailSchema,
          { method: 'PUT', body: JSON.stringify(body) },
        ),
      removeAddress: (id: string, addressId: string): Promise<CustomerDetail> =>
        request(
          `/v1/customers/${encodeURIComponent(id)}/addresses/${encodeURIComponent(addressId)}`,
          CustomerDetailSchema,
          { method: 'DELETE' },
        ),
    },
    staff: {
      list: async (): Promise<StaffMember[]> => (await request('/v1/staff', StaffListSchema)).staff,
      invite: (body: InviteStaff): Promise<StaffMember> =>
        request('/v1/staff', StaffMemberSchema, { method: 'POST', body: JSON.stringify(body) }),
      update: (id: string, body: UpdateStaff): Promise<StaffMember> =>
        request(`/v1/staff/${encodeURIComponent(id)}`, StaffMemberSchema, {
          method: 'PATCH',
          body: JSON.stringify(body),
        }),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
