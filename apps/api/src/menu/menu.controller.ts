import { Controller, Get, Query } from '@nestjs/common';
import { MenuQuerySchema, type MenuQuery, type MenuResponse } from '@kfe/shared';
import { CurrentStaff } from '../auth/decorators.js';
import type { StaffPrincipal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { MenuService } from './menu.service.js';

@Controller('menu')
export class MenuController {
  constructor(private readonly menu: MenuService) {}

  /** GET /v1/menu?includeHidden=true — any signed-in staff member. */
  @Get()
  get(
    @CurrentStaff() staff: StaffPrincipal,
    @Query(new ZodPipe(MenuQuerySchema)) query: MenuQuery,
  ): Promise<MenuResponse> {
    return this.menu.getMenu(staff.storeId, { includeHidden: query.includeHidden });
  }
}
