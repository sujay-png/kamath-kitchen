import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import {
  CouponCheckQuerySchema,
  CouponInputSchema,
  type Coupon,
  type CouponCheck,
} from '@kfe/shared';
import type { z } from 'zod';
import { CurrentStaff, Roles } from '../auth/decorators.js';
import type { StaffPrincipal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CouponsService } from './coupons.service.js';

@Controller('coupons')
@Roles('manager')
export class CouponsController {
  constructor(private readonly coupons: CouponsService) {}

  /** GET /v1/coupons — every coupon with how often it was used and what it gave away. */
  @Get()
  async list(@CurrentStaff() staff: StaffPrincipal): Promise<{ coupons: Coupon[] }> {
    return { coupons: await this.coupons.list(staff.storeId) };
  }

  /** GET /v1/coupons/check?code=&subtotal=&phone= — Quick bill preview (cashiers too). */
  @Roles('manager', 'cashier')
  @Get('check')
  check(
    @CurrentStaff() staff: StaffPrincipal,
    @Query(new ZodPipe(CouponCheckQuerySchema)) q: z.output<typeof CouponCheckQuerySchema>,
  ): Promise<CouponCheck> {
    return this.coupons.check(staff.storeId, q);
  }

  @Post()
  create(
    @CurrentStaff() staff: StaffPrincipal,
    @Body(new ZodPipe(CouponInputSchema)) body: z.output<typeof CouponInputSchema>,
  ): Promise<Coupon> {
    return this.coupons.create(staff.storeId, body);
  }

  /** PUT /v1/coupons/:id — full edit (also pause / resume via `active`). Coupons are never deleted. */
  @Put(':id')
  update(
    @CurrentStaff() staff: StaffPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(CouponInputSchema)) body: z.output<typeof CouponInputSchema>,
  ): Promise<Coupon> {
    return this.coupons.update(staff.storeId, id, body);
  }
}
