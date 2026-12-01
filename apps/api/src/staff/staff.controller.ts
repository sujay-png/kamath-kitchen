import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  InviteStaffSchema,
  UpdateStaffSchema,
  type StaffList,
  type StaffMember,
  type UpdateStaff,
} from '@kfe/shared';
import type { z } from 'zod';
import { CurrentStaff, Roles } from '../auth/decorators.js';
import type { StaffPrincipal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { StaffService } from './staff.service.js';

@Controller('staff')
@Roles('manager')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  /** GET /v1/staff — owners and managers. */
  @Get()
  async list(@CurrentStaff() me: StaffPrincipal): Promise<StaffList> {
    return { staff: await this.staff.list(me.storeId) };
  }

  /** POST /v1/staff — invite by email; they get a link to set a password. */
  @Post()
  invite(
    @CurrentStaff() me: StaffPrincipal,
    @Body(new ZodPipe(InviteStaffSchema)) body: z.output<typeof InviteStaffSchema>,
  ): Promise<StaffMember> {
    return this.staff.invite(me, body);
  }

  /** PATCH /v1/staff/:id — rename, change role, switch access on/off. */
  @Patch(':id')
  update(
    @CurrentStaff() me: StaffPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(UpdateStaffSchema)) body: UpdateStaff,
  ): Promise<StaffMember> {
    return this.staff.update(me, id, body);
  }
}
