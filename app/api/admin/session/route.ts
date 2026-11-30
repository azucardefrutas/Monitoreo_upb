import { NextRequest, NextResponse } from 'next/server';
import { adminCookie, createSession, sameOrigin, sessionSeconds } from '@/lib/admin-session';
import { readJson } from '@/lib/hardware-protocol';
import { apiError, noCache } from '@/lib/http-monitoring';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    sameOrigin(request);
    const body = await readJson(request);
    const credentials = body && typeof body === 'object' ? body as Record<string, unknown> : {};
    const session = createSession(credentials.username, credentials.password, request.headers.get('host'));
    const response = NextResponse.json({ok:true}, {headers:noCache});
    response.cookies.set(adminCookie, session, {
      httpOnly:true, sameSite:'strict', secure:process.env.VERCEL === '1' || request.nextUrl.protocol === 'https:',
      path:'/', maxAge:sessionSeconds,
    });
    return response;
  } catch (error) { return apiError(error); }
}

export function DELETE(request: NextRequest) {
  try {
    sameOrigin(request);
    const response = NextResponse.json({ok:true}, {headers:noCache});
    response.cookies.delete(adminCookie);
    return response;
  } catch (error) { return apiError(error); }
}
