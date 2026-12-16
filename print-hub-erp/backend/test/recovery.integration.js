import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { mkdtemp,readFile,writeFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { fixture } from './fixture.js';

test('encrypted PostgreSQL and file recovery restores history without restoring sessions',async t=>{
    const folder=await mkdtemp(join(tmpdir(),'erp-restore-'));
    process.env.ERP_TEST_UPLOAD_ROOT=join(folder,'source');
    process.env.BACKUP_KEY=randomBytes(32).toString('hex');
    const {prisma,accounts}=await fixture('-recovery');
    const {backup,restore,verify,migrateFiles}=await import('../scripts/recovery.js');
    const {uploadOwned,linkFile}=await import('../src/services/upload.service.js');
    const {privateFiles}=await import('../src/services/private-files.js');
    const root=join(folder,'sets');
    const source=new URL(process.env.DATABASE_URL);
    let result,restored;
    t.after(async()=>{
        await restored?.$disconnect();
        if(result && /^erp_recovery_[0-9a-f]{32}$/.test(result.dbName)){
            await prisma.$executeRawUnsafe('DROP DATABASE "'+result.dbName+'"');
        }
        await prisma.$disconnect();
        await rm(folder,{recursive:true,force:true});
    });
    const owner=accounts.ADMIN.id;
    const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
    const file=await uploadOwned({originalname:'proof.png',mimetype:'image/png',buffer:image},'image',owner);
    const customer=await prisma.customer.create({data:{name:'Recovery customer'}});
    const card=await prisma.weddingCard.create({data:{title:'Recovery design',imageUrl:file.url,stock:12}});
    const order=await prisma.order.create({data:{orderNo:randomUUID(),total:24.35,customerId:customer.id,
        print:{attachmentUrl:file.url,attachmentName:'proof.png'},payments:{create:{submissionId:randomUUID(),amount:10,method:'Cash',paidOn:new Date()}},
        invoice:{create:{snapshot:{total:'24.35'}}}}});
    await linkFile(prisma,file.url,owner);
    await prisma.authSession.create({data:{id:randomUUID(),userId:owner,refreshHash:randomBytes(32).toString('hex'),expiresAt:new Date(Date.now()+360000)}});
    const legacy=await prisma.order.create({data:{orderNo:randomUUID(),print:{attachmentName:'missing.pdf'}}});
    const saved=await backup(prisma,source,root);
    const {meta}=await verify(root,saved.name);
    assert.deepEqual(meta.unrecoverable,[legacy.id]);
    const entry=meta.files.find(f=>f.key===file.key);
    assert.ok(entry.refs.includes('order/'+order.id) && entry.refs.includes('weddingCard/'+card.id));
    assert.equal(meta.files.filter(f=>f.key.startsWith('catalog/')).length,7);
    const destination=privateFiles(null,null,join(folder,'transfer'));
    await migrateFiles(prisma,root,saved.name,destination);
    await migrateFiles(prisma,root,saved.name,destination);
    assert.deepEqual((await destination.read(file.key,'image')).bytes,image);
    try {result=await restore(prisma,source,root,saved.name,join(folder,'restore'));}
    catch(error){if(error.testDatabase)result={dbName:error.testDatabase};throw error;}
    const target=new URL(source);
    target.pathname='/'+result.dbName;
    restored=new PrismaClient({datasources:{db:{url:target.href}}});
    assert.equal(await restored.authSession.count(),0);
    assert.deepEqual((await restored.order.findUniqueOrThrow({where:{id:legacy.id}})).print,{attachmentName:'missing.pdf'});
    const recovered=await restored.order.findUniqueOrThrow({where:{id:order.id},include:{payments:true,invoice:true,customer:true}});
    assert.equal(recovered.orderNo,order.orderNo);
    assert.equal(recovered.customer.name,customer.name);
    assert.equal(recovered.invoice.snapshot.total,'24.35');
    assert.equal(recovered.payments[0].amount.toNumber(),10);
    assert.equal(recovered.print.attachmentUrl,file.url);
    assert.equal((await restored.weddingCard.findUniqueOrThrow({where:{id:card.id}})).stock,12);
    assert.deepEqual((await privateFiles(null,null,result.path).read(file.key,'image')).bytes,image);
    const dump=join(root,saved.name,'database.erpenc');
    const bytes=await readFile(dump);
    bytes[45]^=1;
    await writeFile(dump,bytes);
    await assert.rejects(verify(root,saved.name));
});
