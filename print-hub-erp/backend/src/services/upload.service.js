import { supabase } from '../config/supabase.js';
import { env } from '../config/env.js';
import { privateFiles, privateImagePath } from './private-files.js';

import { homedir } from 'node:os';
import { join } from 'node:path';

// Never write private originals under Vite's project root or a static directory.
// A configured bucket failure must remain an error, including in development.
const placeholder = new URL(env.SUPABASE_URL).hostname === 'your-project-ref.supabase.co';
const localRoot = env.NODE_ENV === 'development' && placeholder
    ? join(homedir(), '.print-hub-erp', 'private-uploads')
    : env.NODE_ENV === 'test' ? process.env.ERP_TEST_UPLOAD_ROOT : undefined;
export const uploadService = privateFiles(supabase.storage, env.SUPABASE_BUCKET,localRoot);
export const catalogImagePath = value => privateImagePath(value, env.SUPABASE_URL, env.SUPABASE_BUCKET);
