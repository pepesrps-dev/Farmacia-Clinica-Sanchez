import { createClient } from '@supabase/supabase-js';

const rawUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
const rawKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();

const supabaseUrl = rawUrl.startsWith('http')
  ? rawUrl
  : 'https://gukeoucemcddrzqyzrhm.supabase.co';

const supabaseAnonKey =
  rawKey || 'sb_publishable_0gXlSr5K3FmZQRDHEj4Bzg_nSvJ7YIi';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);