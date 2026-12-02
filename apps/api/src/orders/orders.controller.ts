import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  CreateOrderSchema,
  OrderActionInputSchema,
  OrderListQuerySchema,
  PrintedSchema,
  RecordPaymentSchema,
  RecordRefundSchema,
  type OrderDetail,
  type OrderList,
  type OrderListQuery,
} from '@kfe/shared';
import type { z } from 'zod';
import { CurrentStaff, Roles } from '../auth/decorators.js';
import type { StaffPrincipal } from '../auth/auth.types.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { OrdersService } from './orders.service.js';

@Controller('orders')
@Roles('manager', 'cashier', 'kitchen')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  /** GET /v1/orders?view=board|list&date=YYYY-MM-DD&status=&q= */
  @Get()
  list(
    @CurrentStaff() staff: StaffPrincipal,
    @Query(new ZodPipe(OrderListQuerySchema)) query: OrderListQuery,
  ): Promise<OrderList> {
    return this.orders.list(staff.storeId, query);
  }

  @Get(':id')
  detail(
    @CurrentStaff() staff: StaffPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<OrderDetail> {
    return this.orders.detail(staff.storeId, id);
  }

  /** POST /v1/orders — counter and phone orders (quick bill). */
  @Roles('manager', 'cashier')
  @Post()
  create(
    @CurrentStaff() staff: StaffPrincipal,
    @Body(new ZodPipe(CreateOrderSchema)) body: z.output<typeof CreateOrderSchema>,
  ): Promise<OrderDetail> {
    return this.orders.create(staff, body);
  }

  /** POST /v1/orders/:id/actions { action, reason?, rider?, collected? } */
  @Post(':id/actions')
  act(
    @CurrentStaff() staff: StaffPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(OrderActionInputSchema)) body: z.output<typeof OrderActionInputSchema>,
  ): Promise<OrderDetail> {
    return this.orders.act(staff, id, body);
  }

  /** POST /v1/orders/:id/printed { kind } — audit trail for kitchen tickets and bills. */
  @Post(':id/printed')
  @HttpCode(204)
  async printed(
    @CurrentStaff() staff: StaffPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(PrintedSchema)) body: z.output<typeof PrintedSchema>,
  ): Promise<void> {
    await this.orders.markPrinted(staff, id, body.kind);
  }

  /** POST /v1/orders/:id/payments { mode, amountPaise? } */
  @Roles('manager', 'cashier')
  @Post(':id/payments')
  pay(
    @CurrentStaff() staff: StaffPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(RecordPaymentSchema)) body: z.output<typeof RecordPaymentSchema>,
  ): Promise<OrderDetail> {
    return this.orders.recordPayment(staff, id, body);
  }

  /** POST /v1/orders/:id/refunds { mode, amountPaise?, reason } — owners and managers. */
  @Roles('manager')
  @Post(':id/refunds')
  refund(
    @CurrentStaff() staff: StaffPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(RecordRefundSchema)) body: z.output<typeof RecordRefundSchema>,
  ): Promise<OrderDetail> {
    return this.orders.recordRefund(staff, id, body);
  }
}
