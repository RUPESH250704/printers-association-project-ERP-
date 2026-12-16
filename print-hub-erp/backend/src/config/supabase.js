import { createClient } from '@supabase/supabase-js';
import { env } from './env.js';

export const supabase = env.STORAGE_DRIVER==='supabase'
    ? createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
        global:{fetch:(url,options={})=>{
            const timeout=AbortSignal.timeout(8000);
            return fetch(url,{...options,signal:options.signal?AbortSignal.any([options.signal,timeout]):timeout});
        }},
        auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
    : null;
