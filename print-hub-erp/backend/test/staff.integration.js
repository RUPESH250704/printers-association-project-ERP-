import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { fixture } from './fixture.js';
import { requestApi } from './http.js';

let prisma, accounts, server, call;
before(async () => {
    process.env.JWT_EXPIRES_IN = '1m';
    ({ prisma, accounts } = await fixture('-staff'));
    const { default: app } = await import('../src/app.js');
    server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    call = requestApi('http://127.0.0.1:' + server.address().port);
});
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); await prisma?.$disconnect(); });
async function login(account = accounts.ADMIN) {
    const response = await call('POST', '/auth/login', { body: account });
    assert.equal(response.status, 200);
    return { token: response.data.token, cookie: response.cookie };
}
async function employee(role = 'USER') {
    const body = { email: randomUUID() + '@example.invalid', password: randomUUID(), name: 'Test employee', role };
    const result = await call('POST', '/auth/users', { ...await login(), body });
    assert.equal(result.status, 201);
    return { ...body, id: result.data.user.id };
}

test('email normalization preserves legacy login and rejects concurrent case variants', async () => {
    const account = await employee();
    await prisma.user.update({ where: { id: account.id }, data: { email: ' ' + account.email.toUpperCase() + ' ' } });
    await login(account);
    const admin = await login();
    const body = { email: randomUUID() + '@example.invalid', password: randomUUID(), name: 'Duplicate' };
    const results = await Promise.all([body, { ...body, email: ' ' + body.email.toUpperCase() + ' ' }].map(body => call('POST', '/auth/users', { ...admin, body })));
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
    assert.equal((await call('PUT', '/settings/profile', { ...await login(account), body: { email: body.email.toUpperCase() } })).status, 409);
});

test('staff management and PIN configuration require an administrator', async () => {
    const user = await login(accounts.USER);
    for (const [method, path, body] of [
        ['GET', '/auth/users'], ['PATCH', '/auth/users/' + accounts.ADMIN.id, { isActive: false }],
        ['PUT', '/auth/users/' + accounts.ADMIN.id + '/password', { password: randomUUID() }],
        ['PUT', '/auth/users/' + accounts.USER.id + '/display-pin', { currentPassword: accounts.USER.password, pin: accounts.USER.pin }],
        ['PUT', '/auth/display-pin', { currentPassword: accounts.USER.password, pin: accounts.USER.pin }],
    ]) {
        assert.equal((await call(method, path, { body })).status, 401);
        assert.equal((await call(method, path, { ...user, body })).status, 403);
    }
    const result = await call('GET', '/auth/users', await login());
    assert.equal(result.status, 200);
    for (const row of result.data.users) {
        assert.equal(row.password, undefined); assert.equal(row.displayPinHash, undefined);
        assert.equal(row.pinFailures, undefined); assert.ok(row.createdAt && row.updatedAt);
    }
});

test('USER can create and update orders but cannot delete them', async () => {
    const user = await login(accounts.USER);
    const result = await call('POST', '/orders', { ...user, body: { orderNo: randomUUID(), items: [{ description: 'Print', quantity: 2, unitPrice: 5 }] } });
    assert.equal(result.status, 201);
    assert.equal((await call('PUT', '/orders/' + result.data.id, { ...user, body: { notes: 'Employee update' } })).status, 200);
    assert.equal((await call('DELETE', '/orders/' + result.data.id, user)).status, 403);
});

test('deactivation revokes staff and display sessions; reactivation preserves account history', async () => {
    const account = await employee(), admin = await login();
    const pin = '8026';
    assert.equal((await call('PUT', '/auth/users/' + account.id + '/display-pin', { ...admin, body: { pin, currentPassword: accounts.ADMIN.password } })).status, 204);
    const staff = await login(account), counter = await login(account);
    const display = await call('POST', '/auth/display', { ...counter, body: { pin, cards: [{ id: 1, title: 'Print', category: '', description: '', image: '' }] } });
    assert.equal(display.status, 201);
    const result = await call('PATCH', '/auth/users/' + account.id, { ...admin, body: { isActive: false } });
    assert.equal(result.status, 200); assert.ok(result.data.user.deactivatedAt);
    assert.equal((await call('GET', '/auth/me', staff)).status, 401);
    assert.equal((await call('POST', '/auth/refresh', staff)).status, 401);
    assert.equal((await call('POST', '/auth/login', { body: account })).status, 401);
    assert.equal((await call('GET', '/display', { cookie: display.displayCookie })).status, 401);
    assert.equal((await call('POST', '/auth/unlock', { cookie: display.counterCookie, body: { pin } })).status, 401);
    assert.equal((await call('PATCH', '/auth/users/' + account.id, { ...admin, body: { isActive: true } })).status, 200);
    await login(account);
    assert.equal((await call('GET', '/auth/me', staff)).status, 401);
    assert.ok(await prisma.user.findUnique({ where: { id: account.id } }));
});

