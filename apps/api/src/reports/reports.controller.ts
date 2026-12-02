import { Controller, Get, Param, Query } from '@nestjs/common';
import { REPORT_KINDS, ReportQuerySchema, type Report, type ReportKind } from '@kfe/shared';
import { z } from 'zod';
import { CurrentStaff, Roles } from '../auth/decorators.js';
import type { StaffPrincipal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { ReportsService } from './reports.service.js';

@Controller('reports')
@Roles('manager')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  /** GET /v1/reports/:kind?from=YYYY-MM-DD&to=YYYY-MM-DD — rows for the screen and CSV. */
  @Get(':kind')
  get(
    @CurrentStaff() staff: StaffPrincipal,
    @Param('kind', new ZodPipe(z.enum(REPORT_KINDS))) kind: ReportKind,
    @Query(new ZodPipe(ReportQuerySchema)) q: z.output<typeof ReportQuerySchema>,
  ): Promise<Report> {
    return this.reports.build(staff.storeId, kind, q);
  }
}
