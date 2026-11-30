import { NextRequest } from 'next/server';
import { adminCookie, sameOrigin, signedInUser } from '@/lib/admin-session';
import { updateDemo } from '@/lib/demo-monitoring';
import { RequestError, readJson } from '@/lib/hardware-protocol';
import { apiError, noCache } from '@/lib/http-monitoring';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function authorize(request: NextRequest) {
  sameOrigin(request);
  if (!signedInUser(request.cookies.get(adminCookie)?.value, request.headers.get('host'))) {
    throw new RequestError('Inicia sesión para operar el simulador.', 401);
  }
}

export async function GET(request: NextRequest) {
  try {
    authorize(request);
    return Response.json(await updateDemo(),{headers:noCache});
  } catch (error) {return apiError(error);}
}

export async function POST(request: NextRequest) {
  try {
    authorize(request);
    const body = await readJson(request);
    const action = body && typeof body === 'object' && 'action' in body ? body.action : null;
    if (action !== 'start' && action !== 'pause' && action !== 'reset') throw new RequestError('Acción inválida.');
    return Response.json(await updateDemo(action),{headers:noCache});
  } catch (error) {return apiError(error);}
}
