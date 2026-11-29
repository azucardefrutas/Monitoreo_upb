export const measurements = {
  temperatura: { label: 'Temperatura', unit: '°C', min: -40, max: 125, color: '#db7238' },
  humedad: { label: 'Humedad', unit: '% HR', min: 0, max: 100, color: '#168ca9' },
  co2: { label: 'CO₂', unit: 'ppm', min: 0, max: 40000, color: '#6f52de' },
  movimiento: { label: 'Movimiento', unit: '', color: '#087e65' },
  corriente: { label: 'Corriente', unit: 'A', min: -20, max: 20, color: '#a85b0c' },
  cruce: { label: 'Cruce vehicular', unit: '', color: '#4777be' },
} as const;

export type Metric = keyof typeof measurements;
export type DeviceKind = 'ambiental' | 'vehicular';
export type Value = number | boolean | 'entrada' | 'salida';
export type Device = { id: string; label: string; location: string; kind: DeviceKind; enabled: boolean };
export type Reading = {
  device_id: string; event_id: string; metric: Metric; value: Value; location: string;
  measured_at: string; received_at: string;
};

export const metricKeys = Object.keys(measurements) as Metric[];
export const deviceIdPattern = /^[a-z0-9][a-z0-9-]{2,39}$/;
export const currentReadingLabels: Record<DeviceKind, string> = {
  ambiental: 'Estación ambiental',
  vehicular: 'Procesador vehicular',
};

export function isMetric(value: unknown): value is Metric {
  return typeof value === 'string' && Object.hasOwn(measurements, value);
}

export function formatValue(metric: Metric, value: Value) {
  if (typeof value === 'boolean') return value ? 'Detectado' : 'Sin movimiento';
  if (typeof value === 'string') return value === 'entrada' ? 'Entrada' : 'Salida';
  return new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }).format(value) + ' ' + measurements[metric].unit;
}

const cancunTime = new Intl.DateTimeFormat('es-MX', {
  timeZone: 'America/Cancun', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
const cancunDateTime = new Intl.DateTimeFormat('es-MX', {
  timeZone: 'America/Cancun', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function timestamp(value: string, showDate = false) {
  return (showDate ? cancunDateTime : cancunTime).format(new Date(value));
}
