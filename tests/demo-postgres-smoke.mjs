import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { chromium } from 'playwright';

const database = process.env.NEXO_TEST_DATABASE_URL;
if (!database || !/^\/nexo_test_[a-z0-9_]+$/.test(new URL(database).pathname)) {
  throw Error('Usa una base aislada cuyo nombre comience por nexo_test_.');
}

const pool = new Pool({connectionString:database});
const next = path.resolve('node_modules/next/dist/bin/next');
const password = 'postgres-demo-' + randomUUID();
const origin = 'http://127.0.0.1:3116';
const server = spawn(process.execPath,[next,'start','-H','127.0.0.1','-p','3116'],{
  env:{...process.env,NEXO_SOURCE:'simulator',NEXO_DATABASE_URL:database,
    NEXO_ADMIN_PASSWORD:password,NEXO_LOCAL_DEMO_PASSWORD:'123456789',NEXO_SESSION_SECRET:randomUUID(),VERCEL:''},
  stdio:['ignore','pipe','pipe'],
});
let logs = '';
server.stdout.on('data', data => { logs += data; });
server.stderr.on('data', data => { logs += data; });

async function api(route, options = {}) {
  return fetch(origin + route, {...options,signal:AbortSignal.timeout(5000)});
}
async function ready() {
  for (let i=0; i<20; i++) {
    try {if ((await api('/api/monitoring')).ok) return;} catch {}
    if (server.exitCode !== null) break;
    await new Promise(resolve => setTimeout(resolve,500));
  }
  throw Error('El servidor no respondió. ' + logs);
}
const count = async () => Number((await pool.query("SELECT count(*) FROM nexo_readings WHERE device_id LIKE 'demo-%'")).rows[0].count);

try {
  await pool.query(fs.readFileSync('database/001_nexo_monitoring.sql','utf8'));
  assert.equal(await count(),0,'La base de prueba debe estar vacía al empezar.');
  await ready();
  assert.equal((await api('/api/admin/simulator')).status,401);
  assert.deepEqual((await (await api('/api/monitoring')).json()).rows,[]);
  for (const username of ['fabian','irola','antonio','nelson','edward']) {
    const signed = await api('/api/admin/session',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({username,password:'123456789'})});
    assert.equal(signed.status,200,username);
    assert.ok(signed.headers.get('set-cookie').startsWith('nexo_admin=' + username + '.'));
  }
  const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const browser = await chromium.launch({executablePath:fs.existsSync(chrome) ? chrome : undefined});
  try {
    const admin = await browser.newPage({viewport:{width:1440,height:1030}});
    const errors = [];
    admin.on('pageerror', error => errors.push(error.message));
    await admin.goto(origin + '/admin');
    await admin.getByRole('heading',{name:'Inicio de sesión'}).waitFor();
    await admin.screenshot({path:'artifacts/nexo36-login.png',fullPage:true});
    await admin.getByLabel('Usuario',{exact:true}).fill('antonio');
    await admin.getByLabel('Contraseña').fill('123456789');
    await admin.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
    await admin.getByRole('button',{name:'Iniciar simulador'}).click();
    await admin.getByRole('button',{name:'Lecturas y reportes'}).click();
    await admin.getByText('Recibiendo datos',{exact:true}).waitFor();
    await admin.screenshot({path:'artifacts/nexo36-admin.png',fullPage:true});
    assert.ok(await count() > 0);
    await admin.getByRole('button',{name:'Historial',exact:true}).click();
    await admin.getByLabel('Variable',{exact:true}).selectOption('co2');
    await admin.locator('tbody tr').first().waitFor();
    assert.ok((await admin.locator('tbody tr').allTextContents()).every(t => t.includes('Dióxido de carbono') || t.includes('CO₂')));
    await admin.screenshot({path:'artifacts/nexo36-historial.png',fullPage:true});
    const dl = admin.waitForEvent('download');
    await admin.getByRole('button',{name:'CSV de la página'}).click();
    assert.equal((await dl).suggestedFilename(),'nexo-lecturas.csv');

    const view = await browser.newPage({viewport:{width:1440,height:900}});
    view.on('pageerror', error => errors.push(error.message));
    await view.goto(origin);
    await view.getByRole('heading',{name:'Aula 01'}).waitFor();
    await view.getByRole('heading',{name:'Acceso principal'}).waitFor();
    await view.getByText(/Subió|Bajó/).first().waitFor();
    assert.equal(await view.getByRole('button',{name:'Historial',exact:true}).count(),0);
    await view.screenshot({path:'artifacts/nexo37-web.png',fullPage:true});
    await view.setViewportSize({width:390,height:844});
    assert.ok(await view.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await view.screenshot({path:'artifacts/nexo37-movil.png',fullPage:true});

    await admin.getByRole('button',{name:'Pausar',exact:true}).click();
    await admin.getByText('En pausa · PostgreSQL',{exact:true}).waitFor();
    const paused = await count();
    await api('/api/monitoring');
    await new Promise(resolve => setTimeout(resolve,1200));
    await api('/api/monitoring');
    assert.equal(await count(),paused);
    const invalid = await api('/api/ingest',{method:'POST'});
    assert.equal(invalid.status,409);
    const sql = await pool.query("SELECT metric, count(*)::int AS lecturas FROM nexo_readings WHERE device_id LIKE 'demo-%' GROUP BY metric ORDER BY metric");
    fs.writeFileSync('artifacts/nexo36-resultado-postgresql.json',JSON.stringify({total:paused,porVariable:sql.rows},null,2));
    admin.once('dialog', dialog => dialog.accept());
    await admin.getByRole('button',{name:'Reiniciar demostración'}).click();
    await admin.getByText('Esperando lecturas',{exact:true}).waitFor();
    assert.equal(await count(),0);
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
  console.log('PASS: PostgreSQL, login, lectura en tiempo real, historial, CSV, pausa, reinicio y vista pública móvil.');
} finally {
  if (server.exitCode === null) server.kill();
  await pool.end();
}
