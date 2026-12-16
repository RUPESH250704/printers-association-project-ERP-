import { supabase } from '../config/supabase.js';
import { env } from '../config/env.js';
import { privateFiles, privateImagePath } from './private-files.js';

export const uploadService = privateFiles(supabase.storage, env.SUPABASE_BUCKET);
export const catalogImagePath = value => privateImagePath(value, env.SUPABASE_URL, env.SUPABASE_BUCKET);
