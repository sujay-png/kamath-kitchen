import { describe, expect, it, vi } from 'vitest';
import { ApiRequestError, createApiClient } from './index.js';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('api client', () => {
  it('sends the bearer token and parses the response', async () => {
    const fetchMock = vi.fn(async () =>
      json(200, {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        name: 'Sudhir K',
        email: null,
        role: 'manager',
        store: { id: '11111111-1111-4111-8111-111111111111', name: 'KFE', slug: 'kfe' },
      }),
    );
    const api = createApiClient({
      baseUrl: 'http://api/',
      getToken: () => 'tok',
      fetch: fetchMock,
    });
    const me = await api.me();
    expect(me.role).toBe('manager');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://api/v1/me');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer tok');
  });

  it('turns API errors into ApiRequestError', async () => {
    const api = createApiClient({
      baseUrl: 'http://api',
      getToken: () => null,
      fetch: async () => json(401, { code: 'unauthorized', message: 'Please sign in.' }),
    });
    await expect(api.menu()).rejects.toMatchObject({
      status: 401,
      code: 'unauthorized',
      message: 'Please sign in.',
    });
  });

  it('reports network failures plainly', async () => {
    const api = createApiClient({
      baseUrl: 'http://api',
      getToken: () => null,
      fetch: async () => {
        throw new TypeError('fetch failed');
      },
    });
    const err = await api.store().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect((err as ApiRequestError).code).toBe('network');
  });
});
