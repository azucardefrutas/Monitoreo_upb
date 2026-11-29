import { deviceIdPattern, isMetric, measurements, type Device, type Reading } from './monitoring';

export class RequestError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RequestError('Se esperaba un objeto JSON.');
  return value as Record<string, unknown>;
}

export function readDevice(value: unknown): Device {
  const input = record(value);
  const { id, kind, enabled } = input;
  const label = typeof input.label === 'string' ? input.label.trim() : '';
  const location = typeof input.location === 'string' ? input.location.trim() : '';
  if (typeof id !== 'string' || !deviceIdPattern.test(id)) throw new RequestError('Usa de 3 a 40 letras minúsculas, números o guiones para el identificador.');
  if (!label || label.length > 80 || !location || location.length > 80) throw new RequestError('Indica nombre y ubicación de hasta 80 caracteres.');
  if ((kind !== 'ambiental' && kind !== 'vehicular') || typeof enabled !== 'boolean') throw new RequestError('Tipo o estado de dispositivo inválido.');
  return { id, label, location, kind, enabled };
}

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const isoDate = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;

export function readPacket(value: unknown, device: Device, now = new Date()): Reading[] {
  const input = record(value);
  if (input.deviceId !== device.id) throw new RequestError('El identificador no coincide con el dispositivo.');
  if (typeof input.eventId !== 'string' || !uuid.test(input.eventId)) throw new RequestError('eventId debe ser un UUID.');
  if (input.source !== (device.kind === 'ambiental' ? 'estacion-ambiental' : 'procesador-vehicular')) {
    throw new RequestError('La fuente no coincide con el tipo de dispositivo.');
  }
  const measuredAt = input.measuredAt ?? now.toISOString();
  if (typeof measuredAt !== 'string' || !isoDate.test(measuredAt) || !Number.isFinite(Date.parse(measuredAt)) ||
    Date.parse(measuredAt) > now.getTime() + 5 * 60_000 || Date.parse(measuredAt) < Date.UTC(2020, 0, 1)) {
    throw new RequestError('measuredAt debe ser una fecha ISO 8601 con zona horaria y una hora válida.');
  }
  const values = Object.entries(record(input.values));
  if (values.length === 0 || values.length > 5) throw new RequestError('Envía de una a cinco variables por evento.');
  return values.map(([metric, value]) => {
    if (!isMetric(metric) || (device.kind === 'vehicular') !== (metric === 'cruce')) {
      throw new RequestError('Variable incompatible con el dispositivo.');
    }
    const bounds = measurements[metric];
    if (metric === 'movimiento' && typeof value === 'boolean' ||
        metric === 'cruce' && (value === 'entrada' || value === 'salida') ||
        'min' in bounds && typeof value === 'number' && Number.isFinite(value) && value >= bounds.min && value <= bounds.max) {
      return { device_id:device.id, event_id:(input.eventId as string).toLowerCase(), metric, value, location:device.location,
        measured_at:new Date(measuredAt).toISOString(), received_at:now.toISOString() };
    }
    throw new RequestError('Valor o unidad fuera del contrato para ' + metric + '.');
  });
}

export async function readJson(request: Request, limit = 8192): Promise<unknown> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    throw new RequestError('Envía Content-Type: application/json.', 415);
  }
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError('Falta el cuerpo de la solicitud.');
  const decoder = new TextDecoder();
  let bytes = 0;
  let raw = '';
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        throw new RequestError('La solicitud supera el tamaño permitido.', 413);
      }
      raw += decoder.decode(chunk.value, { stream:true });
    }
    return JSON.parse(raw + decoder.decode());
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError('JSON inválido.');
  } finally {
    reader.releaseLock();
  }
}
