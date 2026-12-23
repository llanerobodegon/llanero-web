import {PGlite} from '@electric-sql/pglite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const db=new PGlite()
await db.exec(`
create role anon; create role authenticated;
create function public.admin_panel_role() returns text language sql as $$select current_setting('test.role',true)$$;
create table public.roles(id int,name text);
create table public.users(role_id int,created_at timestamptz);
create table public.orders(created_at timestamptz);
create table public.home_popup_activity(event text,user_id int,recorded_at timestamptz);
create schema app_metrics;
create table app_metrics.visits(day date,visitor int,android int,ios int);
create table app_metrics.archive(period text,day date,visitors bigint,opens bigint);
insert into roles values(1,'customer'),(2,'seller');
insert into users values (1,'2026-12-01 03:59Z'),(1,'2026-12-01 04:00Z'),(2,'2026-12-08 15:00Z');
insert into orders values ('2026-12-01 03:59Z'),('2026-12-02 01:00Z'),('2026-12-23 04:00Z'),('2027-01-01 04:00Z');
insert into home_popup_activity values ('view',1,'2026-12-15 14:00Z'),('view',1,'2026-12-16 14:00Z'),('button_1',2,'2026-12-16 14:00Z');
insert into app_metrics.visits values('2026-12-21',1,3,0),('2026-12-22',1,2,0),('2026-12-22',2,0,1);
`)
const sql=readFileSync(process.argv[2],'utf8')
const at=date=>db.exec(sql.replace('create function','create or replace function').replace('statement_timestamp()',`timestamptz '${date} 12:00Z'`))
const read=async()=>(await db.query('select public.december_activity_2026() as result')).rows[0].result
await at('2026-12-22')
await db.exec('set role anon')
await assert.rejects(read)
await db.exec("set role authenticated; set test.role='seller'")
await assert.rejects(read)
await db.exec("set test.role='admin'")
const report=await read()
assert.equal(report.days.length,22)
assert.equal(report.visitors,2)
assert.equal(report.opens,6)
assert.equal(report.viewers,1)
assert.equal(report.orders,1)
assert.equal(report.customers,1)
assert.equal(report.days[2].opens,null)
assert.equal(report.days.at(-1).viewers,null)
assert.equal(report.days.at(-1).orders,1)
await db.exec("reset role;insert into app_metrics.archive values('month','2026-12-01',2,6),('day','2026-12-21',1,3);delete from app_metrics.visits")
await at('2027-05-01')
const archived=await read()
assert.equal(archived.days.length,31)
assert.equal(archived.orders,2)
assert.equal(archived.visitors,2)
assert.equal(archived.days[10].opens,3)
await db.close()
console.log('OK diciembre: permisos, fecha de Caracas, deduplicación, días sin medición e histórico')
