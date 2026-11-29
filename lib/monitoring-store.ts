import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { RequestError } from './hardware-protocol';
import type { Device, Metric, Reading, Value } from './monitoring';
import { postgresPool } from './postgres-monitoring';

export type StoredDevice = Device & { token_hash: string };
type Query = { device?: string; metric?: Metric; from?: string; until?: string; limit: number; offset?: number; demo?: boolean };
type DeviceDetails = Pick<Device, 'label' | 'location' | 'enabled'>;

type Store = {
  devices(): Promise<StoredDevice[]>;
  device(id: string): Promise<StoredDevice | null>;
  create(device: StoredDevice): Promise<void>;
  update(id: string, changes: Partial<DeviceDetails & { token_hash: string }>): Promise<void>;
  readings(query: Query): Promise<Reading[]>;
  append(rows: Reading[]): Promise<number>;
};

const globals = globalThis as typeof globalThis & { nexoDb?: { file: string; db: DatabaseSync } };

function localDb() {
  const file = path.resolve(process.env.NEXO_DB_FILE || 'data/nexo.sqlite');
  if (globals.nexoDb?.file === file) return globals.nexoDb.db;
  mkdirSync(path.dirname(file), { recursive:true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS nexo_devices (
      id TEXT PRIMARY KEY, label TEXT NOT NULL, location TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('ambiental','vehicular')),
      enabled INTEGER NOT NULL, token_hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS nexo_readings (
      device_id TEXT NOT NULL REFERENCES nexo_devices(id),
      event_id TEXT NOT NULL, metric TEXT NOT NULL, value TEXT NOT NULL, location TEXT NOT NULL,
      measured_at TEXT NOT NULL, received_at TEXT NOT NULL,
      PRIMARY KEY (device_id, event_id, metric)
    );
    CREATE INDEX IF NOT EXISTS nexo_readings_time ON nexo_readings (measured_at DESC);
    CREATE INDEX IF NOT EXISTS nexo_readings_metric_time ON nexo_readings (metric, measured_at DESC);
    CREATE INDEX IF NOT EXISTS nexo_readings_device_time ON nexo_readings (device_id, measured_at DESC);
  `);
  if (!db.prepare("SELECT name FROM pragma_table_info('nexo_readings') WHERE name = 'location'").get()) {
    db.exec(`
      ALTER TABLE nexo_readings ADD COLUMN location TEXT NOT NULL DEFAULT '';
      UPDATE nexo_readings SET location = (SELECT location FROM nexo_devices WHERE id = device_id);
    `);
  }
  globals.nexoDb = {file, db};
  return db;
}

function localDevice(raw: unknown): StoredDevice {
  const device = raw as Omit<StoredDevice, 'enabled'> & { enabled:number };
  return {...device, enabled:device.enabled === 1};
}

const local: Store = {
  async devices() {
    return localDb().prepare('SELECT * FROM nexo_devices ORDER BY label, id').all().map(localDevice);
  },
  async device(id) {
    const row = localDb().prepare('SELECT * FROM nexo_devices WHERE id = ?').get(id);
    return row ? localDevice(row) : null;
  },
  async create(device) {
    const {id, label, location, kind, enabled, token_hash} = device;
    const added = localDb().prepare(
      'INSERT INTO nexo_devices VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
    ).run(id, label, location, kind, Number(enabled), token_hash);
    if (!added.changes) throw new RequestError('El identificador ya está registrado.', 409);
  },
  async update(id, changes) {
    const db = localDb();
    const existing = db.prepare('SELECT * FROM nexo_devices WHERE id = ?').get(id);
    if (!existing) throw new RequestError('El dispositivo no existe.', 404);
    const {label, location, enabled, token_hash} = {...localDevice(existing), ...changes};
    db.prepare('UPDATE nexo_devices SET label=?, location=?, enabled=?, token_hash=? WHERE id=?')
      .run(label, location, Number(enabled), token_hash, id);
  },
  async readings(query) {
    const terms: string[] = [];
    const args: (string | number)[] = [];
    for (const [clause, value] of [
      ['device_id = ?', query.device], ['metric = ?', query.metric],
      ['measured_at >= ?', query.from], ['measured_at < ?', query.until],
    ]) {
      if (value) { terms.push(clause!); args.push(value); }
    }
    if (query.demo !== undefined) terms.push(query.demo ? "device_id LIKE 'demo-%'" : "device_id NOT LIKE 'demo-%'");
    const columns = 'device_id,event_id,metric,value,location,measured_at,received_at';
    const where = terms.length ? ' WHERE ' + terms.join(' AND ') : '';
    const rows = localDb().prepare('SELECT ' + columns + ' FROM nexo_readings' + where +
      ' ORDER BY measured_at DESC, device_id, event_id, metric LIMIT ? OFFSET ?')
      .all(...args, query.limit, query.offset ?? 0) as unknown as (Omit<Reading,'value'> & {value:string})[];
    return rows.map(row => ({...row, value:JSON.parse(row.value) as Value}));
  },
  async append(rows) {
    const db = localDb();
    const insert = db.prepare(
      'INSERT INTO nexo_readings (device_id,event_id,metric,value,location,measured_at,received_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
    );
    db.exec('BEGIN IMMEDIATE');
    try {
      let count = 0;
      for (const row of rows) count += Number(insert.run(row.device_id, row.event_id, row.metric,
        JSON.stringify(row.value), row.location, row.measured_at, row.received_at).changes);
      db.exec('COMMIT');
      return count;
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  },
};

type PgReading = Omit<Reading,'measured_at'|'received_at'> & {measured_at:Date;received_at:Date};

const postgres: Store = {
  async devices() { return (await postgresPool().query<StoredDevice>('SELECT * FROM nexo_devices ORDER BY label,id')).rows; },
  async device(id) {
    return (await postgresPool().query<StoredDevice>('SELECT * FROM nexo_devices WHERE id=$1',[id])).rows[0] ?? null;
  },
  async create(d) {
    const result = await postgresPool().query(
      'INSERT INTO nexo_devices (id,label,location,kind,enabled,token_hash) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO NOTHING',
      [d.id,d.label,d.location,d.kind,d.enabled,d.token_hash],
    );
    if (!result.rowCount) throw new RequestError('El identificador ya está registrado.',409);
  },
  async update(id, changes) {
    const result = await postgresPool().query(
      'UPDATE nexo_devices SET label=coalesce($2,label),location=coalesce($3,location),enabled=coalesce($4,enabled),token_hash=coalesce($5,token_hash) WHERE id=$1',
      [id,changes.label,changes.location,changes.enabled,changes.token_hash],
    );
    if (!result.rowCount) throw new RequestError('El dispositivo no existe.',404);
  },
  async readings(q) {
    const result = await postgresPool().query<PgReading>(`
      SELECT * FROM nexo_readings
      WHERE ($1::text IS NULL OR device_id=$1) AND ($2::text IS NULL OR metric=$2)
        AND ($3::timestamptz IS NULL OR measured_at >= $3) AND ($4::timestamptz IS NULL OR measured_at < $4)
        AND ($5::boolean IS NULL OR (device_id LIKE 'demo-%')=$5)
      ORDER BY measured_at DESC,device_id,event_id,metric LIMIT $6 OFFSET $7`,
      [q.device,q.metric,q.from,q.until,q.demo,q.limit,q.offset ?? 0],
    );
    return result.rows.map(row => ({...row,measured_at:row.measured_at.toISOString(),received_at:row.received_at.toISOString()}));
  },
  async append(rows) {
    const result = await postgresPool().query(`
      INSERT INTO nexo_readings (device_id,event_id,metric,value,location,measured_at,received_at)
      SELECT x.device_id,x.event_id,x.metric,x.value,x.location,x.measured_at,x.received_at
      FROM jsonb_to_recordset($1::jsonb) AS x(
        device_id text,event_id uuid,metric text,value jsonb,location text,measured_at timestamptz,received_at timestamptz)
      ON CONFLICT DO NOTHING`,[JSON.stringify(rows)]);
    return result.rowCount ?? 0;
  },
};

function remote(base: string, key: string): Store {
  async function rest<T>(table: string, query = new URLSearchParams(), options: RequestInit = {}): Promise<T> {
    const response = await fetch(new URL('/rest/v1/' + table + '?' + query.toString(), base), {
      ...options, cache:'no-store', signal:AbortSignal.timeout(8_000),
      headers:{ apikey:key, 'Content-Type':'application/json', ...options.headers },
    });
    if (response.status === 409) throw new RequestError('El identificador ya está registrado.', 409);
    if (!response.ok) throw new Error('Data API respondió HTTP ' + response.status + ' en ' + table + '.');
    const body = await response.text();
    return body ? JSON.parse(body) as T : undefined as T;
  }

  return {
    devices: () => rest('nexo_devices', new URLSearchParams({order:'label.asc,id.asc'})),
    async device(id) {
      const items = await rest<StoredDevice[]>('nexo_devices', new URLSearchParams({id:'eq.' + id, limit:'1'}));
      return items[0] ?? null;
    },
    async create(device) {
      await rest('nexo_devices', undefined, {method:'POST', body:JSON.stringify(device)});
    },
    async update(id, changes) {
      const rows = await rest<StoredDevice[]>('nexo_devices', new URLSearchParams({id:'eq.' + id}), {
        method:'PATCH', body:JSON.stringify(changes), headers:{Prefer:'return=representation'},
      });
      if (!rows.length) throw new RequestError('El dispositivo no existe.', 404);
    },
    async readings(query) {
      const params = new URLSearchParams({
        order:'measured_at.desc,device_id.asc,event_id.asc,metric.asc', limit:String(query.limit), offset:String(query.offset ?? 0),
      });
      if (query.device) params.set('device_id', 'eq.' + query.device);
      if (query.demo !== undefined) params.append('device_id', query.demo ? 'like.demo-*' : 'not.like.demo-*');
      if (query.metric) params.set('metric', 'eq.' + query.metric);
      if (query.from) params.append('measured_at', 'gte.' + query.from);
      if (query.until) params.append('measured_at', 'lt.' + query.until);
      const rows = await rest<Reading[]>('nexo_readings', params);
      return rows.map(row => ({...row,
        measured_at:new Date(row.measured_at).toISOString(), received_at:new Date(row.received_at).toISOString(),
      }));
    },
    async append(rows) {
      const saved = await rest<Reading[]>('nexo_readings', new URLSearchParams({
        on_conflict:'device_id,event_id,metric',
      }), {method:'POST', body:JSON.stringify(rows), headers:{Prefer:'resolution=ignore-duplicates,return=representation'}});
      return saved.length;
    },
  };
}

export function monitoringStore(): Store {
  if (process.env.NEXO_DATABASE_URL) return postgres;
  const base = process.env.NEXO_SUPABASE_URL;
  const key = process.env.NEXO_SUPABASE_SECRET_KEY;
  if (base || key || process.env.VERCEL === '1') {
    if (!base?.startsWith('https://') || !key?.startsWith('sb_secret_')) {
      throw new Error('Configura NEXO_SUPABASE_URL y NEXO_SUPABASE_SECRET_KEY para el almacenamiento alojado.');
    }
    return remote(base, key);
  }
  return local;
}

export function publicDevice(device: StoredDevice): Device {
  const {id, label, location, kind, enabled} = device;
  return {id, label, location, kind, enabled};
}
