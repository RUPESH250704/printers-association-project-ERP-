import api from '../../services/api';

const pendingUploads=new WeakMap();
export async function upload(file) {
    if(pendingUploads.has(file))return pendingUploads.get(file);
    const kind = file.type === 'application/pdf' ? 'document' : 'image';
    const body = new FormData();
    body.append(kind,file);
    const {url}=await api.post('/upload/'+kind,body);
    pendingUploads.set(file,url);
    return url;
}
export async function privateFile(path,signal) {
    if (!path?.startsWith('/api/upload/')) throw new Error('Invalid attachment');
    return api.get(path.slice(4),{responseType:'blob',signal});
}
export async function addOrder(order) {
    const {attachmentFile, customerId, submissionId, advanceMethod, ...print}=order;
    if (attachmentFile) print.attachmentUrl=await upload(attachmentFile);
    return api.post('/print-orders',{print,submissionId,advanceMethod,customerId:Number(customerId)||null});
}
export function changeOrder(order,changes) {
    return api.put('/print-orders/'+order.id,{version:order.version,...changes});
}
