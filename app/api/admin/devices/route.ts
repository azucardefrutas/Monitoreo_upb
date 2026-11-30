import { randomBytes } from 'node:crypto';
import { NextRequest } from 'next/server';
import { adminCookie, hashSecret, sameOrigin, signedInUser } from '@/lib/admin-session';
import { readDevice, readJson, RequestError } from '@/lib/hardware-protocol';
import { apiError, noCache } from '@/lib/http-monitoring';
import { deviceIdPattern } from '@/lib/monitoring';
import { monitoringStore, publicDevice } from '@/lib/monitoring-store';
import { sourceMode } from '@/lib/postgres-monitoring';

export const runtime = 'nodejs';

function authenticate(request: NextRequest) {
  sameOrigin(request);
  if (!signedInUser(request.cookies.get(adminCookie)?.value, request.headers.get('host'))) {
    throw new RequestError('Inicia sesión para administrar equipos.', 401);
  }
}

export async function GET(request: NextRequest) {
  try {
    authenticate(request);
    const storage = monitoringStore();
    const devices = await storage.devices();
    const inventory = await Promise.all(devices.filter(d => d.id.startsWith('demo-') === (sourceMode() === 'simulator')).map(async device => {
      const readings = await storage.readings({device:device.id, limit:1});
      return {...publicDevice(device), lastSeen:readings[0]?.received_at ?? null};
    }));
    return Response.json({devices:inventory}, {headers:noCache});
  } catch (error) { return apiError(error); }
}

export async function POST(request: NextRequest) {
  try {
    authenticate(request);
    const device = readDevice(await readJson(request));
    if (device.id.startsWith('demo-') || sourceMode() === 'simulator') throw new RequestError('El alta de equipos físicos solo está disponible en modo hardware.',409);
    const token = randomBytes(32).toString('hex');
    await monitoringStore().create({...device, token_hash:hashSecret(token)});
    return Response.json({device, token}, {status:201, headers:noCache});
  } catch (error) { return apiError(error); }
}

export async function PATCH(request: NextRequest) {
  try {
    authenticate(request);
    const body = await readJson(request);
    if (!body || typeof body !== 'object' || !('id' in body) || typeof body.id !== 'string' || !deviceIdPattern.test(body.id)) {
      throw new RequestError('Identificador inválido.');
    }
    const storage = monitoringStore();
    if (body.id.startsWith('demo-') || sourceMode() === 'simulator') throw new RequestError('El equipo de ensayo se administra desde el simulador.',409);
    if ('rotateToken' in body && body.rotateToken === true) {
      const token = randomBytes(32).toString('hex');
      await storage.update(body.id, {token_hash:hashSecret(token)});
      return Response.json({token}, {headers:noCache});
    }
    const {label, location, enabled} = readDevice(body);
    await storage.update(body.id, {label, location, enabled});
    return Response.json({ok:true}, {headers:noCache});
  } catch (error) { return apiError(error); }
}
