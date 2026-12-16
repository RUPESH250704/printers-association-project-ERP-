import { mkdir,readFile,writeFile,unlink,lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash,randomUUID } from 'node:crypto';
import { AppError, NotFoundError, ValidationError } from '../utils/errors.js';

const imageKey = /^images\/\d+-[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}\.(?:jpe?g|png|gif|webp)$/i;
const documentKey = /^documents\/\d+-[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}\.pdf$/i;
const types = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf' };
export function filePath(key) {
    if (imageKey.test(key)) return '/api/upload/image/' + key;
    if (documentKey.test(key)) return '/api/upload/document/' + key;
    return null;
}
export function privateImagePath(value, storageUrl, bucket) {
    if (!value) return null;
    const prefix = '/api/upload/image/';
    if (value.startsWith(prefix)) return imageKey.test(value.slice(prefix.length)) ? value : null;
    try {
        const url = new URL(value);
        const legacy = '/storage/v1/object/public/' + bucket + '/';
        if (url.origin === new URL(storageUrl).origin && url.pathname.startsWith(legacy)) {
            const key = decodeURIComponent(url.pathname.slice(legacy.length));
            if (imageKey.test(key)) return filePath(key);
        }
    } catch { /* Unrecognized historical reference. */ }
    return null;
}

export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export function parsePath(path){
    if(typeof path!=='string')return null;
    const key=path.split('/').slice(4).join('/');
    return filePath(key)===path ? {kind:path.split('/')[3],key}:null;
}
function extension(bytes) {
    if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length>5242880)throw new ValidationError('Invalid file size.');
    const header=bytes.subarray(0,32).toString('latin1');
    if (bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) &&
        bytes.length>56 && bytes.readUInt32BE(8)===13 && header.slice(12,16)==='IHDR' &&
        bytes.readUInt32BE(16)>0 && bytes.readUInt32BE(20)>0 && bytes.includes('IDAT') &&
        bytes.subarray(-12).equals(Buffer.from('0000000049454e44ae426082','hex')))return 'png';
    if (bytes[0]===255 && bytes[1]===216 && bytes[2]===255 && bytes.length>32 &&
        bytes.includes(Buffer.from([255,218])) && bytes.at(-2)===255 && bytes.at(-1)===217)return 'jpg';
    if (/^GIF8[79]a/.test(header) && bytes.length>25 && bytes.includes(44) && bytes.at(-1)===59)return 'gif';
    if (/^RIFF[\s\S]{4}WEBPVP8[ XL]/.test(header) && bytes.length>20 && bytes.readUInt32LE(4)===bytes.length-8)return 'webp';
    if (/^%PDF-(1\.[0-7]|2\.0)\s/.test(header)) {
        const text=bytes.toString('latin1');
        const end=/startxref\s+(\d+)\s+%%EOF\s*$/.exec(text);
        if(end && Number(end[1])<bytes.length && /\d+\s+\d+\s+obj\b/.test(text) &&
            !/\/(?:JavaScript|JS|Launch|EmbeddedFile)\b/i.test(text))return 'pdf';
    }
    throw new ValidationError('Unsupported or incomplete file.');
}

export function validateUpload(file,kind){
    if(!file)throw new ValidationError('Select a file.');
    const filename=file.originalname;
    if(!filename || filename.length>240 || /[\\/:*?"<>|\x00-\x1f]|\.\.|^\.|\.(exe|cmd|bat|com|scr|js|vbs|ps1|msi|dll|hta)(\.|$)/i.test(filename))
        throw new ValidationError('Invalid filename.');
    const ext=extension(file.buffer);
    const suffix=filename.split('.').at(-1).toLowerCase();
    if(types[ext]!==file.mimetype || types[suffix]!==types[ext] || (ext==='pdf')!==(kind==='document'))
        throw new ValidationError('File type does not match the requested upload.');
    return ext;
}

export function privateFiles(storage, name, localRoot) {
    const unavailable = () => new AppError('Private storage unavailable.', 503, 'STORAGE_UNAVAILABLE');
    async function bucket() {
        const { data, error } = await storage.getBucket(name);
        if (error || data?.public !== false) throw unavailable();
        return storage.from(name);
    }
    function checkKey(key, kind) {
        if (!['image','document'].includes(kind) || !(kind === 'document' ? documentKey : imageKey).test(key)) throw new NotFoundError('File');
    }
    async function store(key,kind,bytes){
        checkKey(key,kind);
        if(localRoot){
            await mkdir(join(localRoot,kind),{recursive:true,mode:0o700});
            await writeFile(join(localRoot,kind,key.split('/')[1]),bytes,{flag:'wx',mode:0o600});
        } else {
            const result=await (await bucket()).upload(key,bytes,{contentType:types[key.split('.').pop().toLowerCase()],upsert:false});
            if(result.error)throw unavailable();
        }
    }
    return {
        checkBucket:bucket, store,
        async upload(file,kind){
            const ext=validateUpload(file,kind);
            const key=(kind==='document'?'documents/':'images/')+Date.now()+'-'+randomUUID()+'.'+ext;
            await store(key,kind,file.buffer);
            return {key,url:filePath(key)};
        },
        async read(key, kind) {
            checkKey(key, kind);
            if (localRoot) {
                try {
                    const path=join(localRoot,kind,key.split('/')[1]);
                    if(!(await lstat(path)).isFile())throw unavailable();
                    const bytes=await readFile(path);
                    return {bytes,type:types[key.split('.').pop().toLowerCase()]};
                } catch(error) {
                    if(error.code==='ENOENT')throw new NotFoundError('File');
                    throw unavailable();
                }
            }
            const { data, error } = await (await bucket()).download(key);
            if (error) {
                if ([400,404].includes(Number(error.statusCode || error.status))) throw new NotFoundError('File');
                throw unavailable();
            }
            return { bytes: Buffer.from(await data.arrayBuffer()), type: types[key.split('.').pop().toLowerCase()] };
        },
        async remove(key, kind) {
            checkKey(key, kind);
            if (localRoot) return unlink(join(localRoot,kind,key.split('/')[1]));
            if ((await (await bucket()).remove([key])).error) throw unavailable();
        },
    };
}
