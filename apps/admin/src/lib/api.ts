'use client';

import { createApiClient } from '@kfe/api-client';
import { supabase } from './supabase';

/** API client for the console; attaches the current Supabase access token. */
export const api = createApiClient({
  baseUrl: process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:4000',
  getToken: async () => (await supabase().auth.getSession()).data.session?.access_token ?? null,
});
