import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const tmp = fs.mkdtempSync(path.resolve('artifacts', 'monitoring-test-'));
const origin = 'http://127.0.0.1:3115';
const password = 'local-test-' + randomUUID();
const next = path.resolve('node_modules/next/dist/bin/next');
const server = spawn(process.execPath, [next, 'start', '-H', '127.0.0.1', '-p', '3115'], {
    env:{...process.env, NEXO_SOURCE:'hardware', NEXO_DATABASE_URL:'', NEXO_DB_FILE:path.join(tmp,'test.sqlite'), NEXO_ADMIN_PASSWORD:password,
    NEXO_SESSION_SECRET:randomUUID(), NEXO_SUPABASE_URL:'', NEXO_SUPABASE_SECRET_KEY:'', VERCEL:''},
  stdio:['ignore','pipe','pipe'],
});
let logs = '';
server?.stdout.on('data', data => { logs += data; });
server?.stderr.on('data', data => { logs += data; });

async function api(url, method = 'GET', body, headers = {}) {
  return fetch(origin + url, { method, headers: {...headers, ...(body === undefined ? {} : {'Content-Type':'application/json'})},
    ...(body === undefined ? {} : {body:JSON.stringify(body)}), signal:AbortSignal.timeout(4000) });
}

async function ready() {
  for (let attempt = 0; attempt < 16; attempt++) {
    try { if ((await api('/api/monitoring')).ok) return; } catch {}
    if (server && server.exitCode !== null) break;
    await new Promise(resolve => setTimeout(resolve,500));
  }
  throw Error('El servidor de prueba no respondió. ' + logs);
}

const device = {id:'estacion-ensayo',label:'Estación de ensayo',location:'Banco de prueba',kind:'ambiental',enabled:true};
const packet = {deviceId:device.id,eventId:randomUUID(),source:'estacion-ambiental',values:{
  temperatura:24.8,humedad:61,co2:750,movimiento:true,corriente:1.8,
}};

try {
  await ready();
  assert.equal((await api('/api/admin/devices')).status,401);
  const initial = await (await api('/api/monitoring')).json();
  assert.deepEqual(initial.rows,[]);
  assert.equal((await api('/api/ingest','POST',packet)).status,401);
  assert.equal((await api('/api/admin/session','POST',{password:'no'}, {origin:'https://example.org'})).status,403);
  assert.equal((await api('/api/admin/session','POST',{username:'otro',password})).status,401);
  const login = await api('/api/admin/session','POST',{username:'antonio',password});
  assert.equal(login.status,200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.match(login.headers.get('set-cookie'),/HttpOnly/i);
  const auth = {cookie};
  const added = await api('/api/admin/devices','POST',device,auth);
  assert.equal(added.status,201);
  const {token} = await added.json();
  const sensor = {authorization:'Bearer ' + token};
  assert.equal((await api('/api/admin/devices','POST',device,auth)).status,409);
  const rejected = await api('/api/ingest','POST',{...packet,values:{temperatura:24.8,movimiento:1}},sensor);
  assert.equal(rejected.status,400);
  assert.deepEqual((await (await api('/api/monitoring')).json()).rows,[]);
  const inserted = await api('/api/ingest','POST',packet,sensor);
  assert.equal(inserted.status,201);
  assert.deepEqual(await inserted.json(),{inserted:5,duplicates:0});
  assert.deepEqual(await (await api('/api/ingest','POST',packet,sensor)).json(),{inserted:0,duplicates:5});
  const vehicle = {id:'cruce-ensayo',label:'Procesador de ensayo',location:'Banco de prueba',kind:'vehicular',enabled:true};
  const vehicleToken = (await (await api('/api/admin/devices','POST',vehicle,auth)).json()).token;
  const event = {deviceId:vehicle.id,eventId:randomUUID(),source:'procesador-vehicular',values:{cruce:'entrada'}};
  const vehicleAuth = {authorization:'Bearer ' + vehicleToken};
  assert.equal((await api('/api/ingest','POST',{...event,source:'estacion-ambiental'},vehicleAuth)).status,400);
  assert.equal((await api('/api/ingest','POST',event,vehicleAuth)).status,201);
  const history = await (await api('/api/monitoring?view=history&device=estacion-ensayo&metric=co2')).json();
  assert.equal(history.rows.length,1);
  assert.equal(history.rows[0].value,750);
  assert.ok(history.devices.every(d => !('token' in d || 'token_hash' in d)));
  const rotate = await api('/api/admin/devices','PATCH',{id:device.id,rotateToken:true},auth);
  assert.equal(rotate.status,200);
  const newToken = (await rotate.json()).token;
  assert.equal((await api('/api/ingest','POST',packet,sensor)).status,401);
  assert.equal((await api('/api/admin/devices','PATCH',{...device,enabled:false},auth)).status,200);
  assert.equal((await api('/api/ingest','POST',packet,{authorization:'Bearer ' + newToken})).status,401);

  const appChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const browser = await chromium.launch({executablePath:fs.existsSync(appChrome) ? appChrome : undefined});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:1070}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin);
    await page.getByText('750 ppm',{exact:true}).first().waitFor();
    await page.screenshot({path:'artifacts/nexo35-publica-ensayo.png',fullPage:true});
    await page.getByRole('heading',{name:'Banco de prueba',exact:true}).waitFor();
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.goto(origin + '/admin');
    await page.getByLabel('Usuario',{exact:true}).fill('antonio');
    await page.getByLabel('Contraseña').fill(password);
    await page.getByRole('button',{name:'Iniciar sesión'}).click();
    await page.getByText(device.label,{exact:true}).waitFor();
    await page.setViewportSize({width:1440,height:1000});
    await page.screenshot({path:'artifacts/nexo35-admin-ensayo.png',fullPage:true});
    await page.getByRole('button',{name:'Registrar dispositivo'}).click();
    await page.getByLabel('Identificador').fill('esp32-ui');
    await page.getByLabel('Nombre',{exact:true}).fill('Equipo de UI');
    await page.getByLabel('Ubicación',{exact:true}).fill('Ensayo UI');
    await page.getByRole('button',{name:'Guardar dispositivo'}).click();
    await page.getByText('Equipo registrado.',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Lecturas y reportes'}).click();
    await page.getByRole('button',{name:'Historial',exact:true}).click();
    await page.getByLabel('Variable',{exact:true}).selectOption('cruce');
    await page.locator('tbody').getByText('Entrada',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Cerrar sesión'}).click();
    await page.getByRole('button',{name:'Iniciar sesión'}).waitFor();
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
  console.log('PASS: login, inventario, ingestión autenticada, deduplicación, historial, revocación y vistas.');
} finally {
  if (server && server.exitCode === null) server.kill();
}
