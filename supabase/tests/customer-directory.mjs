import {PGlite} from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const db=new PGlite()
await db.exec(`create role anon; create role authenticated;
create function public.admin_panel_role() returns text language sql as $$select current_setting('test.role',true)$$;
create table roles(id int,name text);insert into roles values(1,'customer'),(2,'admin');
create table users(id uuid primary key default gen_random_uuid(),first_name text,last_name text,email text,phone_code text,phone text,created_at timestamptz default now(),role_id int);
create table orders(user_id uuid,warehouse_id uuid);
insert into users(first_name,email,role_id) select 'Cliente '||i,i||'@example.com',1 from generate_series(1,3483)i;
insert into users(first_name,role_id) values('Admin',2);
update users set phone_code='0412',phone='0123456' where first_name='Cliente 231';
insert into orders select id,'00000000-0000-4000-8000-000000000001' from users where phone is not null;`)
await db.exec(readFileSync(process.argv[2],'utf8').trim())
const query=async (s,p=[])=>(await db.query(s,p)).rows[0].v
const read=(q='',a=false,n=0,w=null)=>query('select customer_directory($1,$2,$3,0,$4) v',[w,q,a,n])
const clean=(items,text='LIMPIAR')=>query('select archive_exported_customers($1,$2) v',[JSON.stringify(items),text])
await db.exec("set role anon")
await assert.rejects(()=>read())
await db.exec("set role authenticated;set test.role='manager'")
await assert.rejects(()=>read())
await assert.rejects(()=>clean([]))
await db.exec("set test.role='admin'")
assert.equal((await read('',false,10)).data.length,10)
assert.equal((await read('04120123456')).data[0].phone,'0412-0123456')
assert.equal((await read('',false,0,'00000000-0000-4000-8000-000000000001')).totalCount,1)
const all=await read()
assert.equal(all.data.length,3483)
const batch=all.data.map(({id,version})=>({id,version}))
await assert.rejects(()=>clean(batch,''))
await db.exec("reset role;insert into users(first_name,role_id) values('Nuevo',1);update users set email='changed@example.com' where phone is not null;set role authenticated")
assert.equal(await clean(batch),3482)
assert.equal(await clean(batch),0)
assert.equal((await read()).totalCount,2)
assert.equal((await read('',true)).totalCount,3482)
await db.exec('reset role')
assert.equal(await query('select count(*) v from users'),3485)
assert.equal(await query('select count(*) v from orders'),1)
console.log('OK: 3483 contactos, permisos, búsqueda, filtros, confirmación, altas y cambios concurrentes, cuentas y pedidos intactos')
await db.close()
