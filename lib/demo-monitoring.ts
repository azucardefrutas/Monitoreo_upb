import { createHash } from 'node:crypto';
import { RequestError } from './hardware-protocol';
import { postgresPool, sourceMode } from './postgres-monitoring';
import { advance, type Simulation } from './simulator';

const zones = [
  {id:'demo-aula-01',label:'Estación Aula 01',location:'Aula 01',kind:'ambiental'},
  {id:'demo-aula-02',label:'Estación Aula 02',location:'Aula 02',kind:'ambiental'},
  {id:'demo-acceso',label:'Cruces del acceso principal',location:'Acceso principal',kind:'vehicular'},
] as const;
type DemoRow = {running:boolean; cursor_ms:string; generation:number};
type Action = 'observe' | 'start' | 'pause' | 'reset';

function eventId(generation: number, sensor: string, date: string) {
  const h = createHash('sha256').update([generation,sensor,date].join(':')).digest('hex').slice(0,32);
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
}

export async function updateDemo(action: Action = 'observe') {
  if (sourceMode() !== 'simulator') {
    if (action !== 'observe') throw new RequestError('El simulador está deshabilitado en el modo de hardware.',409);
    return {source:'hardware' as const, running:false};
  }
  const db = await postgresPool().connect();
  try {
    await db.query('BEGIN');
    const clock = Math.floor(Date.now() / 1000) * 1000;
    await db.query('INSERT INTO nexo_demo (id,running,cursor_ms,generation) VALUES (1,false,$1,0) ON CONFLICT DO NOTHING',[clock]);
    const state = (await db.query<DemoRow>('SELECT running,cursor_ms,generation FROM nexo_demo WHERE id=1 FOR UPDATE')).rows[0];
    let cursor = Number(state.cursor_ms);
    let generation = state.generation;
    let running = state.running;
    if (action === 'reset') {
      await db.query("DELETE FROM nexo_readings WHERE device_id IN ('demo-aula-01','demo-aula-02','demo-acceso')");
      running = false;
      cursor = clock;
      generation += 1;
    } else if (action === 'start') {
      if (!running) cursor = clock - 5000;
      running = true;
    } else if (action === 'pause') {
      running = false;
      cursor = clock;
    }
    if (running && clock - cursor >= 1000) {
      for (const zone of zones) {
        await db.query(`INSERT INTO nexo_devices (id,label,location,kind,enabled,token_hash)
          VALUES ($1,$2,$3,$4,false,repeat('0',64)) ON CONFLICT DO NOTHING`,
          [zone.id,zone.label,zone.location,zone.kind]);
      }
      const model: Simulation = {
        version:1, config:{running:true,scenario:'normal',co2Interval:5,threshold:1000},
        readings:[],nextId:1,lastTick:Math.max(clock - 15000, cursor - 8000),startedAt:cursor,entries:0,exits:0,seed:42,
      };
      advance(model, clock);
      const rows = model.readings.filter(reading => Date.parse(reading.timestamp) > cursor).map(reading => {
        const device = zones.find(zone => zone.location === reading.location)!;
        const metric = reading.variable === 'vehiculo' ? 'cruce' : reading.variable;
        return {
          device_id:device.id,event_id:eventId(generation,reading.sensorId,reading.timestamp),metric,
          location:device.location,value:metric === 'movimiento' ? reading.value === 1 : reading.value,
          measured_at:reading.timestamp,received_at:new Date().toISOString(),
        };
      });
      if (rows.length) await db.query(`
        INSERT INTO nexo_readings (device_id,event_id,metric,value,location,measured_at,received_at)
        SELECT device_id,event_id,metric,value,location,measured_at,received_at
        FROM jsonb_to_recordset($1::jsonb) AS x(
          device_id text,event_id uuid,metric text,value jsonb,location text,measured_at timestamptz,received_at timestamptz)
        ON CONFLICT DO NOTHING`,[JSON.stringify(rows)]);
      cursor = clock;
    }
    if (running !== state.running || cursor !== Number(state.cursor_ms) || generation !== state.generation) {
      await db.query('UPDATE nexo_demo SET running=$1,cursor_ms=$2,generation=$3 WHERE id=1',[running,cursor,generation]);
    }
    await db.query('COMMIT');
    return {source:'simulator' as const,running};
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
}
