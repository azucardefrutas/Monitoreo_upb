'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { Activity, ArrowDownToLine, ChevronLeft, ChevronRight, Clock, Cpu, Droplets, Radio, Search, Thermometer, Video, Wind, Zap } from './icons';
import { formatValue, measurements, metricKeys, timestamp, type Device, type Metric, type Reading } from '@/lib/monitoring';

type Snapshot = { devices:Device[]; rows:Reading[]; latest:Reading[]; hasMore:boolean; updatedAt:string };
const icons = {temperatura:Thermometer, humedad:Droplets, co2:Wind, movimiento:Activity, corriente:Zap, cruce:Video};
const historySize = 25;

export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {...init, cache:'no-store'});
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'No se pudo completar la solicitud.');
  return body as T;
}

export default function LiveMonitor({initialView = 'live'}: {initialView?:'live'|'history'}) {
  const [view, setView] = useState(initialView);
  const [device, setDevice] = useState('');
  const [metric, setMetric] = useState<Metric>('temperatura');
  const [historyMetric, setHistoryMetric] = useState('');
  const [range, setRange] = useState({from:'', until:''});
  const [page, setPage] = useState(0);
  const [data, setData] = useState<Snapshot|null>(null);
  const [pending, setPending] = useState(true);
  const [error, setError] = useState('');
  const limit = view === 'live' ? '95' : String(historySize);
  const params = new URLSearchParams({view, limit});
  if (device) params.set('device', device);
  if (view === 'history') {
    params.set('offset', String(page * historySize));
    if (historyMetric) params.set('metric', historyMetric);
    if (range.from) params.set('from', range.from);
    if (range.until) params.set('until', range.until);
  }
  const query = params.toString();

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    setPending(true);
    async function update() {
      try {
        const result = await fetchJson<Snapshot>('/api/monitoring?' + query, {signal:controller.signal});
        if (controller.signal.aborted) return;
        setData(result);
        setError('');
      } catch (problem) {
        if (controller.signal.aborted) return;
        setError(problem instanceof Error ? problem.message : 'Error al consultar el monitoreo.');
      } finally {
        if (!controller.signal.aborted) {
          setPending(false);
          if (query.startsWith('view=live')) timer = setTimeout(update, 5000);
        }
      }
    }
    void update();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [query]);

  const names = new Map(data?.devices.map(d => [d.id, d]));
  const latest = new Map(data?.latest.map(r => [r.metric, r]));
  const newest = data?.latest.reduce<Reading|undefined>((a,b) => !a || a.received_at < b.received_at ? b : a, undefined);
  const status = error ? 'Conexión interrumpida' :
    !data ? 'Conectando' :
    !newest ? 'Esperando lecturas' :
    Date.parse(data.updatedAt) - Date.parse(newest.received_at) > 120_000 ? 'Sin lecturas recientes' : 'Recibiendo datos';

  function changeView(next:'live'|'history') { setView(next); setPage(0); }

  function download() {
    const cell = (input: string | number | boolean) => {
      let value = String(input);
      if (typeof input === 'string' && /^[=+\-@\t\r]/.test(value)) value = "'" + value;
      return '"' + value.replaceAll('"','""') + '"';
    };
    const lines = [['dispositivo','ubicacion','variable','valor','unidad','medido_utc','recibido_utc'],
      ...(data?.rows ?? []).map(row => [row.device_id,row.location,row.metric,row.value,
        measurements[row.metric].unit,row.measured_at,row.received_at])];
    const url = URL.createObjectURL(new Blob(['\uFEFF' + lines.map(r => r.map(cell).join(',')).join('\r\n')], {type:'text/csv;charset=utf-8;'}));
    const download = document.createElement('a');
    download.href = url;
    download.download = 'nexo-lecturas.csv';
    download.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <>
    <div className="monitor-tools">
      <div className="view-tabs" aria-label="Vista de monitoreo">
        <button aria-pressed={view === 'live'} onClick={() => changeView('live')}><Radio size={16}/> En vivo</button>
        <button aria-pressed={view === 'history'} onClick={() => changeView('history')}><Clock size={16}/> Historial</button>
      </div>
      <label className="scope-select"><Cpu size={15}/><span>Dispositivo</span><select aria-label="Dispositivo" value={device} onChange={e => {setDevice(e.target.value); setPage(0);}}>
        <option value="">Todos los dispositivos</option>
        {data?.devices.map(d => <option key={d.id} value={d.id}>{d.label} · {d.location}</option>)}
      </select></label>
    </div>

    {error && <p role="alert" className="monitor-notice error">{error} {data && 'Se muestran las últimas lecturas recibidas.'}</p>}
    {view === 'live' ? <>
      <div className="telemetry-status"><span className={'signal ' + (status === 'Recibiendo datos' ? 'active' : '')}/><strong>{status}</strong>
        <span>{newest ? 'Última recepción ' + timestamp(newest.received_at,true) : 'Las lecturas aparecerán cuando se conecten los equipos.'}</span>
      </div>
      <div className="monitor-metrics">
        {metricKeys.map(key => {
          const def = measurements[key];
          const Icon = icons[key];
          const reading = latest.get(key);
          return <button type="button" key={key} className="monitor-metric" aria-pressed={metric === key}
            onClick={() => setMetric(key)} style={{'--metric-color':def.color} as CSSProperties}>
            <span className="metric-icon"><Icon size={20}/></span>
            <span className="metric-name">{def.label}</span>
            <strong>{reading ? formatValue(key,reading.value) : '—'}</strong>
            <small>{reading ? reading.location : 'Sin lecturas'}</small>
          </button>;
        })}
      </div>
      <div className="monitor-card monitoring-chart">
        <div className="monitor-card-head"><div><h2>Actividad reciente</h2><p>{measurements[metric].label} · hora de Cancún</p></div><Activity size={21}/></div>
        <Trend rows={data?.rows ?? []} metric={metric} names={names}/>
      </div>
      <ReadingTable rows={data?.rows.slice(0,6) ?? []} names={names} pending={pending} title="Últimas lecturas"/>
    </> : <>
      <form className="monitor-card history-filters" onSubmit={event => { event.preventDefault(); }}>
        <label>Variable<select aria-label="Variable" value={historyMetric} onChange={e => {setHistoryMetric(e.target.value);setPage(0);}}>
          <option value="">Todas las variables</option>
          {metricKeys.map(key => <option key={key} value={key}>{measurements[key].label}</option>)}
        </select></label>
        <label>Desde<input type="date" value={range.from} max={range.until || undefined} onChange={e => {setRange({...range,from:e.target.value});setPage(0);}}/></label>
        <label>Hasta<input type="date" value={range.until} min={range.from || undefined} onChange={e => {setRange({...range,until:e.target.value});setPage(0);}}/></label>
        <button type="button" className="small-button" onClick={() => {setRange({from:'',until:''});setHistoryMetric('');setDevice('');setPage(0);}}>Limpiar</button>
        <button type="button" className="small-button" onClick={download} disabled={pending || !!error || !data?.rows.length}><ArrowDownToLine size={16}/> CSV de la página</button>
      </form>
      <ReadingTable rows={data?.rows ?? []} names={names} pending={pending} title="Historial de lecturas"/>
      <div className="pager">
        <button className="small-button" disabled={pending || page === 0} onClick={() => setPage(page - 1)}><ChevronLeft size={16}/> Anterior</button>
        <span>Página {page + 1}</span>
        <button className="small-button" disabled={pending || !data?.hasMore} onClick={() => setPage(page + 1)}>Siguiente <ChevronRight size={16}/></button>
      </div>
    </>}
  </>;
}

