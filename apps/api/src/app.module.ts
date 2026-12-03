import { Global, Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './auth/auth.guard.js';
import { StaffCache } from './auth/staff-cache.js';
import { JWKS, TokenVerifier, supabaseJwks } from './auth/token-verifier.js';
import { CouponsController } from './coupons/coupons.controller.js';
import { CouponsService } from './coupons/coupons.service.js';
import { CustomersController } from './customers/customers.controller.js';
import { CustomersService } from './customers/customers.service.js';
import { DashboardController } from './dashboard/dashboard.controller.js';
import { DashboardService } from './dashboard/dashboard.service.js';
import { ReportsController } from './reports/reports.controller.js';
import { ReportsService } from './reports/reports.service.js';
import { ErrorFilter } from './common/error.filter.js';
import { ENV, loadEnv, type Env } from './config/env.js';
import { HealthController } from './health/health.controller.js';
import { MenuController } from './menu/menu.controller.js';
import { MenuPhotos } from './menu/menu-photos.js';
import { MenuService } from './menu/menu.service.js';
import { OrdersController } from './orders/orders.controller.js';
import { OrdersService } from './orders/orders.service.js';
import { PrismaService } from './prisma/prisma.service.js';
import { AuthAdmin } from './staff/auth-admin.js';
import { StaffController } from './staff/staff.controller.js';
import { StaffService } from './staff/staff.service.js';
import { StoreController } from './store/store.controller.js';

/**
 * Root module. `AppModule.forRoot()` reads process.env; tests pass their own env and may
 * override providers (PrismaService, JWKS) with Test.createTestingModule().overrideProvider().
 */
@Global()
@Module({})
export class AppModule {
  static forRoot(env: Env = loadEnv()): DynamicModule {
    return {
      module: AppModule,
      controllers: [
        HealthController,
        StoreController,
        MenuController,
        StaffController,
        OrdersController,
        CustomersController,
        DashboardController,
        ReportsController,
        CouponsController,
      ],
      providers: [
        { provide: ENV, useValue: env },
        { provide: JWKS, useFactory: supabaseJwks, inject: [ENV] },
        PrismaService,
        CustomersService,
        DashboardService,
        ReportsService,
        CouponsService,
        TokenVerifier,
        MenuService,
        MenuPhotos,
        OrdersService,
        StaffCache,
        AuthAdmin,
        StaffService,
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_FILTER, useClass: ErrorFilter },
      ],
      exports: [ENV, PrismaService],
    };
  }
}