test('password resets and role changes retire previous credentials without affecting other employees', async () => {
    const account = await employee(), admin = await login(), independent = await login(accounts.USER);
    const old = await login(account), password = randomUUID();
    assert.equal((await call('PUT', '/auth/users/' + account.id + '/password', { ...admin, body: { password } })).status, 204);
    assert.equal((await call('GET', '/auth/me', old)).status, 401);
    assert.equal((await call('POST', '/auth/refresh', old)).status, 401);
    assert.equal((await call('POST', '/auth/login', { body: account })).status, 401);
    const next = await login({ ...account, password });
    assert.ok((await prisma.user.findUnique({ where: { id: account.id } })).passwordChangedAt);
    assert.equal((await call('PATCH', '/auth/users/' + account.id, { ...admin, body: { role: 'ADMIN' } })).status, 200);
    assert.equal((await call('GET', '/auth/me', next)).status, 401);
    assert.equal((await call('GET', '/auth/me', independent)).status, 200);
    assert.equal((await call('PATCH', '/auth/users/' + account.id, { ...admin, body: { role: 'USER' } })).status, 200);
});

test('concurrent deactivation or demotion cannot remove the last active administrator', async () => {
    // Other suites use separate fixture namespaces in this disposable database.
    await prisma.user.updateMany({ where: { role: 'ADMIN', id: { not: accounts.ADMIN.id } }, data: { isActive: false } });
    const second = await employee('ADMIN');
    const sessions = [await login(), await login(second)];
    const responses = await Promise.all([
        call('PATCH', '/auth/users/' + accounts.ADMIN.id, { ...sessions[0], body: { isActive: false } }),
        call('PATCH', '/auth/users/' + second.id, { ...sessions[1], body: { role: 'USER' } }),
    ]);
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
    assert.equal(await prisma.user.count({ where: { isActive: true, role: 'ADMIN' } }), 1);
    await prisma.user.update({ where: { id: accounts.ADMIN.id }, data: { isActive: true } });
});

test('JWT without expiry or with the wrong algorithm is rejected', async () => {
    const staff = await login();
    const claims = jwt.decode(staff.token);
    delete claims.exp;
    for (const algorithm of ['HS256', 'HS384']) {
        const token = jwt.sign(claims, process.env.JWT_SECRET, { algorithm });
        assert.equal((await call('GET', '/auth/me', { token })).status, 401);
    }
});

test('login throttling counts normalized identities without blocking another employee', async () => {
    const account = await employee();
    for (let i = 0; i < 10; i++) assert.equal((await call('POST', '/auth/login', { body: { email: i % 2 ? account.email.toUpperCase() : account.email, password: 'wrong' } })).status, 401);
    assert.equal((await call('POST', '/auth/login', { body: account })).status, 429);
    await login(accounts.USER);
});

