import { env } from './env.js';

export const supabaseConfig = {
    url: env.SUPABASE_URL,
    anonKey: env.SUPABASE_ANON_KEY,
};
