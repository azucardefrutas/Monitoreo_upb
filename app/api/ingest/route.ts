import { hashSecret, sameSecret } from '@/lib/admin-session';
import { readJson, readPacket, RequestError } from '@/lib/hardware-protocol';
import { apiError, noCache } from '@/lib/http-monitoring';
import { deviceIdPattern } from '@/lib/monitoring';
import { monitoringStore } from '@/lib/monitoring-store';
import { sourceMode } from '@/lib/postgres-monitoring';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    if (sourceMode() === 'simulator') throw new RequestError('La recepción de hardware está deshabilitada en el modo de ensayo.',409);
    const token = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('authorization') ?? '')?.[1];
    if (!token) throw new RequestError('Credencial de dispositivo inválida.', 401);
    const packet = await readJson(request);
    const id = packet && typeof packet === 'object' && 'deviceId' in packet ? packet.deviceId : null;
    if (typeof id !== 'string' || !deviceIdPattern.test(id)) throw new RequestError('deviceId inválido.');
    const storage = monitoringStore();
    const device = await storage.device(id);
    if (!device || id.startsWith('demo-') || !device.enabled || !sameSecret(hashSecret(token), device.token_hash)) {
      throw new RequestError('Credencial de dispositivo inválida.', 401);
    }
    const rows = readPacket(packet, device);
    const inserted = await storage.append(rows);
    return Response.json({inserted, duplicates:rows.length - inserted}, {status:inserted ? 201 : 200, headers:noCache});
  } catch (error) { return apiError(error); }
}
