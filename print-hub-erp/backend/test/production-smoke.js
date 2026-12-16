// Opt-in only. The isolated runner owns the database and temporary TLS directory.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { X509Certificate,createHash } from 'node:crypto';
import { createServer } from 'node:https';
import assert from 'node:assert/strict';
import { parse } from 'dotenv';

export async function productionServer(site,args){
    const db=process.env.ERP_TEST_DB;
    assert.ok(/^printers_erp_auth_test_[a-f0-9]{32}$/.test(db) && new URL(process.env.DATABASE_URL).pathname==='/'+db);
    const config=parse(readFileSync(new URL('../.env',import.meta.url)));
    assert.ok(/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(config.SUPABASE_URL)&&/test/i.test(config.SUPABASE_BUCKET));
    for(const name of ['SUPABASE_URL','SUPABASE_BUCKET','SUPABASE_SERVICE_ROLE_KEY'])process.env[name]=config[name];
    process.env.STORAGE_DRIVER='supabase';
    process.env.NODE_ENV='production';
    const key=join(process.env.ERP_TEST_UPLOAD_ROOT,'key.pem');
    const cert=join(process.env.ERP_TEST_UPLOAD_ROOT,'cert.pem');
    const openssl=process.env.OPENSSL_BIN||'openssl';
    execFileSync(openssl,['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-keyout',key,
        '-out',cert,'-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
    const certificate=readFileSync(cert);
    const spki=new X509Certificate(certificate).publicKey.export({type:'spki',format:'der'});
    args.push('--ignore-certificate-errors-spki-list='+createHash('sha256').update(spki).digest('base64'));
    return createServer({key:readFileSync(key),cert:certificate},site);
}

export async function trackObjects(){
    const {uploadService}=await import('../src/services/upload.service.js');
    const {digest}=await import('../src/services/private-files.js');
    const bucket=await uploadService.checkBucket();
    const created=new Map();
    const upload=uploadService.upload;
    uploadService.upload=async(file,kind)=>{
        const result=await upload(file,kind);
        created.set(result.key,{kind,hash:digest(file.buffer)});
        return result;
    };
    return {async verifyAndClean(){
        const checks=await Promise.allSettled([...created].map(async ([key,{kind,hash}])=>{
            assert.equal(digest((await uploadService.read(key,kind)).bytes),hash);
            try{
                const res=await fetch(bucket.getPublicUrl(key).data.publicUrl,{redirect:'error'});
                await res.body?.cancel();
                assert.ok([400,401,403,404].includes(res.status));
            }finally{
                await uploadService.remove(key,kind);
                const {data,error}=await bucket.list('images',{search:key.split('/')[1]});
                assert.ok(!error && data.length===0);
                console.log('CHECK private test object removed');
            }
        }));
        for(const check of checks)if(check.status==='rejected')throw check.reason;
    }};
}
