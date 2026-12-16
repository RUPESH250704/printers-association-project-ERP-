import { mkdir,readFile,writeFile,unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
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

function extension(bytes) {
    if (bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'png';
    if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'jpg';
    const header = bytes.subarray(0, 12).toString('latin1');
    if (/^GIF8[79]a/.test(header)) return 'gif';
    if (header.startsWith('RIFF') && header.slice(8) === 'WEBP') return 'webp';
    if (header.startsWith('%PDF-')) return 'pdf';
    throw new ValidationError('Unsupported file format.');
}

export function privateFiles(storage, name, localRoot) {
    const unavailable = () => new AppError('Private storage unavailable.', 503, 'STORAGE_UNAVAILABLE');
    async function bucket() {
        const { data, error } = await storage.getBucket(name);
        if (error || data?.public !== false) throw unavailable();
        return storage.from(name);
    }
    function checkKey(key, kind) {
        if (!(kind === 'document' ? documentKey : imageKey).test(key)) throw new NotFoundError('File');
    }
    return {
        async upload(file, kind) {
            if (!file) throw new ValidationError('Select a file.');
            const ext = extension(file.buffer);
            if (types[ext] !== file.mimetype || (ext === 'pdf') !== (kind === 'document'))
                throw new ValidationError('File type does not match the requested upload.');
            const key = (kind === 'document' ? 'documents/' : 'images/') + Date.now() + '-' + randomUUID() + '.' + ext;
            if (localRoot) {
                await mkdir(join(localRoot,kind),{recursive:true,mode:0o700});
                await writeFile(join(localRoot,kind,key.split('/')[1]),file.buffer,{flag:'wx',mode:0o600});
                return {key,url:filePath(key)};
            }
            const result = await (await bucket()).upload(key, file.buffer, { contentType: types[ext], upsert: false });
            if (result.error) throw unavailable();
            return { key, url: filePath(key) };
        },
        async read(key, kind) {
            checkKey(key, kind);
            if (localRoot) {
                try {
                    const bytes=await readFile(join(localRoot,kind,key.split('/')[1]));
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
