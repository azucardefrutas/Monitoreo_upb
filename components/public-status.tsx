'use client';

import { useEffect, useState } from 'react';
import { Activity, ArrowDownLeft, ArrowUpRight, Droplets, Radio, Thermometer, Video, Wind, Zap } from './icons';
import { formatValue, measurements, metricKeys, type Device, type Metric, type Reading } from '@/lib/monitoring';

type Snapshot = { devices:Device[]; rows:Reading[]; updatedAt:string; source:'simulator'|'hardware'; running:boolean };
const icons = {temperatura:Thermometer,humedad:Droplets,co2:Wind,movimiento:Activity,corriente:Zap,cruce:Video};
const dateFormat = new Intl.DateTimeFormat('es-MX', {dateStyle:'full',timeStyle:'short',timeZone:'America/Cancun'});

export default function PublicStatus() {
  const [state,setState] = useState<Snapshot|null>(null);
  const [problem,setProblem] = useState(false);
  const [time,setTime] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    setTime(dateFormat.format(new Date()));
    async function poll() {
      try {
        const response = await fetch('/api/monitoring?limit=100',{signal:abort.signal,cache:'no-store'});
        if (!response.ok) throw new Error();
        const next = await response.json() as Snapshot;
        if (abort.signal.aborted) return;
        setState(next);
        setTime(dateFormat.format(new Date(next.updatedAt)));
        setProblem(false);
      } catch {
        if (!abort.signal.aborted) setProblem(true);
      } finally {
        if (!abort.signal.aborted) timer = setTimeout(poll,5000);
      }
    }
    void poll();
    return () => {abort.abort();clearTimeout(timer);};
  },[]);

  const zones = new Map<string,Device[]>();
  for (const device of state?.devices ?? []) {
    zones.set(device.location,[...(zones.get(device.location) ?? []),device]);
  }
  // Keep recent data attached to its original zone if an administrator moved a device.
  for (const row of state?.rows ?? []) if (!zones.has(row.location)) zones.set(row.location,[]);
  return <>
    <div className="public-dateline">
      <span><Radio size={15}/> {problem ? 'Actualización interrumpida' : state?.source === 'simulator' ? 'Modo demostración' : 'Monitoreo del campus'}</span>
      {time && <time dateTime={state?.updatedAt}>{time} · Cancún</time>}
    </div>
    {problem && <p className="monitor-notice error" role="alert">No se pudo actualizar. Las lecturas disponibles se muestran abajo.</p>}
    {state?.source === 'simulator' && <p className="monitor-notice demo-label">{state.running ? 'Los valores de esta demostración son simulados.' : 'Simulación en pausa. Se muestran los últimos datos de demostración.'}</p>}
    <div className="zone-grid" aria-label="Zonas de monitoreo">
      {Array.from(zones).map(([zone,devices]) => {
        const rows = state?.rows.filter(r => r.location === zone) ?? [];
        const ambient = devices.some(d => d.kind === 'ambiental') || rows.some(r => r.metric !== 'cruce');
        const vehicle = devices.some(d => d.kind === 'vehicular') || rows.some(r => r.metric === 'cruce');
        const keys = metricKeys.filter(m => m === 'cruce' ? vehicle : ambient);
        return <section className="monitor-card zone-card" key={zone}>
          <div className="monitor-card-head"><div><h2>{zone}</h2><p>{ambient && vehicle ? 'Ambiente y acceso' : ambient ? 'Condiciones del aula' : 'Cruces registrados'}</p></div>{ambient ? <Activity size={22}/> : <Video size={22}/>}</div>
          <div className="zone-values">
            {keys.map(metric => <ZoneValue key={metric} metric={metric} rows={rows}/>)}
          </div>
        </section>;
      })}
    </div>
    {!zones.size && <section className="monitor-card monitor-empty chart-empty"><Activity size={31}/>
      <h2>{state ? 'Esperando las primeras lecturas' : 'Consultando el monitoreo'}</h2>
      <p>Las zonas aparecerán cuando los equipos estén disponibles.</p>
    </section>}
  </>;
}

function ZoneValue({metric,rows}: {metric:Metric;rows:Reading[]}) {
  const current = rows.find(r => r.metric === metric);
  const previous = current && rows.find(r => r.metric === metric && r.device_id === current.device_id && r.event_id !== current.event_id);
  const delta = current && previous && typeof current.value === 'number' && typeof previous.value === 'number'
    ? Math.round((current.value - previous.value) * 100) / 100 : undefined;
  const Icon = icons[metric];
  const text = delta === undefined ? null : delta === 0 ? 'Sin cambio' :
    (delta > 0 ? 'Subió ' : 'Bajó ') + formatValue(metric, Math.abs(delta));
  const label = metric === 'co2' ? 'CO₂ en el aire' : metric === 'cruce' ? 'Último cruce' : measurements[metric].label;
  return <div className="zone-measure">
    <span className="zone-icon"><Icon size={19}/></span><div>
      <div className="zone-metric-name">{label}</div>
      <strong>{current ? formatValue(metric,current.value) : 'Sin datos'}</strong>
      {text && <small className="trend-change">{delta !== 0 && (delta! > 0 ? <ArrowUpRight size={13}/> : <ArrowDownLeft size={13}/>)}{text}</small>}
      {current && metric === 'cruce' && <small>Último movimiento registrado</small>}
    </div>
  </div>;
}
