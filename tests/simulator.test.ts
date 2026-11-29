import {test} from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore Node supports direct TypeScript imports for this test runner.
import {advance,createSimulation,sensors} from '../lib/simulator.ts';
test('11 channels generate valid values and respect the five-second CO2 interval',()=>{
 const s=createSimulation(1800000000000);assert.equal(sensors.length,11);
 for(const sensor of sensors){const rows=s.readings.filter(r=>r.sensorId===sensor.id);assert.ok(rows.length);if(sensor.variable==='co2'){for(let i=1;i<rows.length;i++)assert.ok(Date.parse(rows[i].timestamp)-Date.parse(rows[i-1].timestamp)>=5000);}}
 assert.ok(s.readings.filter(r=>r.variable==='humedad').every(r=>Number(r.value)>=0&&Number(r.value)<=100));
 assert.equal(s.entries+s.exits,s.readings.filter(r=>r.variable==='vehiculo').length);
});
test('pause stops readings, resumes without backfilling, and retains bounded history',()=>{
 const s=createSimulation(1800000000000),count=s.nextId;s.config.running=false;advance(s,1800000030000);assert.equal(s.nextId,count);
 s.config.running=true;advance(s,1800000032000);assert.ok(s.nextId>count);assert.ok(s.nextId-count<=11);
 for(let i=1;i<30;i++)advance(s,1800000032000+i*60000);assert.ok(s.readings.length<=5000);
});
test('occupied scenario raises CO2 above the demo threshold',()=>{
 const s=createSimulation(1800000000000);s.config.scenario='ocupado';advance(s,1800000006000);assert.ok(Number(s.readings.findLast(r=>r.variable==='co2')?.value)>s.config.threshold);
});