test('shared print workflow computes totals, protects completion and reconciles the dashboard',async()=>{
    const a=await login(),b=await login(accounts.USER);
    const {day}=await import('../src/services/financial.js');
    const dateOrdered=day(new Date());
    const callAs=(method,path,body,staff=b)=>call(method,path,{...staff,body});
    const stats=async()=> (await call('GET','/reference/dashboard',a)).data.timeframes['7d'].points.at(-1);
    const before=await stats();
    const customer=(await callAs('POST','/customers',{name:'Buyer'})).data;
    const card=(await callAs('POST','/wedding-cards',{title:'Personalized',priceFrom:12,stock:4})).data;
    assert.equal(card.stock,4);
    assert.equal((await callAs('PUT','/wedding-cards/'+card.id,{stock:7,previousStock:4})).status,200);
    assert.equal((await callAs('PUT','/wedding-cards/'+card.id,{stock:8,previousStock:4})).status,404);
    const print={cardId:card.id,cardTitle:card.title,quantity:12,colorType:'multi',agreedPrice:12.5,advanceAmount:30,dateOrdered,
        expectedDeliveryDate:dateOrdered,description:'Full print',attachmentName:'proof.pdf'};
    const created=await callAs('POST','/print-orders',{submissionId:randomUUID(),print,customerId:customer.id});
    assert.equal(created.status,200);
    const id=created.data.id;
    assert.equal(created.data.remainingAmount,120);
    assert.equal(created.data.customer.name,'Buyer');
    const save=(row,changes)=>callAs('PUT','/print-orders/'+id,{version:row.version,...changes});
    assert.equal((await save(created.data,{complete:true})).status,400);
    const edited=await save(created.data,{print:{...print,quantity:14},customerId:customer.id});
    assert.equal(edited.data.totalAmount,175);
    assert.equal((await save(created.data,{status:'Ready'})).status,404);
    const staged=await save(edited.data,{status:'Paid & Complete'});
    assert.equal(staged.data.completedAt,null);
    assert.equal((await save(staged.data,{complete:true})).status,409);
    const done=await save(staged.data,{complete:true,payment:{submissionId:randomUUID(),paidOn:dateOrdered,method:'Cash',amount:145}});
    assert.ok(done.data.completedAt);
    assert.equal(done.data.remainingAmount,0);
    const shared=(await call('GET','/reference/orders',a)).data.records.find(o=>o.id===id);
    assert.deepEqual(shared,done.data);
    const path='/wedding-cards/'+card.id;
    assert.equal((await call('DELETE',path,b)).status,403);
    assert.equal((await callAs('PUT',path,{isActive:false})).status,403);
    assert.equal((await call('DELETE',path,a)).status,204);
    assert.equal((await call('DELETE',path,a)).status,404);
    assert.equal((await callAs('PUT',path,{stock:1,previousStock:7})).status,404);
    assert.equal((await call('GET',path,a)).data.isActive,false);
    assert.deepEqual((await call('GET','/reference/orders',a)).data.records.find(o=>o.id===id),done.data);
    const after=await stats();
    assert.equal(after.revenue-before.revenue,175);
    assert.equal(after.invested-before.invested,84);
    assert.equal(after.volume-before.volume,1);
});
test('ink purchase updates shared stock and pricing once and rolls back invalid lines',async()=>{
    const a=await login(),b=await login(accounts.USER);
    const ink=(await call('POST','/services',{...b,body:{category:'Ink',name:'Ink test',basePrice:99,stock:3}})).data;
    const body={orderId:randomUUID(),items:[{id:ink.id,name:ink.name,quantity:2,unitPrice:100}]};
    const buy=body=>call('POST','/ink-purchases',{...b,body});
    assert.equal((await buy(body)).data.total,386);
    assert.equal((await buy(body)).status,409);
    assert.equal((await buy({...body,orderId:randomUUID(),items:[...body.items,{...body.items[0],id:999999}]})).status,404);
    const ref=(await call('GET','/reference/services',a)).data;
    assert.equal(ref.inks.find(i=>i.id===ink.id).stockKg,5);
    assert.equal(ref.inks.find(i=>i.id===ink.id).basePrice,100);
    assert.equal(ref.purchases.filter(p=>p.orderId===body.orderId).length,1);
});
test('shared shop and explicit imports require admin and reject duplicate browser records',async()=>{
    const a=await login(),b=await login(accounts.USER);
    const shop={name:'Print test',phone:'123',address:'Test'};
    assert.equal((await call('PUT','/settings/shop',{...b,body:shop})).status,403);
    assert.equal((await call('PUT','/settings/shop',{...a,body:shop})).status,200);
    assert.equal((await call('GET','/settings/shop',b)).data.shop.name,shop.name);
    const record={id:'sh-101',cardTitle:'Stock',category:'Test',quantity:2,unitPrice:5,date:'2026-12-01'};
    const send=staff=>call('POST','/legacy',{...staff,body:{kind:'stock',record}});
    assert.equal((await send(a)).status,400);
    record.id='sh-'+Date.now();
    assert.equal((await send(b)).status,403);
    assert.equal((await send(a)).status,200);
    assert.equal((await send(a)).status,409);
});

test('legacy completed order and invoice imports are idempotent and retain original dates',async()=>{
    const admin=await login();
    const date='2025-01-01T12:00:00.000Z';
    const order={id:'ord-'+Date.now(),createdAt:date,completedAt:date,cardTitle:'Old job',quantity:3,colorType:'multi',
        agreedPrice:21,advanceAmount:10,dateOrdered:'2025-01-01',attachmentName:'original.pdf',status:'Paid & Complete'};
    const invoice={orderId:'PO-INK-123456',date,items:[{id:'ink-orange',name:'Orange',quantity:1,unitPrice:300}]};
    for(const [kind,record] of [['orders',order],['ink',invoice]]){
        const send=()=>call('POST','/legacy',{...admin,body:{kind,record}});
        assert.equal((await send()).status,200);
        assert.equal((await send()).status,409);
    }
    const imported=(await call('GET','/reference/orders',admin)).data.records.find(o=>o.cardTitle===order.cardTitle);
    assert.equal(imported.completedAt,date);
    assert.equal(imported.attachmentName,order.attachmentName);
    assert.equal(imported.totalAmount,63);
    assert.equal(imported.remainingAmount,53); // No historical receipt for the rest.
    assert.equal((await prisma.inkPurchase.findUnique({where:{orderId:invoice.orderId}})).date.toISOString(),date);
});

