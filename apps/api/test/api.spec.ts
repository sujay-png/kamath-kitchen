import 'reflect-metadata';
import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type CryptoKey } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { Roles } from '../src/auth/decorators.js';
import { JWKS } from '../src/auth/token-verifier.js';
import type { Env } from '../src/config/env.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuthAdmin } from '../src/staff/auth-admin.js';

const SUPABASE_URL = 'https://test.supabase.co';
const STORE = '11111111-1111-4111-8111-111111111111';
const STAFF_USER = '22222222-2222-4222-8222-222222222222';
const CASHIER_USER = '33333333-3333-4333-8333-333333333333';
const STRANGER = '44444444-4444-4444-8444-444444444444';

const env: Env = {
  NODE_ENV: 'test',
  PORT: 0,
  CORS_ORIGINS: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://unused:unused@localhost:5432/unused',
  SUPABASE_URL,
  ADMIN_URL: 'http://localhost:3000',
};

const staffRows: Record<
  string,
  { id: string; storeId: string; role: string; name: string; email: string | null }
> = {
  [STAFF_USER]: {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    storeId: STORE,
    role: 'manager',
    name: 'Sudhir K',
    email: 's@example.com',
  },
  [CASHIER_USER]: {
    id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    storeId: STORE,
    role: 'cashier',
    name: 'Counter',
    email: null,
  },
};

const variant = {
  id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  name: '1 kg',
  pricePaise: 20000,
  mrpPaise: null,
  stockQty: 3,
  lowStockThreshold: 5,
  isAvailable: true,
  isDefault: false,
};
const product = {
  id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  name: 'Cheppi Kheeri',
  slug: 'cheppi-kheeri',
  description: null,
  images: [],
  isVeg: true,
  isBestseller: true,
  status: 'active',
  taxRateBps: 500,
  hsnCode: null,
  categories: [{ categoryId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' }],
  variants: [variant],
};

type StaffRow = {
  id: string;
  storeId: string;
  userId: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  role: string;
  active: boolean;
  createdAt: Date;
};
const OWNER_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const staffTable: StaffRow[] = [
  {
    id: OWNER_ID,
    storeId: STORE,
    userId: '55555555-5555-4555-8555-555555555555',
    name: 'Owner',
    email: 'owner@example.com',
    phone: null,
    role: 'owner',
    active: true,
    createdAt: new Date(),
  },
  {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    storeId: STORE,
    userId: STAFF_USER,
    name: 'Sudhir K',
    email: 's@example.com',
    phone: null,
    role: 'manager',
    active: true,
    createdAt: new Date(),
  },
];
const matches = (r: StaffRow, where: Record<string, unknown>) =>
  Object.entries(where).every(([k, v]) => (r as Record<string, unknown>)[k] === v);
const fakeAuthAdmin = { invite: vi.fn(async () => crypto.randomUUID()) };

const fakePrisma = {
  ping: vi.fn(async () => true),
  onModuleDestroy: vi.fn(async () => {}),
  db: {
    staffMember: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        if (typeof where['userId'] === 'string')
          return staffRows[where['userId'] as string] ?? null;
        return staffTable.find((r) => matches(r, where)) ?? null;
      }),
      findMany: vi.fn(async () => staffTable),
      count: vi.fn(
        async ({ where }: { where: Record<string, unknown> }) =>
          staffTable.filter((r) => matches(r, where)).length,
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: crypto.randomUUID(),
          active: true,
          createdAt: new Date(),
          phone: null,
          ...data,
        } as StaffRow;
        staffTable.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<StaffRow> }) => {
        const row = staffTable.find((r) => r.id === where.id)!;
        Object.assign(row, data);
        return row;
      }),
    },
    store: {
      findUnique: vi.fn(async () => ({
        id: STORE,
        name: 'Kamath Food Express',
        slug: 'kamath-food-express',
      })),
    },
    category: {
      findMany: vi.fn(async () => [
        {
          id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          name: 'Sweets & Payasa',
          slug: 'sweets-payasa',
          isVisible: true,
          availableFromMin: null,
          availableToMin: null,
          products: [{ product }],
        },
      ]),
    },
    product: { findMany: vi.fn(async () => []) },
  },
};

