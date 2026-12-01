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
  sortOrder: 1,
  variants: [variant],
};

const fakePrisma = {
  ping: vi.fn(async () => true),
  onModuleDestroy: vi.fn(async () => {}),
  db: {
    staffMember: {
      findFirst: vi.fn(
        async ({ where }: { where: { userId: string } }) => staffRows[where.userId] ?? null,
      ),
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
    expect(res.body.categories[0].products[0]).not.toHaveProperty('sortOrder');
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
