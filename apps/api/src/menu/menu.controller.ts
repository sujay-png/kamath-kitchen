import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  CategoryInputSchema,
  CategoryPatchSchema,
  DishInputSchema,
  MenuQuerySchema,
  PhotoUploadRequestSchema,
  ReorderSchema,
  VariantPatchSchema,
  type CategoryInput,
  type CategoryPatch,
  type MenuCategory,
  type MenuProduct,
  type MenuQuery,
  type MenuResponse,
  type MenuVariant,
  type PhotoUpload,
  type PhotoUploadRequest,
  type Reorder,
  type VariantPatch,
} from '@kfe/shared';
import type { z } from 'zod';
import { CurrentStaff, Roles } from '../auth/decorators.js';
import type { StaffPrincipal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { MenuPhotos } from './menu-photos.js';
import { MenuService } from './menu.service.js';

type DishData = z.output<typeof DishInputSchema>;

@Controller()
export class MenuController {
  constructor(
    private readonly menu: MenuService,
    private readonly photos: MenuPhotos,
  ) {}

  /** GET /v1/menu?includeHidden=true — any signed-in staff member. */
  @Get('menu')
  get(
    @CurrentStaff() staff: StaffPrincipal,
    @Query(new ZodPipe(MenuQuerySchema)) query: MenuQuery,
  ): Promise<MenuResponse> {
    return this.menu.getMenu(staff.storeId, { includeHidden: query.includeHidden });
  }

  /** POST /v1/menu/dishes — managers. */
  @Roles('manager')
  @Post('menu/dishes')
  createDish(
    @CurrentStaff() staff: StaffPrincipal,
    @Body(new ZodPipe(DishInputSchema)) body: DishData,
  ): Promise<MenuProduct> {
    return this.menu.createDish(staff.storeId, body);
  }

  /** PUT /v1/menu/dishes/:id — full edit incl. sizes. Managers. */
  @Roles('manager')
  @Put('menu/dishes/:id')
  updateDish(
    @CurrentStaff() staff: StaffPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(DishInputSchema)) body: DishData,
  ): Promise<MenuProduct> {
    return this.menu.updateDish(staff.storeId, id, body);
  }

  /** POST /v1/menu/photos — one-time upload link for a dish photo. Managers. */
  @Roles('manager')
  @Post('menu/photos')
  photoUpload(
    @CurrentStaff() staff: StaffPrincipal,
    @Body(new ZodPipe(PhotoUploadRequestSchema)) body: PhotoUploadRequest,
  ): Promise<PhotoUpload> {
    return this.photos.uploadUrl(staff.storeId, body);
  }

  /** PATCH /v1/menu/sizes/:id — sold-out switch, stock, price. Managers and cashiers. */
  @Roles('manager', 'cashier')
  @Patch('menu/sizes/:id')
  patchVariant(
    @CurrentStaff() staff: StaffPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(VariantPatchSchema)) body: VariantPatch,
  ): Promise<MenuVariant> {
    return this.menu.patchVariant(staff.storeId, id, body);
  }

  @Roles('manager')
  @Post('menu/categories')
  createCategory(
    @CurrentStaff() staff: StaffPrincipal,
    @Body(new ZodPipe(CategoryInputSchema)) body: CategoryInput,
  ): Promise<MenuCategory> {
    return this.menu.createCategory(staff.storeId, body);
  }

  @Roles('manager')
  @Patch('menu/categories/:id')
  updateCategory(
    @CurrentStaff() staff: StaffPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(CategoryPatchSchema)) body: CategoryPatch,
  ): Promise<Omit<MenuCategory, 'products'>> {
    return this.menu.updateCategory(staff.storeId, id, body);
  }

  /** POST /v1/menu/categories/reorder { ids } — the full order, top to bottom. */
  @Roles('manager')
  @Post('menu/categories/reorder')
  @HttpCode(204)
  async reorder(
    @CurrentStaff() staff: StaffPrincipal,
    @Body(new ZodPipe(ReorderSchema)) body: Reorder,
  ): Promise<void> {
    await this.menu.reorderCategories(staff.storeId, body.ids);
  }
}
