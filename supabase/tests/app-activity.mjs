import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const db = new PGlite()
await db.exec(`
create role anon; create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
create function public.admin_panel_role() returns text language sql as $$select current_setting('test.role',true)$$;
create schema cron;
create function cron.schedule(text,text,text) returns int language sql as $$select 1$$;
set timezone='America/Caracas';
`)
await db.exec(readFileSync(process.argv[2],'utf8').trim())
const query=async s=>(await db.query(s)).rows[0]
const report=async()=> (await query('select app_activity_report() as r')).r
await db.exec("set role anon")
await assert.rejects(report)
await assert.rejects(()=>query('select * from app_metrics.visits'))
await assert.rejects(()=>query("select record_app_open('android',null)"))
await db.exec("select record_app_open('android','11111111-1111-4111-8111-111111111111'); set role authenticated; set test.role='manager'; set test.uid='22222222-2222-4222-8222-222222222222';")
await assert.rejects(report)
await assert.rejects(()=>query("select manage_app_activity('reset','REINICIAR')"))
await db.exec("select record_app_open('ios',null);select record_app_open('android',null); set test.role='admin'")
const r=await report()
assert.equal(r.overview.today,2)
assert.deepEqual(r.totals,{visitors:2,accounts:1,guests:1,android:2,ios:1})
assert.equal(r.hours.reduce((a,b)=>a+b),3)
assert.equal(r.days.length,7)
await assert.rejects(()=>query("select app_activity_report(current_date-90,current_date)"))
await assert.rejects(()=>query("select manage_app_activity('reset','bad')"))
await db.exec(`reset role;
insert into app_metrics.visits select current_date-1,visitor,guest,1,0 from app_metrics.visits;
insert into app_metrics.visits select (date_trunc('month',current_date)-interval '5 month')::date+i, visitor,guest,2,0 from app_metrics.visits cross join generate_series(1,2) i where day=current_date;
insert into app_metrics.visits select current_date-400,visitor,guest,1,0 from app_metrics.visits where day=current_date;
set role authenticated;
select manage_app_activity('compact');select manage_app_activity('compact');`)
const after=await report()
assert.equal(after.totals.visitors,2)
assert.equal(after.archive.filter(a=>a.period==='day').length,3)
assert.ok(after.archive.some(a=>a.period==='month'&&a.visitors===2&&a.opens===8))
await db.exec("reset role")
assert.equal((await query('select count(*) n from app_metrics.visits')).n,4)
await db.exec("set role authenticated;select manage_app_activity('reset','REINICIAR')")
assert.equal((await report()).totals.visitors,0)
assert.equal((await report()).archive.length,0)
console.log('OK SQL, permisos, aperturas, únicos, fechas, retención, archivo y reinicio')
await db.close()
