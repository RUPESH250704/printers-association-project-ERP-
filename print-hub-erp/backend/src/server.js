import app from './app.js';
import { env } from './config/env.js';

import { uploadService } from './services/upload.service.js';

if(env.STORAGE_DRIVER==='supabase'){
    try { await uploadService.checkBucket(); }
    catch { console.error('Private Supabase bucket unavailable.'); process.exit(1); }
}
const server = app.listen(env.PORT, process.env.HOST, () => {
    console.log(`Server is running on port ${server.address().port} in ${env.NODE_ENV} mode`);
});
