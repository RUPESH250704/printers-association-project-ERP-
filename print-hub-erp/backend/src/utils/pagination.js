import { ValidationError } from './errors.js';
export const pagination = (query) => {
    for (const field of ['page','limit']) {
        const value=query[field];
        if (value!==undefined && (typeof value!=='string' || !/^[1-9]\d*$/.test(value) || Number(value)>21474836))
            throw new ValidationError('Invalid pagination.');
    }
    const page = Math.max(1, Number(query.page) || 1); const limit = Math.min(100, Math.max(1, Number(query.limit) || 20)); return { page, limit, skip: (page - 1) * limit }; };
export const paged = (data, total, { page, limit }) => ({ data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });

export function sortBy(query,fields,field='createdAt',direction='desc'){
    const sort=query.sort??field;
    const order=query.direction??direction;
    if(!fields.includes(sort)||!['asc','desc'].includes(order))throw new ValidationError('Invalid ordering.');
    return [{[sort]:order},{id:order}];
}
