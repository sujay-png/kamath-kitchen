import { Controller, Get, Query } from '@nestjs/common';
import { DashboardQuerySchema, type Dashboard } from '@kfe/shared';
import type { z } from 'zod';
import { CurrentStaff, Roles } from '../auth/decorators.js';
import type { StaffPrincipal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DashboardService } from './dashboard.service.js';

@Controller('dashboard')
@Roles('manager')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  /** GET /v1/dashboard?range=today|7d|30d — sales, orders, chart, top dishes, what needs attention. */
  @Get()
  get(
    @CurrentStaff() staff: StaffPrincipal,
    @Query(new ZodPipe(DashboardQuerySchema)) q: z.output<typeof DashboardQuerySchema>,
  ): Promise<Dashboard> {
    return this.dashboard.get(staff.storeId, q.range);
  }
}