function ReadingTable({rows, names, pending, title}: {rows:Reading[];names:Map<string,Device>;pending:boolean;title:string}) {
  return <section className="monitor-card">
    <div className="monitor-card-head"><div><h2>{title}</h2><p>Fecha y hora de medición en Cancún</p></div><Clock size={20}/></div>
    {pending ? <div className="monitor-empty">Consultando lecturas…</div> : rows.length ? <div className="monitor-table-wrap"><table className="monitor-table">
      <thead><tr><th>Dispositivo</th><th>Ubicación</th><th>Variable</th><th>Valor</th><th>Fecha y hora</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.device_id + r.event_id + r.metric}>
        <td>{names.get(r.device_id)?.label ?? r.device_id}</td><td>{r.location}</td>
        <td>{measurements[r.metric].label}</td><td><strong>{formatValue(r.metric,r.value)}</strong></td>
        <td>{timestamp(r.measured_at,true)}</td>
      </tr>)}</tbody>
    </table></div> : <div className="monitor-empty"><Search size={22}/><span>Sin lecturas para esta selección.</span></div>}
  </section>;
}

function Trend({rows, metric, names}: {rows:Reading[];metric:Metric;names:Map<string,Device>}) {
  const selected = rows.filter(r => r.metric === metric).reverse();
  if (!selected.length) return <div className="monitor-empty chart-empty"><Activity size={30}/><strong>Aún no hay datos para graficar</strong><span>La actividad se actualizará al recibir lecturas.</span></div>;
  if (metric === 'cruce' || metric === 'movimiento') {
    return <div className="event-list">{selected.slice(-6).reverse().map(r =>
      <div key={r.device_id + r.event_id}><span>{names.get(r.device_id)?.label ?? r.device_id}</span>
        <strong>{formatValue(metric,r.value)}</strong><time>{timestamp(r.measured_at)}</time></div>)}</div>;
  }

  const groups = Map.groupBy(selected,r => r.device_id);
  const values = selected.map(r => Number(r.value));
  const min = Math.min(...values), max = Math.max(...values);
  const low = min === max ? min - 1 : min;
  const high = min === max ? max + 1 : max;
  const start = Date.parse(selected[0].measured_at);
  const end = Date.parse(selected[selected.length - 1].measured_at);
  const color = (i: number) => [measurements[metric].color,'#267d80','#bf6b14','#a43c79','#305398'][i % 5];
  const plot = (row: Reading) => {
    const x = start === end ? 350 : 57 + 623 * (Date.parse(row.measured_at) - start) / (end - start);
    const y = 18 + 135 * (high - Number(row.value)) / (high - low);
    return [x,y];
  };
  return <div className="live-trend">
    <svg role="img" aria-label={'Gráfica reciente de ' + measurements[metric].label} viewBox="0 0 700 180">
      {[0,1,2,3].map(i => <g key={i}><line x1="55" x2="680" y1={18+i*45} y2={18+i*45} stroke="#dedfeb"/>
        <text x="47" y={22+i*45} textAnchor="end">{Number((high-i*(high-low)/3).toFixed(1))}</text></g>)}
      {Array.from(groups).map(([id, points],i) => <g key={id}>
        <polyline points={points.map(p => plot(p).join(',')).join(' ')} fill="none" stroke={color(i)} strokeWidth="2.5"/>
        {points.map(p => { const [x,y]=plot(p); return <circle key={p.event_id} cx={x} cy={y} r="3" fill={color(i)}/>; })}
      </g>)}
      <text x="57" y="174">{timestamp(selected[0].measured_at)}</text>
      {start !== end && <text x="680" y="174" textAnchor="end">{timestamp(selected[selected.length-1].measured_at)}</text>}
    </svg>
    <div className="trend-legend">{Array.from(groups.keys()).map((id,i) => <span key={id}><i style={{background:color(i)}}/>{names.get(id)?.label ?? id}</span>)}</div>
  </div>;
}
