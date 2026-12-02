import { Injectable, NotFoundException } from '@nestjs/common';
import {
  CUSTOMER_PAGE_SIZE,
  sameAddress,
  type AddressInput,
  type CustomerDetail,
  type CustomerList,
  type CustomerListQuery,
  type CustomerLookup,
  type CustomerRow,
  type SaveAddress,
  type SavedAddress,
  type UpdateCustomer,
} from '@kfe/shared';
import { Prisma } from '@kfe/db';
import { PrismaService } from '../prisma/prisma.service.js';
import { normalizePhone, summarySelect, toSummary } from '../orders/orders.service.js';

type Tx = Prisma.TransactionClient;

type AddressRow = {
  id: string;
  label: string | null;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  pincode: string;
  isDefault: boolean;
};

export const toSavedAddress = (a: AddressRow): SavedAddress => ({
  id: a.id,
  label: a.label,
  line1: a.line1,
  area: a.line2,
  landmark: a.landmark,
  city: a.city,
  pincode: a.pincode || null,
  isDefault: a.isDefault,
});

const addressData = (a: AddressInput & { label?: string }) => ({
  label: a.label || null,
  line1: a.line1.trim(),
  line2: a.area?.trim() || null,
  landmark: a.landmark?.trim() || null,
  city: a.city?.trim() || 'Mangaluru',
  state: 'Karnataka',
  pincode: a.pincode ?? '',
});

const addressOrder = [{ isDefault: 'desc' as const }, { createdAt: 'desc' as const }];

/**
 * Saves a delivery address to the customer's book unless an equal one is there already.
 * Called inside the order-create transaction so phone orders build the book automatically.
 */
export async function rememberAddress(tx: Tx, customerId: string, address: AddressInput) {
  const existing = await tx.address.findMany({
    where: { customerId },
    select: { line1: true, line2: true },
  });
  if (existing.some((e) => sameAddress({ line1: e.line1, area: e.line2 }, address))) return;
  await tx.address.create({
    data: { customerId, ...addressData(address), isDefault: existing.length === 0 },
  });
}

type StatsRow = {
  id: string;
  name: string | null;
  phone: string;
  source: string;
  created_at: Date;
  order_count: bigint | number;
  spent: bigint | number | null;
  last_order_at: Date | null;
  total?: bigint | number;
};

const toRow = (r: StatsRow): CustomerRow => ({
  id: r.id,
  name: r.name,
  phone: r.phone,
  source: r.source,
  orderCount: Number(r.order_count),
  spentPaise: Number(r.spent ?? 0),
  lastOrderAt: r.last_order_at?.toISOString() ?? null,
  createdAt: r.created_at.toISOString(),
});

const SORT_SQL = {
  recent: Prisma.sql`last_order_at DESC NULLS LAST, c.created_at DESC`,
  orders: Prisma.sql`order_count DESC, spent DESC NULLS LAST`,
  spent: Prisma.sql`spent DESC NULLS LAST, order_count DESC`,
  name: Prisma.sql`lower(c.name) ASC NULLS LAST, c.phone`,
} as const;

