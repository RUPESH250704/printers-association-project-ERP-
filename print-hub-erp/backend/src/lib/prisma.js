import { PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';

function databaseUrl(value){
    if(!value)return value;
    const url=new URL(value);
    for(const [key,seconds] of Object.entries({connect_timeout:4,pool_timeout:5,socket_timeout:8})){
        if(!url.searchParams.has(key))url.searchParams.set(key,String(seconds));
    }
    return url.href;
}
const prisma = new PrismaClient({
    datasources: {
        db: {
            url: databaseUrl(env.DATABASE_URL),
        },
    },
});

export default prisma;
