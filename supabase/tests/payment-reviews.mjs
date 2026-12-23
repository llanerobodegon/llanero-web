import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const db = new PGlite()
const run = async sql => (await db.query(sql)).rows[0]?.v
const migration = name => readFileSync(process.argv[2]+'/'+name+'.sql','utf8')
const u='10000000-0000-4000-8000-000000000001'
const q='20000000-0000-4000-8000-000000000002'
const r='30000000-0000-4000-8000-000000000003'
await db.exec(`
create role anon; create role authenticated;
create schema storage; create schema auth;
create function auth.uid() returns uuid language sql as $$select '${u}'::uuid$$;
create function public.admin_panel_role() returns text language sql as $$select current_setting('test.role',true)$$;
create table storage.objects(id uuid,name text,bucket_id text,created_at timestamptz,metadata jsonb);
create table users(id uuid,first_name text,last_name text,email text,phone_code text,phone text,is_active boolean);
create table warehouses(id uuid,name text,is_active boolean);
create table warehouse_delivery_zones(warehouse_id uuid,checkout_enabled boolean,preferred_mode text);
create table addresses(id uuid,user_id uuid,address_line_1 text,address_line_2 text,city text,delivery_latitude float,delivery_longitude float);
create table bank_accounts(id uuid,warehouse_id uuid,is_active boolean,scope text,type text,bank text,account_number text,pago_movil_phone text);
create table products(id uuid,name text,is_active boolean,image_urls text[],requires_box_return boolean);
create table warehouse_products(product_id uuid,warehouse_id uuid,is_available boolean);
create table checkout_payment_quotes(id uuid primary key,user_id uuid,warehouse_id uuid,delivery_type text,delivery_address_id uuid,delivery_latitude float,delivery_longitude float,prices jsonb,delivery_fee numeric,return_fee numeric,total_usd numeric,exchange_rate numeric,expires_at timestamptz,order_id uuid);
create table orders(id uuid primary key default gen_random_uuid(),order_number text default 'ORD-TEST',user_id uuid,warehouse_id uuid,address_id uuid,delivery_type text,status text,payment_status text,payment_method_type text,payment_bank text,payment_reference text,payment_proof_url text,bank_account_id uuid,subtotal_usd numeric,subtotal_bs numeric,delivery_fee_usd numeric,delivery_fee_bs numeric,return_delivery_fee_usd numeric,total_usd numeric,total_bs numeric,exchange_rate numeric,admin_notes text,created_at timestamptz default now());
create table order_items(order_id uuid,product_id uuid,product_name text,product_image_url text,requires_box_return boolean,quantity int,unit_price_usd numeric,unit_price_bs numeric,total_usd numeric,total_bs numeric);
insert into users values('${u}','','','test@example.com','0414','5555555',true);
insert into warehouses values('${u}','Prueba',true);
insert into warehouse_delivery_zones values('${u}',true,'zones');
insert into addresses values('${u}','${u}','Dirección',null,'Ciudad',1,1);
insert into bank_accounts values('${u}','${u}',true,'nacional',null,'Banco','1234','0414');
insert into products values('${u}','Producto',true,null,false);
insert into warehouse_products values('${u}','${u}',false);
insert into storage.objects values('${r}','${u}/q-${q}-123-abc.jpg','payment-receipts',now()-interval '5 minutes','{"mimetype":"image/jpeg","size":100,"eTag":"one"}');
insert into storage.objects select gen_random_uuid(),'${u}/copy.jpg',bucket_id,created_at-interval '1 minute',metadata from storage.objects;
`)
await db.exec(migration('067_require_checkout_contact_and_receipt'))
await db.exec(migration('070_payment_reviews'))
const quote=`insert into checkout_payment_quotes values('${q}','${u}','${u}','delivery',null,null,null,'{"${u}":{"quantity":3,"price":10}}',2,null,32,10,now()-interval '1 minute',null)`
await assert.rejects(()=>db.exec(quote),/nombre/)
await db.exec("update users set first_name='Test'")
await assert.rejects(()=>db.exec(quote),/dirección/)
await db.exec(`begin; ${quote}; update checkout_payment_quotes set delivery_address_id='${u}',delivery_latitude=1,delivery_longitude=1; commit; delete from checkout_payment_quotes;`)
await db.exec(`create function public.seller_at(uuid) returns boolean language sql as $$select current_setting('test.store',true)=$1::text and public.admin_panel_role()='seller'$$`)
await db.exec(migration('071_seller_payment_lookup'))
await db.exec(migration('072_seller_recovery'))
await db.exec(migration('074_reviews_by_warehouse'))
const other='40000000-0000-4000-8000-000000000004'
const scoped=id=>run(`select payment_reviews_for_warehouse('${id}') v`)
const seller=id=>run(`select seller_payments_for_warehouse('04145555555','${id}') v`)
const details=()=>run(`select seller_review_details('${r}') v`)
const notify=()=>run(`select alert_payment_review('${r}') v`)
const archive=()=>run(`select resolve_payment_review('${r}',null,null,null,null,null,null,'Prueba') v`)
const lookup=(value='04145555555')=>run(`select seller_payment_lookup('${value}') v`)
const path=()=>run(`select seller_pending_receipt_path('${r}') v`)
const list=()=>run('select pending_payment_reviews() v')
const recover=()=>run(`select resolve_payment_review('${r}','${q}','${u}','${u}','pago_movil','Banco','1234','Prueba') v`)
await db.exec('set role anon')
await assert.rejects(list)
await assert.rejects(()=>lookup())
await db.exec("set role authenticated;set test.role='manager'")
await assert.rejects(list)
await assert.rejects(recover)
await assert.rejects(()=>lookup())
await db.exec("set test.role='seller';set test.store='other'")
assert.deepEqual(await lookup(),[])
assert.equal(await path(),null)
await assert.rejects(details)
await assert.rejects(recover)
await assert.rejects(notify)
await db.exec(`set test.store='${u}'`)
await assert.rejects(list)
await assert.rejects(archive)
await assert.rejects(()=>scoped(u))
assert.equal((await seller(u)).length,1)
assert.deepEqual(await seller(other),[])
await assert.rejects(recover,/disponibles/)
assert.equal((await details()).quotes[0].usd,32)
assert.equal((await details()).proof,'')
assert.equal(await notify(),true)
assert.equal(await notify(),true)
assert.equal((await lookup())[0].alerted,true)
await assert.rejects(()=>lookup('123'))
assert.equal((await lookup('+58 414 5555555'))[0].bs,320)
assert.equal((await lookup())[0].receipt_id,r)
assert.ok((await path()).endsWith('123-abc.jpg'))
await db.exec("set test.role='admin'")
assert.equal((await list()).length,1)
assert.equal((await scoped(u)).length,1)
assert.deepEqual(await scoped(other),[])
await assert.rejects(()=>seller(u))
assert.equal((await list())[0].alerted,true)
assert.equal((await list())[0].quotes[0].bs,320)
await assert.rejects(recover,/disponibles/)
await db.exec('reset role')
assert.equal(await run('select count(*) v from orders'),0)
await db.exec("update warehouse_products set is_available=true; update users set first_name=''; set role authenticated")
await assert.rejects(recover,/nombre/)
const complete=()=>run(`select resolve_payment_review('${r}','${q}','${u}','${u}','pago_movil','Banco','1234','Prueba','Cliente',null) v`)
await db.exec("set test.role='seller'")
await assert.rejects(complete,/sucursal/)
await db.exec("reset role;update users set first_name='Cliente';grant update,select on orders to authenticated;set role authenticated")
assert.equal(await recover(),'ORD-TEST')
await assert.rejects(()=>db.exec("update orders set payment_status='verified'"),/administración/)
await assert.rejects(()=>db.exec("update orders set status='completed'"),/administración/)
await db.exec("set test.role='admin'")
await assert.rejects(recover)
assert.deepEqual(await list(),[])
await db.exec('reset role')
assert.equal(await run("select count(*) v from orders where payment_status='pending' and total_bs=320"),1)
assert.equal(await run('select sum(quantity) v from order_items'),3)
await assert.rejects(()=>db.exec(`insert into orders(user_id,payment_proof_url) values('${u}','payment-receipts/${u}/copy.jpg')`),/ya tiene/)
await db.exec(`insert into storage.objects values(gen_random_uuid(),'${u}/old.jpg','payment-receipts',now()-interval '5 minutes','{"mimetype":"image/jpeg","size":100,"eTag":"two"}')`)
const [legacy]=await list()
assert.equal(legacy.legacy,true)
assert.deepEqual(await scoped(u),[])
assert.equal(await run(`select resolve_payment_review('${legacy.id}',null,null,null,null,null,null,'Duplicado') v`),'Archivado')
assert.deepEqual(await list(),[])
await db.exec("set role authenticated;set test.role='seller'")
assert.equal((await seller(u))[0].order_number,'ORD-TEST')
assert.deepEqual(await seller(other),[])
assert.equal((await lookup('1234'))[0].order_number,'ORD-TEST')
assert.equal(await path(),null)
await db.exec("set test.store='other'")
assert.deepEqual(await lookup('1234'),[])
await db.close()
console.log('OK: contacto, zonas, permisos, deduplicación, retención, recuperación, reversión, archivo')
