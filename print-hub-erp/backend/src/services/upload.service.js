import { homedir } from 'node:os';
import { join } from 'node:path';
import { supabase } from '../config/supabase.js';
import { env } from '../config/env.js';
import prisma from '../lib/prisma.js';
import { AppError, NotFoundError, ValidationError } from '../utils/errors.js';
import { digest, filePath, parsePath, privateFiles, privateImagePath } from './private-files.js';

export const developmentRoot=join(homedir(),'.print-hub-erp','private-uploads');
export const localRoot=env.NODE_ENV==='test'?process.env.ERP_TEST_UPLOAD_ROOT:
    env.STORAGE_DRIVER==='local'?developmentRoot:undefined;
export const uploadService=privateFiles(supabase?.storage,env.SUPABASE_BUCKET,localRoot);
export const catalogImagePath=value=>privateImagePath(value,env.SUPABASE_URL,env.SUPABASE_BUCKET);

async function referenced(db,key){
    const path=filePath(key);
    if(!path)return false;
    if(await db.order.findFirst({where:{print:{path:['attachmentUrl'],equals:path}},select:{id:true}}))return true;
    if(key.startsWith('images/')){
        for(const model of [db.weddingCard,db.service]){
            const rows=await model.findMany({where:{imageUrl:{endsWith:key}},select:{imageUrl:true}});
            if(rows.some(r=>catalogImagePath(r.imageUrl)===path))return true;
        }
    }
    return false;
}

export async function uploadOwned(file,kind,ownerId){
    const result=await uploadService.upload(file,kind);
    try{
        const hash=digest(file.buffer);
        const stored=await uploadService.read(result.key,kind);
        if(digest(stored.bytes)!==hash)throw new Error('Upload verification failed');
        await prisma.storedFile.create({data:{key:result.key,digest:hash,ownerId}});
        return result;
    } catch {
        // Only this request's fresh, exclusive object can be removed.
        await uploadService.remove(result.key,kind).catch(()=>{});
        throw new AppError('Upload verification failed.',503,'STORAGE_UNAVAILABLE');
    }
}
export async function readOwned(key,kind,userId){
    const row=await prisma.storedFile.findUnique({where:{key}});
    if(row ? !row.linked && row.ownerId!==userId : !await referenced(prisma,key))throw new NotFoundError('File');
    const file=await uploadService.read(key,kind);
    if(row && digest(file.bytes)!==row.digest)throw new AppError('File integrity check failed.',503,'STORAGE_UNAVAILABLE');
    return file;
}

export async function linkFile(tx,path,userId,previous){
    if(!path || path===previous)return;
    const ref=parsePath(path);
    if(!ref)throw new ValidationError('Invalid upload.');
    const {key,kind}=ref;
    const row=await tx.storedFile.findUnique({where:{key}});
    if(!row || row.ownerId!==userId || row.linked)throw new NotFoundError('Upload');
    const file=await uploadService.read(key,kind);
    if(digest(file.bytes)!==row.digest)throw new ValidationError('Upload is incomplete.');
    await tx.storedFile.update({where:{key,linked:false},data:{linked:true}});
}
export async function discard(key,kind,userId){
    if(parsePath(filePath(key))?.kind!==kind)throw new NotFoundError('File');
    await prisma.$transaction(async tx=>{
        const row=await tx.storedFile.delete({where:{key,ownerId:userId,linked:false}});
        if(await referenced(tx,key))throw new AppError('File in use.',409,'CONFLICT');
        try{
            const file=await uploadService.read(key,kind);
            if(digest(file.bytes)!==row.digest)throw new AppError('File changed.',409,'CONFLICT');
            await uploadService.remove(key,kind);
        }catch(e){if(!(e instanceof NotFoundError))throw e;}
    });
}
