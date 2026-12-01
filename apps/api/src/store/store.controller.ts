import { Controller, Get, NotFoundException } from '@nestjs/common';
import type { Me, Store } from '@kfe/shared';
import { CurrentStaff } from '../auth/decorators.js';
import type { StaffPrincipal } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';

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

  /** GET /v1/store — store profile used across the console (name, GSTIN, invoice prefix…). */
  @Get('store')
  async store(@CurrentStaff() staff: StaffPrincipal): Promise<Store> {
    const s = await this.prisma.db.store.findUnique({
      where: { id: staff.storeId },
      select: {
        id: true,
        slug: true,
        name: true,
        legalName: true,
        gstin: true,
        fssaiNo: true,
        phone: true,
        whatsapp: true,
        addressLine1: true,
        city: true,
        state: true,
        pincode: true,
        timezone: true,
        invoicePrefix: true,
        isAcceptingOrders: true,
      },
    });
    if (!s) throw new NotFoundException({ code: 'store_not_found', message: 'Store not found.' });
    return s;
  }
}
