import { Pool } from 'pg';

const globalPool = globalThis as typeof globalThis & { nexoPool?: Pool };

export function postgresPool() {
  if (!process.env.NEXO_DATABASE_URL) throw new Error('Configura NEXO_DATABASE_URL para conectar PostgreSQL.');
  return globalPool.nexoPool ??= new Pool({
    connectionString:process.env.NEXO_DATABASE_URL,
    max:4, connectionTimeoutMillis:5_000, idleTimeoutMillis:10_000,
  });
}

export function sourceMode() {
  return process.env.NEXO_SOURCE === 'simulator' ? 'simulator' : 'hardware';
}