test('exact prices, retry keys, terminal states and customer snapshots survive concurrent writes',async()=>{
    const admin=await login(), staff=await login(accounts.USER);
    const customer=await prisma.customer.create({data:{name:'Original'}});
    const card=await prisma.weddingCard.create({data:{title:'Precision',stock:2}});
    const print={cardId:card.id,cardTitle:card.title,dateOrdered:'2026-01-01',colorType:'single',quantity:3,agreedPrice:0.1,advanceAmount:0.2};
    const submit=(submissionId,changes={})=>call('POST','/print-orders',{...staff,body:{submissionId,customerId:customer.id,print:{...print,...changes}}});
    for(const change of [{quantity:0},{quantity:1.5},{agreedPrice:-1},{agreedPrice:0.001},{advanceAmount:0.31},
        {dateOrdered:'2026-02-29'},{expectedDeliveryDate:'2025-12-31'},{status:'Ready'}])
        assert.equal((await submit(randomUUID(),change)).status,400);
    const key=randomUUID();
    const pair=await Promise.all([submit(key),submit(key)]);
    assert.deepEqual(pair.map(r=>r.status).sort(),[200,409]);
    const first=pair.find(r=>r.status===200).data;
    assert.equal(first.totalAmount,0.3);
    assert.equal(first.remainingAmount,0.1);
    const second=(await submit(randomUUID())).data;
    assert.notEqual(first.orderNo,second.orderNo);
    assert.equal((await submit(randomUUID(),{agreedPrice:0,advanceAmount:0})).data.totalAmount,0);
    await call('PUT','/customers/'+customer.id,{...staff,body:{name:'Changed'}});
    assert.equal((await call('DELETE','/customers/'+customer.id,staff)).status,200);
    const update=(row,changes)=>call('PUT','/print-orders/'+row.id,{...staff,body:{version:row.version,...changes}});
    const staged=(await update(first,{status:'Paid & Complete'})).data;
    assert.equal(staged.customer.name,'Original');
    const settle={complete:true,payment:{submissionId:randomUUID(),paidOn:'2026-01-01',method:'UPI',amount:0.1}};
    const attempts=await Promise.all([update(staged,settle),update(staged,settle)]);
    assert.equal(attempts.filter(r=>r.status===200).length,1);
    assert.equal((await call('DELETE','/orders/'+first.id,admin)).status,404);
    assert.equal((await call('DELETE','/orders/'+second.id,admin)).status,204);
    assert.equal((await update(second,{status:'Printing'})).status,400);
    assert.equal((await prisma.order.findUnique({where:{id:second.id}})).status,'CANCELLED');
    assert.equal((await prisma.weddingCard.findUnique({where:{id:card.id}})).stock,2);
});

test('stock submissions and simultaneous adjustments cannot duplicate history',async()=>{
    const user=await login(accounts.USER);
    const body={submissionId:randomUUID(),type:'IN',itemName:'Single entry',quantity:1,unitPrice:0.29};
    const post=()=>call('POST','/stock-history',{...user,body});
    assert.deepEqual((await Promise.all([post(),post()])).map(r=>r.status).sort(),[201,409]);
    const card=await prisma.weddingCard.create({data:{title:'Race',stock:2}});
    const adjust=stock=>call('PUT','/wedding-cards/'+card.id,{...user,body:{stock,previousStock:2,version:card.updatedAt}});
    assert.deepEqual((await Promise.all([adjust(4),adjust(6)])).map(r=>r.status).sort(),[200,404]);
    assert.equal(await prisma.stockHistory.count({where:{cardId:card.id}}),1);
    assert.equal((await adjust(-1)).status,400);
    assert.equal((await call('PUT','/wedding-cards/'+card.id,{...user,body:{stock:10}})).status,400);
});

