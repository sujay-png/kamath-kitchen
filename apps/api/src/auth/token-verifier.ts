import { Inject, Injectable } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { ENV, type Env } from '../config/env.js';

export const JWKS = Symbol('JWKS');

/** Builds the key resolver for Supabase Auth's published signing keys (cached by jose). */
export function supabaseJwks(env: Env): JWTVerifyGetKey {
  return createRemoteJWKSet(new URL('/auth/v1/.well-known/jwks.json', env.SUPABASE_URL));
}

/** Verifies Supabase access tokens and returns the auth user id (`sub`). */
@Injectable()
export class TokenVerifier {
  private readonly issuer: string;

  constructor(
    @Inject(JWKS) private readonly jwks: JWTVerifyGetKey,
    @Inject(ENV) env: Env,
  ) {
    this.issuer = new URL('/auth/v1', env.SUPABASE_URL).toString();
  }

  async verify(token: string): Promise<{ userId: string }> {
    const { payload } = await jwtVerify(token, this.jwks, {
      issuer: this.issuer,
      audience: 'authenticated',
    });
    if (!payload.sub) throw new Error('Token has no subject');
    return { userId: payload.sub };
  }
}
