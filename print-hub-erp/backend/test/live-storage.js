import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';
import { readStorageConfig } from '../src/config/storage-config.js';
import { privateFiles, digest } from '../src/services/private-files.js';
import { uploadService } from '../src/services/upload.service.js';

export async function connectTestBucket(){
    assert.ok(process.env.ERP_LIVE_STORAGE_DB && process.env.NODE_ENV==='test');
    const config=parse(readFileSync(new URL('../.env',import.meta.url)));
    const {SUPABASE_URL:url,SUPABASE_SERVICE_ROLE_KEY:key,SUPABASE_BUCKET:bucket}=
        readStorageConfig({...config,NODE_ENV:'development',STORAGE_DRIVER:'supabase'});
    assert.ok(/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url) && /test/i.test(bucket));
    const {storage}=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
    const remote=privateFiles(storage,bucket);
    await remote.checkBucket();
    const created=new Map();
    Object.assign(uploadService,remote,{
        async upload(file,kind){
            const result=await remote.upload(file,kind);
            created.set(result.key,{kind,hash:digest(file.buffer)});
            return result;
        },
        async remove(path,kind){
            assert.ok(created.has(path));
            await remote.remove(path,kind);
            created.delete(path);
        }
    });
    return {
        async verifyAndClean(){
            const jobs=Array.from(created,async ([path,{kind,hash}])=>{
                const current=await remote.read(path,kind);
                assert.equal(digest(current.bytes),hash);
                try{
                    for(const prefix of ['public/','authenticated/','']){
                        const response=await fetch(new URL('/storage/v1/object/'+prefix+bucket+'/'+path,url),{redirect:'error'});
                        await response.body?.cancel();
                        assert.ok([400,401,403,404].includes(response.status),'Unexpected anonymous response '+response.status);
                    }
                    console.log('Verified live bytes and anonymous denial',kind);
                }finally{
                    await remote.remove(path,kind);
                    const {data,error}=await storage.from(bucket).list(kind+'s',{search:path.split('/')[1]});
                    assert.ok(!error && data.length===0);
                    console.log('Verified test object removal',kind);
                }
            });
            const results=await Promise.allSettled(jobs);
            for(const result of results)if(result.status==='rejected')throw result.reason;
            assert.ok([...created.values()].some(f=>f.kind==='document'));
            assert.ok([...created.values()].filter(f=>f.kind==='image').length>=2);
        }
    };
}
