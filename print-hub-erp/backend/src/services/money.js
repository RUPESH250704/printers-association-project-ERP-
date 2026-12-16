import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { AppError } from '../utils/errors.js';

export const decimal = value => new Prisma.Decimal(value);
export const amount = z.number().min(0).max(90071992547409).refine(n => decimal(n).decimalPlaces() <= 2, 'Use at most two decimal places.');
export const price = amount.refine(n => n <= 1000000);
export function checked(value) {
    if (!amount.safeParse(value.toNumber()).success || !value.eq(value.toNumber()))
        throw new AppError('Amount is out of range.',400,'VALIDATION_ERROR');
    return value;
}
export function numericJson(key,value) {
    return Prisma.Decimal.isDecimal(this[key]) ? this[key].toNumber() : value;
}
export async function customerSnapshot(tx,id) {
    if (id == null) return Prisma.DbNull;
    return tx.customer.findUniqueOrThrow({where:{id,isActive:true},
        select:{id:true,name:true,email:true,phone:true,address:true,company:true}});
}