@Controller('test-only')
class RoleProbeController {
  @Roles('manager')
  @Get('manager')
  managerOnly() {
    return { ok: true };
  }
}

let app: INestApplication;
let privateKey: CryptoKey;
let otherKey: CryptoKey;

async function token(sub: string, key = privateKey, issuer = `${SUPABASE_URL}/auth/v1`) {
  return new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'ES256', kid: 'test' })
    .setSubject(sub)
    .setIssuer(issuer)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(key);
}

beforeAll(async () => {
  const pair = await generateKeyPair('ES256');
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair('ES256')).privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'test', alg: 'ES256' };

  const mod = await Test.createTestingModule({
    imports: [AppModule.forRoot(env)],
    controllers: [RoleProbeController],
  })
    .overrideProvider(PrismaService)
    .useValue(fakePrisma)
    .overrideProvider(AuthAdmin)
    .useValue(fakeAuthAdmin)
    .overrideProvider(JWKS)
    .useValue(createLocalJWKSet({ keys: [jwk] }))
    .compile();

  app = mod.createNestApplication();
  app.setGlobalPrefix('v1', { exclude: ['health'] });
  await app.init();
});

afterAll(async () => {
  await app?.close();
});

describe('health', () => {
  it('is public and reports the database', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', service: 'kfe-api', db: 'up' });
  });

  it('returns 503 when the database is down', async () => {
    fakePrisma.ping.mockResolvedValueOnce(false);
    const res = await request(app.getHttpServer()).get('/health').expect(503);
    expect(res.body.code).toBe('db_down');
  });
});

describe('auth guard', () => {
  it('rejects requests without a token', async () => {
    const res = await request(app.getHttpServer()).get('/v1/me').expect(401);
    expect(res.body).toEqual({ code: 'unauthorized', message: 'Please sign in.' });
  });

  it('rejects tokens signed by another key', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${await token(STAFF_USER, otherKey)}`)
      .expect(401);
    expect(res.body.code).toBe('invalid_token');
  });

  it('rejects tokens from another issuer', async () => {
    const t = await token(STAFF_USER, privateKey, 'https://evil.example/auth/v1');
    const res = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${t}`)
      .expect(401);
    expect(res.body.code).toBe('invalid_token');
  });

  it('forbids valid users who are not staff', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${await token(STRANGER)}`)
      .expect(403);
    expect(res.body.code).toBe('not_staff');
  });

  it('returns the signed-in staff member', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${await token(STAFF_USER)}`)
      .expect(200);
    expect(res.body).toMatchObject({
      name: 'Sudhir K',
      role: 'manager',
      store: { slug: 'kamath-food-express' },
    });
  });

  it('enforces @Roles', async () => {
    await request(app.getHttpServer())
      .get('/v1/test-only/manager')
      .set('Authorization', `Bearer ${await token(STAFF_USER)}`)
      .expect(200);
    const res = await request(app.getHttpServer())
      .get('/v1/test-only/manager')
      .set('Authorization', `Bearer ${await token(CASHIER_USER)}`)
      .expect(403);
    expect(res.body.code).toBe('forbidden_role');
  });
});

describe('menu', () => {
  it('returns categories with products and sizes', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/menu')
      .set('Authorization', `Bearer ${await token(STAFF_USER)}`)
      .expect(200);
    expect(res.body.categories[0].products[0]).toMatchObject({
      name: 'Cheppi Kheeri',
      variants: [{ name: '1 kg', pricePaise: 20000 }],
    });
    expect(res.body.categories[0].products[0].categoryIds).toEqual([
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    ]);
    expect(res.body.categories[0].products[0]).not.toHaveProperty('categories');
  });

  it('validates query params with the shared schema', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/menu?includeHidden=maybe')
      .set('Authorization', `Bearer ${await token(STAFF_USER)}`)
      .expect(400);
    expect(res.body.code).toBe('validation_failed');
    expect(res.body.details[0].path).toBe('includeHidden');
  });
});

