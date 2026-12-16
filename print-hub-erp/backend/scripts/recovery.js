import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { createCipheriv,createDecipheriv,randomBytes,randomUUID } from 'node:crypto';
import { createReadStream,createWriteStream,existsSync } from 'node:fs';
import { mkdir,readFile,writeFile,readdir,stat,realpath } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { pipeline } from 'node:stream/promises';
import { Writable } from 'node:stream';
import { dirname,join,resolve,relative,isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { digest,parsePath,filePath,privateFiles } from '../src/services/private-files.js';
import { uploadService,catalogImagePath,localRoot,discard } from '../src/services/upload.service.js';

const project=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const catalog=join(project,'print-hub-erp/backend/private/catalog');
const safeName=/^erp-[a-f0-9]{32}$/;
function requireValid(ok){if(!ok)throw new Error('Recovery check failed');}
const id=()=>randomUUID().replaceAll('-','');
const catalogKey=k=>/^catalog\/carousal image [1-7]\.jpeg$/.test(k);
const filename=key=>digest(Buffer.from(key))+'.erpenc';
const client=url=>new PrismaClient({datasources:{db:{url:url.href}}});
const tables=['user','customer','order','orderItem','payment','invoice','activity','service','stockHistory','inkPurchase','weddingCard','settings','shop','storedFile'];

export async function outside(path){
    requireValid(path && isAbsolute(path));
    const target=resolve(path);
    function check(p){
        const part=relative(project,p);
        requireValid(part.startsWith('..'+(process.platform==='win32'?'\\':'/')) || isAbsolute(part));
    }
    check(target);
    await mkdir(target,{recursive:true,mode:0o700});
    check(await realpath(target));
    return target;
}
function secret(){
    const key=process.env.BACKUP_KEY;
    requireValid(/^[0-9a-f]{64}$/i.test(key||'') && new Set(key).size>=10);
    return Buffer.from(key,'hex');
}
function cipherFor(aad,iv,decrypt=false){
    const c=(decrypt?createDecipheriv:createCipheriv)('aes-256-gcm',secret(),iv);
    c.setAAD(Buffer.from(aad));
    return c;
}
async function seal(folder,name,bytes){
    const iv=randomBytes(12);
    const c=cipherFor(folder.id+name,iv);
    await writeFile(join(folder.path,name),Buffer.concat([iv,c.update(bytes),c.final(),c.getAuthTag()]),{mode:0o600,flag:'wx'});
}
async function unseal(folder,name){
    const bytes=await readFile(join(folder.path,name));
    const c=cipherFor(folder.id+name,bytes.subarray(0,12),true);
    c.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([c.update(bytes.subarray(12,-16)),c.final()]);
}

function utility(command,url,args){
    requireValid(['postgresql:','postgres:'].includes(url.protocol) && !url.hostname.startsWith('/') &&
        (!url.searchParams.has('schema')||url.searchParams.get('schema')==='public'));
    const {PATH,SystemRoot,TEMP,TMP}=process.env;
    const installed=join(process.env.ProgramFiles||'C:\\Program Files','PostgreSQL','17','bin');
    const PG_BIN=process.env.PG_BIN || (process.platform==='win32' && existsSync(join(installed,'pg_dump.exe'))?installed:null);
    const ssl=url.searchParams.get('sslmode') || (['localhost','127.0.0.1'].includes(url.hostname)?'prefer':'require');
    requireValid(['localhost','127.0.0.1'].includes(url.hostname)||['require','verify-full','verify-ca'].includes(ssl));
    const env={PATH,SystemRoot,TEMP,TMP,PGHOST:url.hostname,PGPORT:url.port||'5432',PGSSLMODE:ssl,
        PGDATABASE:decodeURIComponent(url.pathname.slice(1)),PGUSER:decodeURIComponent(url.username),
        PGPASSWORD:decodeURIComponent(url.password),PGCONNECT_TIMEOUT:'15'};
    const child=spawn(PG_BIN?join(PG_BIN,command+(process.platform==='win32'?'.exe':'')):command,['--no-password',...args],
        {windowsHide:true,stdio:['pipe','pipe','pipe'],env});
    child.stderr.on('data',chunk=>{
        if(process.env.NODE_ENV==='test'){
            const category=chunk.toString().match(/already exists|does not exist|permission denied|connection refused|invalid archive|unsupported version|authentication failed|could not connect|duplicate key/i);
            if(category)console.error('Utility error:',category[0]);
        }
    });
    const done=once(child,'close').then(([code])=>requireValid(code===0));
    return {child,done};
}
async function dump(folder,url,snapshot){
    const iv=randomBytes(12),c=cipherFor(folder.id+'database',iv);
    const path=join(folder.path,'database.erpenc');
    const {child,done}=utility('pg_dump',url,['--format=custom','--no-owner','--no-acl','--schema=public',
        '--exclude-table-data=public."AuthSession"','--snapshot='+snapshot]);
    child.stdin.end();
    await Promise.all([done,pipeline(child.stdout,c,createWriteStream(path,{flag:'wx',mode:0o600}))]);
    return {iv:iv.toString('hex'),tag:c.getAuthTag().toString('hex'),size:(await stat(path)).size};
}
async function databaseStream(folder,meta){
    const path=join(folder.path,'database.erpenc');
    requireValid(meta.size>0 && (await stat(path)).size===meta.size);
    const c=cipherFor(folder.id+'database',Buffer.from(meta.iv,'hex'),true);
    c.setAuthTag(Buffer.from(meta.tag,'hex'));
    return [createReadStream(path),c];
}
async function references(tx){
    const objects=new Map(),unrecoverable=[];
    function add(path,ref){
        const parsed=parsePath(path);
        requireValid(parsed);
        const refs=objects.get(parsed.key)||[];
        refs.push(ref);
        objects.set(parsed.key,refs);
    }
    for(const model of ['weddingCard','service']){
        for(const row of await tx[model].findMany({where:{imageUrl:{not:null}},select:{id:true,imageUrl:true}}))
            add(catalogImagePath(row.imageUrl),model+'/'+row.id);
    }
    // Older recovery sets predate the optional preview column.
    for(const row of await tx.$queryRaw`SELECT id,to_jsonb(c)->>'thumbnailUrl' AS "thumbnailUrl"
        FROM "WeddingCard" c WHERE to_jsonb(c)->>'thumbnailUrl' IS NOT NULL`)
        add(row.thumbnailUrl,'thumbnail/'+row.id);
    for(const row of await tx.order.findMany({select:{id:true,print:true}})){
        if(row.print?.attachmentUrl)add(row.print.attachmentUrl,'order/'+row.id);
        else if(row.print?.attachmentName)unrecoverable.push(row.id);
    }
    const registered=await tx.storedFile.findMany();
    for(const file of registered)add(filePath(file.key),file.linked?'history':'pending');
    return {objects,unrecoverable,registered};
}
async function inventory(tx){
    const counts={};
    for(const table of tables)counts[table]=await tx[table].count();
    return counts;
}
async function listLocal(objects,registered){
    if(!localRoot)return;
    for(const kind of ['image','document']){
        const entries=await readdir(join(localRoot,kind),{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
        for(const entry of entries){
            const key=kind+'s/'+entry.name;
            if(entry.isFile() && filePath(key) && !registered.some(f=>f.key===key) && !objects.has(key))objects.set(key,['unassigned']);
        }
    }
}
export async function backup(db,url,destination){
    secret();
    const root=await outside(destination);
    const name='erp-'+id();
    const folder={id:name,path:join(root,name)};
    await mkdir(folder.path,{mode:0o700});
    const result=await db.$transaction(async tx=>{
        const [{snapshot}]=await tx.$queryRaw`SELECT pg_export_snapshot() AS snapshot`;
        const {objects,unrecoverable,registered}=await references(tx);
        const counts=await inventory(tx);
        const database=await dump(folder,url,snapshot);
        return {objects,registered,meta:{format:1,created:new Date().toISOString(),database,counts,unrecoverable,files:[]}};
    },{isolationLevel:'RepeatableRead',timeout:1800000});
    const {objects,registered,meta}=result;
    await listLocal(objects,registered);
    for(let i=1;i<=7;i++)objects.set('catalog/carousal image '+i+'.jpeg',['carousel']);
    const known=new Map(registered.map(f=>[f.key,f.digest]));
    for(const [key,refs] of objects){
        const bytes=catalogKey(key)?await readFile(join(catalog,key.slice(8))):
            (await uploadService.read(key,parsePath(filePath(key)).kind)).bytes;
        const sha=digest(bytes);
        requireValid(!known.has(key)||known.get(key)===sha);
        await seal(folder,filename(key),bytes);
        meta.files.push({key,refs,sha,size:bytes.length});
    }
    // A partial set has no authenticated manifest and cannot be restored.
    await seal(folder,'manifest.erpenc',Buffer.from(JSON.stringify(meta)));
    await verify(root,name);
    return {name,files:meta.files.length,filenameOnly:meta.unrecoverable.length};
}
async function objectBytes(folder,file){
    requireValid(catalogKey(file.key)||filePath(file.key));
    const bytes=await unseal(folder,filename(file.key));
    requireValid(bytes.length===file.size && digest(bytes)===file.sha);
    return bytes;
}
export async function verify(root,name){
    requireValid(safeName.test(name));
    const folder={path:join(await outside(root),name),id:name};
    const meta=JSON.parse((await unseal(folder,'manifest.erpenc')).toString());
    requireValid(meta.format===1);
    await pipeline(...await databaseStream(folder,meta.database),new Writable({write(chunk,enc,cb){cb();}}));
    for(const file of meta.files)await objectBytes(folder,file);
    return {folder,meta};
}
export async function restore(admin,url,root,name,destination){
    const {folder,meta}=await verify(root,name);
    const dbName='erp_recovery_'+id();
    const path=join(await outside(destination),dbName);
    await mkdir(path,{mode:0o700});
    const files=privateFiles(null,null,path);
    for(const file of meta.files){
        const bytes=await objectBytes(folder,file);
        if(catalogKey(file.key)){
            await mkdir(join(path,'catalog'),{recursive:true,mode:0o700});
            await writeFile(join(path,file.key),bytes,{flag:'wx',mode:0o600});
        }else await files.store(file.key,parsePath(filePath(file.key)).kind,bytes);
        const saved=catalogKey(file.key)?await readFile(join(path,file.key)):
            (await files.read(file.key,parsePath(filePath(file.key)).kind)).bytes;
        requireValid(digest(saved)===file.sha);
    }
    const target=new URL(url);
    target.pathname='/'+dbName;
    await admin.$executeRawUnsafe('CREATE DATABASE "'+dbName+'"');
    const recovered=client(target);
    try{
        const {child,done}=utility('pg_restore',target,['--no-owner','--no-acl','--schema=public','--exit-on-error','--single-transaction','--dbname='+dbName]);
        child.stdout.resume();
        await Promise.all([done,pipeline(...await databaseStream(folder,meta.database),child.stdin)]);
        requireValid(await recovered.authSession.count()===0);
        requireValid(JSON.stringify(await inventory(recovered))===JSON.stringify(meta.counts));
        const {objects}=await references(recovered);
        for(const [key,refs] of objects){
            const entry=meta.files.find(f=>f.key===key);
            requireValid(entry && refs.every(ref=>entry.refs.includes(ref)));
        }
        return {dbName,path,files:meta.files.length};
    }catch(error){
        console.error('New recovery database requires inspection:',dbName);
        if(process.env.NODE_ENV==='test')throw Object.assign(error,{testDatabase:dbName});
        throw new Error('Restore failed');
    }finally{await recovered.$disconnect();}
}

// A verified encrypted set is the handoff. Never overwrite a destination object or change a policy.
export async function migrateFiles(db,root,name,storage){
    const {folder,meta}=await verify(root,name);
    const {objects}=await references(db);
    for(const key of objects.keys())requireValid(meta.files.some(f=>f.key===key));
    let count=0;
    for(const file of meta.files){
        if(catalogKey(file.key)||file.refs.includes('unassigned'))continue;
        const {key}=file;
        const {kind}=parsePath(filePath(key));
        try{
            const remote=await storage.read(key,kind);
            requireValid(digest(remote.bytes)===file.sha);
        }catch(error){
            if(error.code!=='NOT_FOUND')throw error;
            await storage.store(key,kind,await objectBytes(folder,file));
        }
        requireValid(digest((await storage.read(key,kind)).bytes)===file.sha);
        count++;
    }
    return {verified:count};
}
async function main(){
    const [command='help',name,confirmation]=process.argv.slice(2);
    if(command==='help'){
        console.log('Use BACKUP_DIR outside the repo (local or private mounted offsite storage), BACKUP_KEY (random 32 bytes as hex), optional PG_BIN, BACKUP_RETENTION_DAYS and RESTORE_DIR.');
        console.log('create | verify SET | restore SET --new-database | retention | migrate SET --copy-to-private-bucket | orphans [--discard-staged]');
        return;
    }
    const {default:db}=await import('../src/lib/prisma.js');
    const url=new URL(process.env.DATABASE_URL);
    const root=process.env.BACKUP_DIR;
    try{
        if(command==='create')console.log(await backup(db,url,root));
        else if(command==='verify'){
            const {meta}=await verify(root,name);
            console.log('Verified files:',meta.files.length,'Filename-only order IDs:',meta.unrecoverable);
        }else if(command==='restore' && confirmation==='--new-database'){
            console.log(await restore(db,url,root,name,process.env.RESTORE_DIR));
        }else if(command==='retention'){
            const days=Number(process.env.BACKUP_RETENTION_DAYS||30);
            requireValid(Number.isInteger(days)&&days>0);
            for(const entry of await readdir(await outside(root))){
                if(!safeName.test(entry))continue;
                const manifest=JSON.parse((await unseal({id:entry,path:join(root,entry)},'manifest.erpenc')).toString());
                if(Date.parse(manifest.created)<Date.now()-days*86400000)console.log('Review for retention (no automatic deletion):',entry);
            }
        }else if(command==='migrate' && confirmation==='--copy-to-private-bucket' && !localRoot){
            console.log(await migrateFiles(db,root,name,uploadService));
        }else if(command==='orphans'){
            const rows=await db.storedFile.findMany({where:{linked:false,createdAt:{lt:new Date(Date.now()-7*86400000)}}});
            console.log('Unlinked staged uploads older than seven days:',rows.length);
            if(name==='--discard-staged')for(const row of rows)await discard(row.key,parsePath(filePath(row.key)).kind,row.ownerId);
        }else throw Error();
    }finally{await db.$disconnect();}
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    main().catch(()=>{console.error('Operation failed. Check configuration, permissions, PostgreSQL utilities, storage and backup integrity.');process.exitCode=1;});
}
