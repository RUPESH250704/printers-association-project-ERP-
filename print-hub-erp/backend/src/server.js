import prisma from './lib/prisma.js';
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

let closing=false;
async function shutdown(){
    if(closing)return;
    closing=true;
    const deadline=setTimeout(()=>process.exit(1),30000);
    deadline.unref();
    await new Promise(resolve=>server.close(resolve));
    await prisma.$disconnect();
    clearTimeout(deadline);
}
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>shutdown().catch(()=>{
    console.error(JSON.stringify({event:'shutdown_failed'}));
    process.exitCode=1;
}));
