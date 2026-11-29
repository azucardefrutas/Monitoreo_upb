export type Metric = 'temperatura'|'humedad'|'co2'|'movimiento'|'corriente'|'vehiculo';
export type Reading = {id:number;sensorId:string;location:string;variable:Metric;value:number|string;unit:string;timestamp:string};
export type Sensor = {id:string;location:string;variable:Metric;model:string;unit:string};
export type Config = {running:boolean;scenario:'normal'|'ocupado'|'ventilacion';co2Interval:number;threshold:number};
export type Simulation = {version:1;config:Config;readings:Reading[];nextId:number;lastTick:number;startedAt:number;entries:number;exits:number;seed:number};
export const sensors:Sensor[] = ['Aula 01','Aula 02'].flatMap((location,i)=>[
 {id:`TEMP-0${i+1}`,location,variable:'temperatura' as Metric,model:'Sensirion SHT33-DIS',unit:'°C'},
 {id:`HUM-0${i+1}`,location,variable:'humedad' as Metric,model:'Sensirion SHT33-DIS',unit:'% HR'},
 {id:`CO2-0${i+1}`,location,variable:'co2' as Metric,model:'Sensirion SCD41',unit:'ppm'},
 {id:`PIR-0${i+1}`,location,variable:'movimiento' as Metric,model:'Panasonic EKMB1101111',unit:''},
 {id:`AMP-0${i+1}`,location,variable:'corriente' as Metric,model:'Allegro ACS712 · ±20 A',unit:'A'},
]).concat([{id:'CAM-01',location:'Acceso principal',variable:'vehiculo',model:'ESP32-CAM · OV2640',unit:''}]);
function random(s:Simulation){s.seed=(Math.imul(s.seed,1664525)+1013904223)>>>0;return s.seed/4294967296;}
export function createSimulation(now=Date.now()):Simulation {
 const s:Simulation={version:1,config:{running:true,scenario:'normal',co2Interval:5,threshold:1000},readings:[],nextId:1,lastTick:now-60000,startedAt:now,entries:0,exits:0,seed:42};
 advance(s,now);return s;
}
export function advance(s:Simulation,now=Date.now()){
 if(!s.config.running){s.lastTick=now;return s;}
 const start=Math.max(s.lastTick,now-60000);
 for(let t=start+1000;t<=now;t+=1000){
  for(const sensor of sensors){
   const last=s.readings.findLast(r=>r.sensorId===sensor.id);
   const interval=sensor.variable==='co2'?s.config.co2Interval*1000:sensor.variable==='vehiculo'?6000:2000;
   if(last&&t-Date.parse(last.timestamp)<interval)continue;
   const r=random(s), occupied=s.config.scenario==='ocupado',vent=s.config.scenario==='ventilacion';
   let value:number|string=0;
   switch(sensor.variable){
    case 'temperatura':value=+(25.2+(occupied?3.5:vent?-1.8:0)+Math.sin(t/22000)*.8+r*.6).toFixed(1);break;
    case 'humedad':value=+(56+(occupied?8:vent?-6:0)+Math.sin(t/25000)*3+r*2).toFixed(1);break;
    case 'co2':value=Math.round((occupied?1260:vent?470:680)+Math.sin(t/20000)*60+r*45);break;
    case 'movimiento':value=r>(occupied?.12:.65)?1:0;break;
    case 'corriente':value=+((occupied?6.2:vent?2.1:3.4)+r*.8).toFixed(2);break;
    case 'vehiculo':value=r>.36?'entrada':'salida';if(value==='entrada')s.entries++;else s.exits++;break;
   }
   s.readings.push({id:s.nextId++,sensorId:sensor.id,location:sensor.location,variable:sensor.variable,value,unit:sensor.unit,timestamp:new Date(t).toISOString()});
  }
  s.lastTick=t;
 }
 s.readings=s.readings.slice(-5000);return s;
}
