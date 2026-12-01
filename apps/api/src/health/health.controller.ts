import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Public } from '../auth/decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** GET /health — public; 503 when the database is unreachable (for uptime monitors). */
  @Public()
  @Get()
  async check() {
    const db = await this.prisma.ping();
    const body = { status: db ? 'ok' : 'degraded', service: 'kfe-api', db: db ? 'up' : 'down' };
    if (!db)
      throw new ServiceUnavailableException({
        code: 'db_down',
        message: 'Database unreachable.',
        details: body,
      });
    return body;
  }
}
