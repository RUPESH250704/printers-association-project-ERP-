export function readStorageConfig(source) {
    const production=source.NODE_ENV==='production';
    const url=source.SUPABASE_URL;
    const key=source.SUPABASE_SERVICE_ROLE_KEY;
    const bucket=source.SUPABASE_BUCKET;
    const placeholder=!url || /^https:\/\/your-project-ref\.supabase\.co\/?$/.test(url);
    const driver=source.NODE_ENV==='test'?'local':source.STORAGE_DRIVER || (placeholder?'local':'supabase');
    if(!['local','supabase'].includes(driver) || production && driver!=='supabase')
        throw new Error('Production requires private Supabase storage.');
    if(driver==='supabase'){
        let valid=false;
        try {
            const u=new URL(url);
            const legacy=key?.split('.');
            const service=legacy?.length===3 && JSON.parse(Buffer.from(legacy[1],'base64url')).role==='service_role';
            valid=!placeholder && u.protocol==='https:' && u.origin===url.replace(/\/$/,'') &&
                /^[a-zA-Z0-9_-]{1,100}$/.test(bucket||'') && !/example|placeholder|your[-_]/i.test(key)
                && (service || /^sb_secret_[A-Za-z0-9_-]{24,}$/.test(key));
        } catch { /* Never echo rejected credentials. */ }
        if(!valid)throw new Error('Configure SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SUPABASE_BUCKET.');
    }
    if(production){
        try{
            const db=new URL(source.DATABASE_URL);
            if(!['postgres:','postgresql:'].includes(db.protocol)||!db.hostname||!db.password||db.pathname.length<2 ||
                /placeholder|your[-_]|^password$/i.test(db.password))throw Error();
        }catch{throw new Error('Configure DATABASE_URL.');}
    }
    return {STORAGE_DRIVER:driver,SUPABASE_URL:url,SUPABASE_SERVICE_ROLE_KEY:key,SUPABASE_BUCKET:bucket||'images'};
}
