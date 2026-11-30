import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { RequestError } from './hardware-protocol';

export const adminCookie = 'nexo_admin';
export const sessionSeconds = 8 * 60 * 60;
const adminUsers = ['fabian', 'irola', 'antonio', 'nelson', 'edward'] as const;
type AdminUser = typeof adminUsers[number];
export const hashSecret = (value: string) => createHash('sha256').update(value).digest('hex');

export function sameSecret(a: string, b: string) {
  return timingSafeEqual(Buffer.from(hashSecret(a), 'hex'), Buffer.from(hashSecret(b), 'hex'));
}

function passwordFor(host: string | null) {
  if ((process.env.NEXO_SESSION_SECRET?.length ?? 0) < 32) return null;
  const localHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host ?? '');
  const demoPassword = process.env.NEXO_LOCAL_DEMO_PASSWORD ?? '';
  if (localHost && process.env.VERCEL !== '1' && process.env.NEXO_SOURCE === 'simulator' &&
    /^\d{6,15}$/.test(demoPassword)) return demoPassword;
  const password = process.env.NEXO_ADMIN_PASSWORD ?? '';
  return password.length >= 16 ? password : null;
}

export function adminConfigured(host: string | null) {
  return passwordFor(host) !== null;
}

function isAdminUser(value: string): value is AdminUser {
  return adminUsers.some(user => user === value);
}

function sign(username: AdminUser, expiry: string, password: string) {
  return createHmac('sha256', process.env.NEXO_SESSION_SECRET ?? '')
    .update(username + ':' + expiry + ':' + hashSecret(password)).digest('hex');
}

export function createSession(user: unknown, candidate: unknown, host: string | null, now = Date.now()) {
  const password = passwordFor(host);
  if (!password) throw new RequestError('Configura las credenciales de administración en el servidor.', 503);
  const username = typeof user === 'string' ? user.trim().toLowerCase() : '';
  if (!isAdminUser(username) || typeof candidate !== 'string' || !sameSecret(candidate, password)) {
    throw new RequestError('Usuario o contraseña incorrectos.', 401);
  }
  const expiry = String(now + sessionSeconds * 1000);
  return username + '.' + expiry + '.' + sign(username, expiry, password);
}

export function signedInUser(session: string | undefined, host: string | null, now = Date.now()) {
  const password = passwordFor(host);
  const match = session && /^([a-z]{5,7})\.(\d{13})\.([a-f0-9]{64})$/.exec(session);
  if (!password || !match) return null;
  const [, username, expiry, signature] = match;
  return isAdminUser(username) && Number(expiry) > now &&
    sameSecret(signature, sign(username, expiry, password)) ? username : null;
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
