import { Controller, Get } from '@nestjs/common';
import { ORDER_STATUSES } from '@kfe/shared';

@Controller('health')
export class HealthController {
  @Get()
  check() {
    return { status: 'ok', service: 'kfe-api', orderStatuses: ORDER_STATUSES.length };
  }
}
