import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { RequestError } from './hardware-protocol';

export const adminCookie = 'nexo_admin';
export const sessionSeconds = 8 * 60 * 60;
export const hashSecret = (value: string) => createHash('sha256').update(value).digest('hex');

export function sameSecret(a: string, b: string) {
  return timingSafeEqual(Buffer.from(hashSecret(a), 'hex'), Buffer.from(hashSecret(b), 'hex'));
}

export function adminConfigured() {
  return (process.env.NEXO_ADMIN_PASSWORD?.length ?? 0) >= 16 &&
    (process.env.NEXO_SESSION_SECRET?.length ?? 0) >= 32;
}

function sign(expiry: string) {
  return createHmac('sha256', process.env.NEXO_SESSION_SECRET ?? '')
    .update(expiry + ':' + hashSecret(process.env.NEXO_ADMIN_PASSWORD ?? '')).digest('hex');
}

export function createSession(password: unknown, now = Date.now()) {
  if (!adminConfigured()) throw new RequestError('Configura las credenciales de administración en el servidor.', 503);
  if (typeof password !== 'string' || !sameSecret(password, process.env.NEXO_ADMIN_PASSWORD!)) {
    throw new RequestError('Contraseña incorrecta.', 401);
  }
  const expiry = String(now + sessionSeconds * 1000);
  return expiry + '.' + sign(expiry);
}

export function validSession(session?: string, now = Date.now()) {
  if (!session || !adminConfigured()) return false;
  const match = /^(\d{13})\.([a-f0-9]{64})$/.exec(session);
  return !!match && Number(match[1]) > now && sameSecret(match[2], sign(match[1]));
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin) return;
  let host: string;
  try { host = new URL(origin).host; } catch { throw new RequestError('Origen no permitido.', 403); }
  if (host !== (request.headers.get('host') ?? new URL(request.url).host)) {
    throw new RequestError('Origen no permitido.', 403);
  }
}