describe('staff', () => {
  const auth = async (user: string) => ({ Authorization: `Bearer ${await token(user)}` });

  it('is closed to cashiers', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/staff')
      .set(await auth(CASHIER_USER))
      .expect(403);
    expect(res.body.code).toBe('forbidden_role');
  });

  it('lists staff for managers', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/staff')
      .set(await auth(STAFF_USER))
      .expect(200);
    expect(res.body.staff.map((s: { role: string }) => s.role)).toContain('owner');
    expect(res.body.staff[0]).toHaveProperty('hasLogin', true);
  });

  it('stops managers from creating owners', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/staff')
      .set(await auth(STAFF_USER))
      .send({ name: 'New Owner', email: 'new@example.com', role: 'owner' })
      .expect(403);
    expect(res.body.code).toBe('owner_only');
  });

  it('invites a cashier and refuses duplicates', async () => {
    const body = { name: 'Counter Two', email: 'Counter2@Example.com ', role: 'cashier' };
    const res = await request(app.getHttpServer())
      .post('/v1/staff')
      .set(await auth(STAFF_USER))
      .send(body)
      .expect(201);
    expect(res.body).toMatchObject({
      email: 'counter2@example.com',
      role: 'cashier',
      hasLogin: true,
    });
    expect(fakeAuthAdmin.invite).toHaveBeenCalledWith('counter2@example.com', 'Counter Two');
    const dup = await request(app.getHttpServer())
      .post('/v1/staff')
      .set(await auth(STAFF_USER))
      .send(body)
      .expect(409);
    expect(dup.body.code).toBe('staff_exists');
  });

  it('validates invite input', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/staff')
      .set(await auth(STAFF_USER))
      .send({ name: '', email: 'nope', role: 'chef' })
      .expect(400);
    expect(res.body.details.map((d: { path: string }) => d.path)).toEqual(
      expect.arrayContaining(['name', 'email', 'role']),
    );
  });

  it('stops managers changing an owner and staff changing themselves', async () => {
    const a = await request(app.getHttpServer())
      .patch(`/v1/staff/${OWNER_ID}`)
      .set(await auth(STAFF_USER))
      .send({ active: false })
      .expect(403);
    expect(a.body.code).toBe('owner_only');
    const b = await request(app.getHttpServer())
      .patch('/v1/staff/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
      .set(await auth(STAFF_USER))
      .send({ active: false })
      .expect(400);
    expect(b.body.code).toBe('cannot_change_self');
  });
});

describe('menu editing', () => {
  const auth = async (user: string) => ({ Authorization: `Bearer ${await token(user)}` });

  it('blocks cashiers from editing dishes', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/menu/dishes')
      .set(await auth(CASHIER_USER))
      .send({ name: 'Neer Dosa', variants: [{ name: 'Regular', pricePaise: 5000 }] })
      .expect(403);
    expect(res.body.code).toBe('forbidden_role');
  });

  it('validates dish fields', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/menu/dishes')
      .set(await auth(STAFF_USER))
      .send({ name: '', taxRateBps: 700, variants: [{ name: '1 kg', pricePaise: 10.5 }] })
      .expect(400);
    const paths = res.body.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['name', 'taxRateBps', 'variants.0.pricePaise']));
  });

  it('requires distinct size names', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/menu/dishes')
      .set(await auth(STAFF_USER))
      .send({
        name: 'Payasa',
        variants: [
          { name: '1 kg', pricePaise: 100 },
          { name: '1 KG', pricePaise: 200 },
        ],
      })
      .expect(400);
    expect(res.body.details[0]).toMatchObject({
      path: 'variants',
      message: 'Each size needs a different name',
    });
  });
});

describe('orders', () => {
  const auth = async (user: string) => ({ Authorization: `Bearer ${await token(user)}` });

  it('requires an address and phone for delivery orders', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/orders')
      .set(await auth(STAFF_USER))
      .send({
        channel: 'phone',
        fulfilment: 'delivery',
        items: [{ variantId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', quantity: 1 }],
      })
      .expect(400);
    const paths = res.body.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['address', 'customer.phone']));
  });

  it('rejects unknown actions', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/orders/cccccccc-cccc-4ccc-8ccc-cccccccccccc/actions')
      .set(await auth(STAFF_USER))
      .send({ action: 'teleport' })
      .expect(400);
    expect(res.body.code).toBe('validation_failed');
  });
});

