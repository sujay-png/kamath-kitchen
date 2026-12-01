import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ENV, type Env } from '../config/env.js';

/**
 * Thin wrapper over Supabase Auth's admin API (needs the secret key, server-side only).
 * Kept separate so tests can replace it.
 */
@Injectable()
export class AuthAdmin {
  private readonly client: SupabaseClient | null;
  private readonly redirectTo: string;

  constructor(@Inject(ENV) env: Env) {
    this.client = env.SUPABASE_SECRET_KEY
      ? createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
          auth: { persistSession: false, autoRefreshToken: false },
        })
      : null;
    this.redirectTo = new URL('/set-password', env.ADMIN_URL).toString();
  }

  /** Emails an invite link; returns the new (or existing) auth user id. */
  async invite(email: string, name: string): Promise<string> {
    if (!this.client) {
      throw new ServiceUnavailableException({
        code: 'invites_not_configured',
        message:
          'Staff invites need the Supabase secret key on the server. Add SUPABASE_SECRET_KEY to the API settings.',
      });
    }
    const { data, error } = await this.client.auth.admin.inviteUserByEmail(email, {
      data: { name },
      redirectTo: this.redirectTo,
    });
    if (error || !data.user) {
      throw new ServiceUnavailableException({
        code: 'invite_failed',
        message: `Could not send the invite: ${error?.message ?? 'unknown error'}`,
      });
    }
    return data.user.id;
  }
}
