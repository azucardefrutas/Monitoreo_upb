import { RequestError } from '@/lib/hardware-protocol';
import { apiError, noCache } from '@/lib/http-monitoring';
import { deviceIdPattern, isMetric, metricKeys } from '@/lib/monitoring';
import { monitoringStore, publicDevice } from '@/lib/monitoring-store';
import { updateDemo } from '@/lib/demo-monitoring';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const device = params.get('device') || undefined;
    const metric = params.get('metric') || undefined;
    const fromDay = params.get('from');
    const untilDay = params.get('until');
    const day = /^\d{4}-\d{2}-\d{2}$/;
    const limit = Number(params.get('limit') || '25');
    const offset = Number(params.get('offset') || '0');
    if (device && !deviceIdPattern.test(device) || metric && !isMetric(metric) ||
        !Number.isInteger(limit) || limit < 1 || limit > 100 ||
        !Number.isInteger(offset) || offset < 0 || offset > 1_000_000 ||
        [fromDay, untilDay].some(value => value !== null && !day.test(value))) {
      throw new RequestError('Revisa los filtros de la consulta.');
    }
    const start = (value: string) => Date.parse(value + 'T00:00:00-05:00');
    const from = fromDay ? start(fromDay) : undefined;
    const until = untilDay ? start(untilDay) + 86_400_000 : undefined;
    if (from !== undefined && !Number.isFinite(from) || until !== undefined && !Number.isFinite(until) ||
        from !== undefined && until !== undefined && from >= until) {
      throw new RequestError('El intervalo de fechas no es válido.');
    }

    const demo = await updateDemo();
    const storage = monitoringStore();
    const scope = {device, demo:demo.source === 'simulator', from:from === undefined ? undefined : new Date(from).toISOString(),
      until:until === undefined ? undefined : new Date(until).toISOString()};
    const isLive = params.get('view') !== 'history';
    const [devices, result, latest] = await Promise.all([
      storage.devices(),
      storage.readings({...scope, metric:isMetric(metric) ? metric : undefined, limit:limit + 1, offset}),
      isLive ? Promise.all(metricKeys.map(async key => (await storage.readings({...scope, metric:key, limit:1}))[0] ?? null)) : [],
    ]);
    return Response.json({
      devices:devices.filter(d => d.id.startsWith('demo-') === scope.demo).map(publicDevice),
      rows:result.slice(0, limit), hasMore:result.length > limit,
      latest:latest.filter(value => value !== null), updatedAt:new Date().toISOString(), ...demo,
    }, {headers:noCache});
  } catch (error) { return apiError(error); }
}