describe('customers', () => {
  const auth = async (user: string) => ({ Authorization: `Bearer ${await token(user)}` });

  it('answers a short phone lookup without touching the database', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/customers/lookup?phone=98450')
      .set(await auth(CASHIER_USER))
      .expect(200);
    expect(res.body).toEqual({ customer: null });
  });

  it('validates list query, ids and edits', async () => {
    const h = await auth(STAFF_USER);
    const srv = app.getHttpServer();
    await request(srv).get('/v1/customers?sort=loudest').set(h).expect(400);
    await request(srv).get('/v1/customers/not-a-uuid').set(h).expect(400);
    const res = await request(srv)
      .patch('/v1/customers/cccccccc-cccc-4ccc-8ccc-cccccccccccc')
      .set(h)
      .send({ gstin: 'nope' })
      .expect(400);
    expect(res.body.details[0].path).toBe('gstin');
  });
});

describe('dashboard', () => {
  const auth = async (user: string) => ({ Authorization: `Bearer ${await token(user)}` });

  it('is for owners and managers only and validates the range', async () => {
    const srv = app.getHttpServer();
    await request(srv)
      .get('/v1/dashboard')
      .set(await auth(CASHIER_USER))
      .expect(403);
    const res = await request(srv)
      .get('/v1/dashboard?range=forever')
      .set(await auth(STAFF_USER))
      .expect(400);
    expect(res.body.code).toBe('validation_failed');
  });
});

describe('reports', () => {
  const auth = async (user: string) => ({ Authorization: `Bearer ${await token(user)}` });

  it('is for owners and managers, knows its report names and checks dates', async () => {
    const srv = app.getHttpServer();
    const q = '?from=2026-12-01&to=2026-12-02';
    await request(srv)
      .get(`/v1/reports/sales${q}`)
      .set(await auth(CASHIER_USER))
      .expect(403);
    const h = await auth(STAFF_USER);
    await request(srv).get(`/v1/reports/salary${q}`).set(h).expect(400);
    const res = await request(srv)
      .get('/v1/reports/sales?from=2026-12-02&to=2026-12-01')
      .set(h)
      .expect(400);
    expect(res.body.details[0].path).toBe('from');
  });
});

describe('refunds', () => {
  const auth = async (user: string) => ({ Authorization: `Bearer ${await token(user)}` });
  const url = '/v1/orders/cccccccc-cccc-4ccc-8ccc-cccccccccccc/refunds';

  it('is for owners and managers and always needs a reason', async () => {
    const srv = app.getHttpServer();
    await request(srv)
      .post(url)
      .set(await auth(CASHIER_USER))
      .send({ mode: 'cash', reason: 'x' })
      .expect(403);
    const res = await request(srv)
      .post(url)
      .set(await auth(STAFF_USER))
      .send({ mode: 'cash', reason: ' ' })
      .expect(400);
    expect(res.body.details[0].path).toBe('reason');
  });
});

describe('coupons', () => {
  const auth = async (user: string) => ({ Authorization: `Bearer ${await token(user)}` });

  it('lets cashiers check codes but not manage coupons', async () => {
    const srv = app.getHttpServer();
    const h = await auth(CASHIER_USER);
    await request(srv).get('/v1/coupons').set(h).expect(403);
    await request(srv)
      .post('/v1/coupons')
      .set(h)
      .send({ code: 'NEW', type: 'flat', value: 100 })
      .expect(403);
    await request(srv).get('/v1/coupons/check?subtotal=100').set(h).expect(400);
  });

  it('validates coupon fields', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/coupons')
      .set(await auth(STAFF_USER))
      .send({ code: 'has space', type: 'percent', value: 20_000 })
      .expect(400);
    const paths = res.body.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['code']));
  });
});
