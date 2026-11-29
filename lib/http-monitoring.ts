import { RequestError } from './hardware-protocol';

export function apiError(error: unknown) {
  if (error instanceof RequestError) return Response.json({ error:error.message }, { status:error.status });
  console.error('Nexo monitoring:', error instanceof Error ? error.message : 'unknown error');
  return Response.json({ error:'El almacenamiento de monitoreo no está disponible.' }, { status:503 });
}

export const noCache = { 'Cache-Control':'no-store' };