const notFound = () =>
  new NotFoundException({ code: 'customer_not_found', message: 'Customer not found.' });

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(storeId: string, q: CustomerListQuery): Promise<CustomerList> {
    const page = Number(q.page ?? 1);
    const sort = q.sort ?? 'recent';
    const term = q.search?.trim() ?? '';
    const digits = term.replace(/\D/g, '');
    const phoneMatch =
      digits.length >= 3 ? Prisma.sql` OR c.phone LIKE ${`%${digits}%`}` : Prisma.empty;
    const filter = term ? Prisma.sql`AND (c.name ILIKE ${`%${term}%`}${phoneMatch})` : Prisma.empty;
    const rows = await this.prisma.db.$queryRaw<StatsRow[]>`
      SELECT c.id, c.name, c.phone, c.source::text AS source, c.created_at,
             count(o.id) FILTER (WHERE o.status <> 'cancelled') AS order_count,
             sum(o.total_paise) FILTER (WHERE o.status <> 'cancelled') AS spent,
             max(o.placed_at) FILTER (WHERE o.status <> 'cancelled') AS last_order_at,
             count(*) OVER () AS total
      FROM customers c
      LEFT JOIN orders o ON o.customer_id = c.id
      WHERE c.store_id = ${storeId}::uuid ${filter}
      GROUP BY c.id
      ORDER BY ${SORT_SQL[sort]}
      LIMIT ${CUSTOMER_PAGE_SIZE} OFFSET ${(page - 1) * CUSTOMER_PAGE_SIZE}`;
    return {
      customers: rows.map(toRow),
      total: rows[0] ? Number(rows[0].total) : 0,
      page,
      pageSize: CUSTOMER_PAGE_SIZE,
    };
  }

  async detail(storeId: string, id: string): Promise<CustomerDetail> {
    const c = await this.prisma.db.customer.findFirst({
      where: { id, storeId },
      select: { email: true, gstin: true, notes: true, addresses: { orderBy: addressOrder } },
    });
    if (!c) throw notFound();
    const [stats] = await this.prisma.db.$queryRaw<
      (StatsRow & {
        first_order_at: Date | null;
        cancelled_count: bigint | number;
        due: bigint | number | null;
      })[]
    >`
      SELECT c.id, c.name, c.phone, c.source::text AS source, c.created_at,
             count(o.id) FILTER (WHERE o.status <> 'cancelled') AS order_count,
             sum(o.total_paise) FILTER (WHERE o.status <> 'cancelled') AS spent,
             max(o.placed_at) FILTER (WHERE o.status <> 'cancelled') AS last_order_at,
             min(o.placed_at) FILTER (WHERE o.status <> 'cancelled') AS first_order_at,
             count(o.id) FILTER (WHERE o.status = 'cancelled') AS cancelled_count,
             sum(greatest(o.total_paise - o.amount_paid_paise, 0))
               FILTER (WHERE o.status IN ('delivered', 'picked_up')) AS due
      FROM customers c
      LEFT JOIN orders o ON o.customer_id = c.id
      WHERE c.id = ${id}::uuid
      GROUP BY c.id`;
    if (!stats) throw notFound();
    const orders = await this.prisma.db.order.findMany({
      where: { storeId, customerId: id },
      orderBy: { placedAt: 'desc' },
      take: 20,
      select: summarySelect,
    });
    return {
      ...toRow(stats),
      email: c.email,
      gstin: c.gstin,
      notes: c.notes,
      firstOrderAt: stats.first_order_at?.toISOString() ?? null,
      cancelledCount: Number(stats.cancelled_count),
      duePaise: Number(stats.due ?? 0),
      addresses: c.addresses.map(toSavedAddress),
      orders: orders.map(toSummary),
    };
  }

  async lookup(storeId: string, rawPhone: string): Promise<CustomerLookup> {
    if (rawPhone.replace(/\D/g, '').length < 10) return { customer: null };
    const c = await this.prisma.db.customer.findUnique({
      where: { storeId_phone: { storeId, phone: normalizePhone(rawPhone) } },
      select: {
        id: true,
        name: true,
        phone: true,
        notes: true,
        addresses: { orderBy: addressOrder },
      },
    });
    if (!c) return { customer: null };
    const where = { customerId: c.id, status: { not: 'cancelled' as const } };
    const [orderCount, last] = await Promise.all([
      this.prisma.db.order.count({ where }),
      this.prisma.db.order.findFirst({
        where,
        orderBy: { placedAt: 'desc' },
        select: { placedAt: true },
      }),
    ]);
    return {
      customer: {
        id: c.id,
        name: c.name,
        phone: c.phone,
        notes: c.notes,
        orderCount,
        lastOrderAt: last?.placedAt.toISOString() ?? null,
        addresses: c.addresses.map(toSavedAddress),
      },
    };
  }

  async update(storeId: string, id: string, body: UpdateCustomer): Promise<CustomerDetail> {
    await this.own(storeId, id);
    await this.prisma.db.customer.update({
      where: { id },
      data: body as Prisma.CustomerUpdateInput,
    });
    return this.detail(storeId, id);
  }

  async addAddress(storeId: string, id: string, body: SaveAddress): Promise<CustomerDetail> {
    await this.own(storeId, id);
    await this.prisma.db.$transaction(async (tx) => {
      const count = await tx.address.count({ where: { customerId: id } });
      const isDefault = count === 0 || !!body.isDefault;
      if (isDefault && count) {
        await tx.address.updateMany({ where: { customerId: id }, data: { isDefault: false } });
      }
      await tx.address.create({ data: { customerId: id, ...addressData(body), isDefault } });
    });
    return this.detail(storeId, id);
  }

  async updateAddress(
    storeId: string,
    id: string,
    addressId: string,
    body: SaveAddress,
  ): Promise<CustomerDetail> {
    await this.ownAddress(storeId, id, addressId);
    await this.prisma.db.$transaction(async (tx) => {
      if (body.isDefault) {
        await tx.address.updateMany({ where: { customerId: id }, data: { isDefault: false } });
      }
      await tx.address.update({
        where: { id: addressId },
        data: { ...addressData(body), ...(body.isDefault ? { isDefault: true } : {}) },
      });
    });
    return this.detail(storeId, id);
  }

  async removeAddress(storeId: string, id: string, addressId: string): Promise<CustomerDetail> {
    const a = await this.ownAddress(storeId, id, addressId);
    await this.prisma.db.$transaction(async (tx) => {
      await tx.address.delete({ where: { id: addressId } });
      if (a.isDefault) {
        const next = await tx.address.findFirst({
          where: { customerId: id },
          orderBy: { createdAt: 'desc' },
          select: { id: true },
        });
        if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
      }
    });
    return this.detail(storeId, id);
  }

  private async own(storeId: string, id: string) {
    const c = await this.prisma.db.customer.findFirst({
      where: { id, storeId },
      select: { id: true },
    });
    if (!c) throw notFound();
  }

  private async ownAddress(storeId: string, id: string, addressId: string) {
    const a = await this.prisma.db.address.findFirst({
      where: { id: addressId, customerId: id, customer: { storeId } },
      select: { isDefault: true },
    });
    if (!a)
      throw new NotFoundException({ code: 'address_not_found', message: 'Address not found.' });
    return a;
  }
}
