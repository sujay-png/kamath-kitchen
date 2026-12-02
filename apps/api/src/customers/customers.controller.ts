import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  CustomerListQuerySchema,
  SaveAddressSchema,
  UpdateCustomerSchema,
  type CustomerDetail,
  type CustomerList,
  type CustomerListQuery,
  type CustomerLookup,
} from '@kfe/shared';
import type { z } from 'zod';
import { CurrentStaff, Roles } from '../auth/decorators.js';
import type { StaffPrincipal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CustomersService } from './customers.service.js';

@Controller('customers')
@Roles('manager', 'cashier')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  /** GET /v1/customers?search=&sort=recent|orders|spent|name&page= */
  @Get()
  list(
    @CurrentStaff() staff: StaffPrincipal,
    @Query(new ZodPipe(CustomerListQuerySchema)) query: CustomerListQuery,
  ): Promise<CustomerList> {
    return this.customers.list(staff.storeId, query);
  }

  /** GET /v1/customers/lookup?phone= — Quick bill: returning customer + saved addresses. */
  @Get('lookup')
  lookup(
    @CurrentStaff() staff: StaffPrincipal,
    @Query('phone') phone?: string,
  ): Promise<CustomerLookup> {
    return this.customers.lookup(staff.storeId, String(phone ?? '').slice(0, 20));
  }

  /** GET /v1/customers/:id — profile, totals, saved addresses, latest 20 orders. */
  @Get(':id')
  detail(
    @CurrentStaff() staff: StaffPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CustomerDetail> {
    return this.customers.detail(staff.storeId, id);
  }

  @Patch(':id')
  update(
    @CurrentStaff() staff: StaffPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(UpdateCustomerSchema)) body: z.output<typeof UpdateCustomerSchema>,
  ): Promise<CustomerDetail> {
    return this.customers.update(staff.storeId, id, body);
  }

  @Post(':id/addresses')
  addAddress(
    @CurrentStaff() staff: StaffPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(SaveAddressSchema)) body: z.output<typeof SaveAddressSchema>,
  ): Promise<CustomerDetail> {
    return this.customers.addAddress(staff.storeId, id, body);
  }

  @Put(':id/addresses/:addressId')
  updateAddress(
    @CurrentStaff() staff: StaffPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('addressId', ParseUUIDPipe) addressId: string,
    @Body(new ZodPipe(SaveAddressSchema)) body: z.output<typeof SaveAddressSchema>,
  ): Promise<CustomerDetail> {
    return this.customers.updateAddress(staff.storeId, id, addressId, body);
  }

  @Delete(':id/addresses/:addressId')
  removeAddress(
    @CurrentStaff() staff: StaffPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('addressId', ParseUUIDPipe) addressId: string,
  ): Promise<CustomerDetail> {
    return this.customers.removeAddress(staff.storeId, id, addressId);
  }
}
