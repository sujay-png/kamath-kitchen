import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { createDb, type PrismaClient } from '@kfe/db';
import { ENV, type Env } from '../config/env.js';

/** Single Prisma client for the process. Inject `PrismaService` and use `.db`. */
@Injectable()
export class PrismaService implements OnModuleDestroy {
  readonly db: PrismaClient;

  constructor(@Inject(ENV) env: Env) {
    this.db = createDb(env.DATABASE_URL);
  }

  async ping(): Promise<boolean> {
    try {
      await this.db.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.db.$disconnect();
  }
}