test('ledger races, immutable receipts, permissions, invoices and date range reports',async()=>{
    const admin=await login(),staff=await login(accounts.USER);
    const {day}=await import('../src/services/financial.js');
    const today=day(new Date());
    const summary=async()=> (await call('GET','/reports?from='+today+'&to='+today,staff)).data.totals;
    const before=await summary();
    const card=await prisma.weddingCard.create({data:{title:'Ledger'}});
    const print={cardId:card.id,cardTitle:'Ledger',dateOrdered:today,colorType:'multi',quantity:2,agreedPrice:50,advanceAmount:10};
    const order=(await call('POST','/print-orders',{...staff,body:{submissionId:randomUUID(),print,advanceMethod:'Cash'}})).data;
    const path='/print-orders/'+order.id;
    const pay=(amount,version=order.version,submissionId=randomUUID())=>call('POST',path+'/payments',{...staff,
        body:{version,payment:{amount,submissionId,method:'Card',paidOn:today}}});
    assert.equal((await pay(91)).status,409);
    assert.equal((await pay(-1)).status,400);
    const key=randomUUID();
    const result=await Promise.all([pay(50,order.version,key),pay(50,order.version,key)]);
    assert.deepEqual(result.map(r=>r.status).sort(),[200,409]);
    const next=result.find(r=>r.status===200).data;
    assert.equal((await pay(10,next.version,key)).status,409);
    assert.equal(next.remainingAmount,40);
    const invoices=await Promise.all([1,2].map(()=>call('POST',path+'/invoice',staff)));
    assert.equal(invoices[0].status,200);
    assert.equal(invoices[0].data.id,invoices[1].data.id);
    assert.equal(Number(invoices[0].data.snapshot.collected),60);
    const paymentId=next.payments.at(-1).id;
    const body={version:next.version,paymentId,notes:'Incorrect receipt'};
    assert.equal((await call('POST',path+'/reversals',{...staff,body})).status,403);
    const corrected=(await call('POST',path+'/reversals',{...admin,body})).data;
    assert.equal(corrected.remainingAmount,90);
    assert.equal((await call('POST',path+'/reversals',{...admin,body:{...body,version:corrected.version}})).status,409);
    assert.equal((await call('GET','/activity',staff)).status,403);
    assert.equal((await call('GET','/activity',admin)).data[0].action,'Payment reversed');
    await assert.rejects(prisma.payment.update({where:{id:paymentId},data:{amount:1}}));
    const after=await summary();
    assert.equal(after.sales-before.sales,100);
    assert.equal(Math.round((after.collections-before.collections)*100),1000);
    assert.equal(Math.round((after.outstanding-before.outstanding)*100),9000);
    assert.equal((await call('GET','/reports?from=2026-02-30&to='+today,staff)).status,400);
});

test('reports keep service sales, payment dates and single-counted purchase costs separate',async()=>{
    const a=await login(),b=await login(accounts.USER);
    const {day}=await import('../src/services/financial.js');
    const date=day(new Date());
    const report=async()=>(await call('GET','/reports?from='+date+'&to='+date,a)).data;
    const before=await report();
    const item={description:'Test finishing',quantity:2,unitPrice:12.25};
    const order=await call('POST','/orders',{...b,body:{orderNo:randomUUID(),items:[item]}});
    assert.equal(order.status,201);
    const ink=await prisma.service.create({data:{name:'Ledger ink',category:'Ink',stock:0}});
    const body={kind:'Ink',id:ink.id,version:ink.updatedAt,minimumStock:3};
    assert.equal((await call('PUT','/inventory-levels',{...b,body})).status,403);
    assert.equal((await call('PUT','/inventory-levels',{...a,body})).status,200);
    assert.equal((await call('PUT','/inventory-levels',{...a,body:{...body,minimumStock:-1}})).status,400);
    const invoice=await call('POST','/ink-purchases',{...b,body:{orderId:randomUUID(),items:[{id:ink.id,name:ink.name,quantity:1,unitPrice:100}]}});
    assert.equal(invoice.status,200);
    assert.equal((await call('POST','/stock-history',{...b,body:{type:'IN',submissionId:randomUUID(),quantity:5,unitPrice:2.5,itemName:'Paper stock'}})).status,201);
    const after=await report();
    const delta=k=>Math.round((after.totals[k]-before.totals[k])*100)/100;
    assert.equal(delta('collections'),0);
    assert.equal(delta('orders'),1);
    assert.equal(delta('sales'),24.5);
    assert.equal(delta('expenses'),invoice.data.total+12.5);
    assert.equal(after.products.find(p=>p.name===item.description).quantity,2);
    assert.equal((await call('POST','/print-orders/invalid/payments',{...b,body:{}})).status,400);
});
