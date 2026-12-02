import { Body, Controller, Get, NotFoundException, Patch } from '@nestjs/common';
import { readSettings, UpdateStoreSchema, type Me, type Store } from '@kfe/shared';
import type { Prisma } from '@kfe/db';
import type { z } from 'zod';
import { CurrentStaff, Roles } from '../auth/decorators.js';
import type { StaffPrincipal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { PrismaService } from '../prisma/prisma.service.js';

const storeSelect = {
  id: true,
  slug: true,
  name: true,
  legalName: true,
  gstin: true,
  fssaiNo: true,
  phone: true,
  whatsapp: true,
  email: true,
  addressLine1: true,
  addressLine2: true,
  city: true,
  state: true,
  pincode: true,
  timezone: true,
  invoicePrefix: true,
  isAcceptingOrders: true,
  settings: true,
} as const;

@Controller()
export class StoreController {
  constructor(private readonly prisma: PrismaService) {}

  /** GET /v1/me — who is signed in, with their store. */
  @Get('me')
  async me(@CurrentStaff() staff: StaffPrincipal): Promise<Me> {
    const store = await this.prisma.db.store.findUnique({
      where: { id: staff.storeId },
      select: { id: true, name: true, slug: true },
    });
    if (!store)
      throw new NotFoundException({ code: 'store_not_found', message: 'Store not found.' });
    return { id: staff.staffId, name: staff.name, email: staff.email, role: staff.role, store };
  }

  /** GET /v1/store — profile + settings (defaults filled in) for every console screen. */
  @Get('store')
  async store(@CurrentStaff() staff: StaffPrincipal): Promise<Store> {
    const s = await this.prisma.db.store.findUnique({
      where: { id: staff.storeId },
      select: storeSelect,
    });
    if (!s) throw new NotFoundException({ code: 'store_not_found', message: 'Store not found.' });
    return { ...s, settings: readSettings(s.settings) };
  }

  /** PATCH /v1/store — owners and managers: details, accepting-orders switch, settings. */
  @Roles('manager')
  @Patch('store')
  async update(
    @CurrentStaff() staff: StaffPrincipal,
    @Body(new ZodPipe(UpdateStoreSchema)) body: z.output<typeof UpdateStoreSchema>,
  ): Promise<Store> {
    const { settings, ...fields } = body;
    const s = await this.prisma.db.store.update({
      where: { id: staff.storeId },
      data: {
        ...fields,
        ...(settings ? { settings: settings as unknown as Prisma.InputJsonValue } : {}),
      },
      select: storeSelect,
    });
    return { ...s, settings: readSettings(s.settings) };
  }
}
