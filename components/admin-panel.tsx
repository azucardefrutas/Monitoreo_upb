'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Activity, Cpu, KeyRound, Plus, Shield } from './icons';
import LiveMonitor, { fetchJson } from './live-monitor';
import { currentReadingLabels, timestamp, type Device } from '@/lib/monitoring';

type InventoryDevice = Device & {lastSeen:string|null};
const empty: Device = { id:'', label:'', location:'', kind:'ambiental', enabled:true };
const json = { 'Content-Type':'application/json' };

export default function AdminPanel({user, configured, demo}: {user:string|null;configured:boolean;demo:boolean}) {
  const router = useRouter();
  const authenticated = user !== null;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [inventory, setInventory] = useState<InventoryDevice[]>([]);
  const [tab, setTab] = useState<'devices'|'readings'>('devices');
  const [editor, setEditor] = useState<{isNew:boolean; device:Device}|null>(null);
  const [token, setToken] = useState<{id:string; value:string}|null>(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [running, setRunning] = useState<boolean|null>(null);
  const [readingRevision, setReadingRevision] = useState(0);

  const loadInventory = useCallback(async (signal?: AbortSignal) => {
    const response = await fetchJson<{devices:InventoryDevice[]}>('/api/admin/devices', {signal});
    if (!signal?.aborted) {setInventory(response.devices);setLoaded(true);}
  }, []);

  useEffect(() => {
    if (!authenticated || tab !== 'devices') return;
    const controller = new AbortController();
    loadInventory(controller.signal).catch(reason => {
      if (!controller.signal.aborted) setError(reason.message);
    });
    return () => controller.abort();
  }, [authenticated, tab, loadInventory]);

  useEffect(() => {
    if (!authenticated || !demo) return;
    const controller = new AbortController();
    fetchJson<{running:boolean}>('/api/admin/simulator',{signal:controller.signal})
      .then(result => { if (!controller.signal.aborted) setRunning(result.running); })
      .catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [authenticated,demo]);

  async function perform(work: () => Promise<void>) {
    setBusy(true); setError(''); setFeedback('');
    try { await work(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo completar la solicitud.'); }
    finally { setBusy(false); }
  }

  function signIn(event: FormEvent) {
    event.preventDefault();
    void perform(async () => {
      await fetchJson('/api/admin/session', {method:'POST',headers:json,body:JSON.stringify({username,password})});
      setPassword('');
      router.refresh();
    });
  }

  function signOut() {
    void perform(async () => {
      await fetchJson('/api/admin/session', {method:'DELETE'});
      setToken(null);setEditor(null);setInventory([]);setLoaded(false);setTab('devices');
      router.refresh();
    });
  }

  function simulator(action:'start'|'pause'|'reset') {
    if (action === 'reset' && !window.confirm('Se eliminarán solo las lecturas de demostración. ¿Reiniciar la prueba?')) return;
    void perform(async () => {
      const result = await fetchJson<{running:boolean}>('/api/admin/simulator',{
        method:'POST',headers:json,body:JSON.stringify({action}),
      });
      setRunning(result.running);
      setReadingRevision(revision => revision + 1);
      if (tab === 'devices') await loadInventory();
    });
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!editor) return;
    const {device, isNew} = editor;
    void perform(async () => {
      const response = await fetchJson<{token?:string}>('/api/admin/devices', {
        method:isNew ? 'POST' : 'PATCH',headers:json,body:JSON.stringify(device),
      });
      if (response.token) setToken({id:device.id,value:response.token});
      setEditor(null);
      setFeedback(isNew ? 'Equipo registrado.' : 'Cambios guardados.');
      await loadInventory();
    });
  }

  function rotate(id: string) {
    if (!window.confirm('La clave anterior dejará de funcionar. ¿Generar una nueva clave para este equipo?')) return;
    void perform(async () => {
      const response = await fetchJson<{token:string}>('/api/admin/devices', {
        method:'PATCH',headers:json,body:JSON.stringify({id,rotateToken:true}),
      });
      setToken({id,value:response.token});
      setFeedback('Clave renovada.');
    });
  }

  function editFields(fields: Partial<Device>) {
    setEditor(current => current ? {...current,device:{...current.device,...fields}} : current);
  }

  if (!authenticated) return <section className="monitor-card login-card">
    <div className="monitor-card-head"><div><h2>Inicio de sesión</h2><p>Acceso para la persona responsable del monitoreo.</p></div><Shield size={22}/></div>
    {!configured && <p className="monitor-notice">Configura las credenciales de administración del servidor para habilitar el acceso.</p>}
    <form onSubmit={signIn}>
      <label>Usuario<input autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={e => setUsername(e.target.value)} required/></label>
      <label>Contraseña<input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required/></label>
      {error && <p role="alert" className="monitor-notice error">{error}</p>}
      <button className="primary-button" disabled={!configured || busy || !username.trim() || !password} type="submit">{busy ? 'Comprobando…' : 'Iniciar sesión'}</button>
    </form>
  </section>;

  return <>
    <div className="monitor-tools">
      <div className="view-tabs" aria-label="Módulos administrativos">
        <button aria-pressed={tab === 'devices'} onClick={() => setTab('devices')}><Cpu size={16}/> Dispositivos</button>
        <button aria-pressed={tab === 'readings'} onClick={() => setTab('readings')}><Activity size={16}/> Lecturas y reportes</button>
      </div>
      <div className="form-actions"><span>Sesión de <strong>{user}</strong></span><button className="small-button" disabled={busy} onClick={signOut}>Cerrar sesión</button></div>
    </div>
    {error && <p role="alert" className="monitor-notice error">{error}</p>}
    {feedback && <p role="status" className="monitor-notice">{feedback}</p>}
    {demo && <section className="monitor-card simulator-control">
      <div><h2>Simulador local</h2><p>{running === null ? 'Consultando estado…' : running ? 'En ejecución · PostgreSQL' : 'En pausa · PostgreSQL'}</p></div>
      <div className="form-actions">
        <button className="primary-button" disabled={busy || running === null} onClick={() => simulator(running ? 'pause' : 'start')}>{running ? 'Pausar' : 'Iniciar simulador'}</button>
        <button className="small-button" disabled={busy || running === null} onClick={() => simulator('reset')}>Reiniciar demostración</button>
      </div>
    </section>}
    {tab === 'readings' ? <LiveMonitor key={readingRevision}/> : <>
      {token && <section className="monitor-card token-card">
        <div className="monitor-card-head"><div><h2>Clave de {token.id}</h2><p>Cópiala para configurar el equipo. Esta clave solo se muestra una vez.</p></div><KeyRound size={22}/></div>
        <label>Clave del dispositivo<input readOnly value={token.value} onFocus={e => e.target.select()}/></label>
        <div className="form-actions"><button className="small-button" onClick={() => setToken(null)}>Ocultar clave</button></div>
      </section>}
      {editor && <section className="monitor-card device-editor">
        <div className="monitor-card-head"><div><h2>{editor.isNew ? 'Registrar dispositivo' : 'Editar dispositivo'}</h2><p>Usa el mismo identificador al configurar el equipo.</p></div><Cpu size={22}/></div>
        <form onSubmit={save}>
          <div className="device-fields">
            <label>Identificador<input pattern="[a-z0-9][a-z0-9\-]{2,39}" placeholder="esp32-aula-01" required disabled={!editor.isNew} value={editor.device.id} onChange={e => editFields({id:e.target.value})}/></label>
            <label>Nombre<input maxLength={80} placeholder="Estación Aula 01" required value={editor.device.label} onChange={e => editFields({label:e.target.value})}/></label>
            <label>Ubicación<input maxLength={80} placeholder="Aula 01" required value={editor.device.location} onChange={e => editFields({location:e.target.value})}/></label>
            <label>Tipo<select disabled={!editor.isNew} value={editor.device.kind}
              onChange={e => editFields({kind:e.target.value === 'vehicular' ? 'vehicular' : 'ambiental'})}>
              <option value="ambiental">Estación ambiental</option><option value="vehicular">Procesador vehicular</option>
            </select></label>
          </div>
          <label className="check-label"><input type="checkbox" checked={editor.device.enabled} onChange={e => editFields({enabled:e.target.checked})}/> Aceptar lecturas del equipo</label>
          <div className="form-actions">
            <button type="button" className="small-button" disabled={busy} onClick={() => setEditor(null)}>Cancelar</button>
            <button className="primary-button" disabled={busy} type="submit">{busy ? 'Guardando…' : 'Guardar dispositivo'}</button>
          </div>
        </form>
      </section>}
      <section className="monitor-card">
        <div className="monitor-card-head"><div><h2>Dispositivos registrados</h2><p>Estaciones ambientales y procesadores de eventos vehiculares.</p></div>
          <div className="form-actions"><button className="small-button" onClick={() => void perform(() => loadInventory())} disabled={busy}>Actualizar</button>
            {!demo && <button className="primary-button" disabled={busy || !!editor} onClick={() => {setEditor({isNew:true,device:empty});setToken(null);}}><Plus size={17}/> Registrar dispositivo</button>}</div>
        </div>
        {inventory.length ? <div className="monitor-table-wrap"><table className="monitor-table"><thead><tr>
          <th>Equipo</th><th>Ubicación</th><th>Tipo</th><th>Estado</th><th>Última recepción</th><th>Acciones</th>
        </tr></thead><tbody>{inventory.map(d => <tr key={d.id}>
          <td><strong>{d.label}</strong><small>{d.id}</small></td><td>{d.location}</td><td>{currentReadingLabels[d.kind]}</td>
          <td><span className={'device-state ' + (d.enabled || running ? 'enabled' : '')}>{demo ? (running ? 'En ejecución' : 'En pausa') : d.enabled ? 'Habilitado' : 'Deshabilitado'}</span></td>
          <td>{d.lastSeen ? timestamp(d.lastSeen,true) : 'Sin lecturas'}</td>
          <td className="row-actions">{demo ? 'Demostración' : <><button className="small-button" disabled={busy || !!editor} onClick={() => setEditor({isNew:false,device:d})}>Editar</button>
            <button className="small-button" disabled={busy} onClick={() => rotate(d.id)}>Renovar clave</button></>}</td>
        </tr>)}</tbody></table></div> : <div className="monitor-empty"><Cpu size={25}/><strong>{loaded ? 'No hay equipos registrados' : 'Consultando dispositivos…'}</strong>
          {loaded && <span>{demo ? 'Inicia el simulador para cargar las zonas de demostración.' : 'Registra el primer equipo para generar su clave de envío.'}</span>}</div>}
      </section>
      {!demo && <section className="monitor-card hardware-help"><h2>Conexión de hardware</h2>
        <p>Los equipos envían lecturas a <code>POST /api/ingest</code> con su clave. Consulta el contrato de integración en el README del proyecto.</p>
        <p>Para el acceso vehicular, configura un procesador que reciba los JPEG de la ESP32-CAM y envíe los eventos de entrada o salida.</p>
      </section>}
    </>}
  </>;
}
