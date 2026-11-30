# Nexo IoT UPB

Aplicación de monitoreo ambiental y vehicular de la UPB. El panel administrativo concentra el inicio de sesión, dashboard, historial, filtros y exportación. La vista pública de consulta presenta zonas, lecturas y cambios recientes con diseño adaptable.

## Abrir localmente

Usa Node.js 22.13 o posterior de la rama 22 en el equipo que alojará el panel.

```powershell
npm ci
npm run setup:local
npm run dev
```

- Vista pública: http://localhost:3000
- Administración: http://localhost:3000/admin
- Usuarios del equipo: `fabian`, `irola`, `antonio`, `nelson` y `edward`. Todos usan la contraseña configurada en el servidor.
- En una demostración en localhost puedes definir `NEXO_LOCAL_DEMO_PASSWORD=123456789` en `.env.local`. Este acceso requiere `NEXO_SOURCE=simulator`. Para hardware y despliegues se usa `NEXO_ADMIN_PASSWORD`, con un mínimo de 16 caracteres. El script conserva cualquier `.env.local` existente.
- Para la entrega de las actividades 3.6 y 3.7, usa PostgreSQL y activa el modo de demostración como se indica abajo. El modo de hardware también admite SQLite para ensayar el contrato local en una base aislada.
- `npm run build` y `npm start` ejecutan la versión de producción en local.

## Demostración de las actividades 3.6 y 3.7

1. Crea una base PostgreSQL dedicada a Nexo y ejecuta `database/001_nexo_monitoring.sql` con el propietario de esa base.
2. En `.env.local` agrega `NEXO_DATABASE_URL` con la URL de conexión PostgreSQL y `NEXO_SOURCE=simulator`. Reinicia la aplicación si ya estaba abierta.
3. Inicia sesión en `/admin` y pulsa **Iniciar simulador**. Abre **Lecturas y reportes** o la vista pública. Al consultarlas, el servidor genera las muestras del simulador anterior y las guarda en PostgreSQL. El panel consulta cada cinco segundos.
4. Usa **Pausar** para detener la generación o **Reiniciar demostración** para eliminar solo las lecturas de prueba. El modo de simulación queda claramente identificado en la vista pública.

Las tablas se llaman `nexo_devices`, `nexo_readings` y `nexo_demo`. El modo se decide en el servidor. Los registros de demostración están separados de los de hardware y no aparecen al cambiar a `hardware`.

## Conectar equipos reales

Configura `NEXO_SOURCE=hardware` y reinicia Next.js. Conserva la URL de PostgreSQL si quieres usar la misma base con historiales separados.

Para conectar los equipos por LAN en desarrollo, ejecuta `npm run dev:lan`.

1. En Administración, registra un identificador diferente por equipo, su ubicación y tipo. Copia la clave de envío cuando aparezca.
2. En el firmware o en el puente, usa la IP LAN del servidor local y el puerto 3000. Para Vercel, usa el dominio HTTPS. Desde el ESP32, `localhost` apunta al propio dispositivo.
3. Envía `POST /api/ingest` con `Content-Type: application/json` y `Authorization: Bearer <clave-del-equipo>`.
4. Conserva el mismo `eventId` UUID para retransmitir un paquete. Se deduplica por equipo, evento y variable. Genera un UUID distinto para una medición nueva.
5. Usa `measuredAt` en ISO 8601 con zona horaria si sincronizaste el reloj del equipo. Si falta, se utiliza la hora de recepción. Una estación puede enviar una sola variable o agrupar las que midió juntas.
6. Confirma que el servidor devolvió `201` e indica cuántas filas agregó. Un reenvío completo devuelve `200` con `inserted: 0`. Valida el valor y la fecha en la vista pública antes de instalar el equipo de forma permanente.

La ubicación y el nombre se toman del inventario. Los valores de las métricas visibles se pueden consultar sin iniciar sesión. Comparte solo las lecturas y ubicaciones autorizadas para publicación.

| Variable | Contrato | Equipo de referencia en Act 3.4 |
| --- | --- | --- |
| `temperatura` | Número en °C, −40 a 125 | SHT33-DIS |
| `humedad` | Número en % HR, 0 a 100 | SHT33-DIS |
| `co2` | Enteros o decimales en ppm, 0 a 40 000 | SCD41. En modo periódico normal, nueva lectura cada 5 s. Exactitud especificada de 400 a 5 000 ppm. |
| `movimiento` | Booleano JSON (`true` o `false`) | PaPIRs EKMB1101111 |
| `corriente` | Número en A, −20 a 20 | ACS712 ±20 A. Convierte y calibra el voltaje en el equipo antes del envío. |
| `cruce` | `"entrada"` o `"salida"` | Un procesador externo determina el sentido a partir de los JPEG de la ESP32-CAM/OV2640. |

Los modelos ambientales son referencias propuestas en la Act 3.4. Confirma las piezas reales y sus especificaciones antes de preparar el firmware.

Formato de estación ambiental. Sustituye el identificador, genera un UUID por evento y llena `values` con los valores medidos por el equipo.

```json
{
  "deviceId": "esp32-aula-01",
  "eventId": "40c7e992-483c-4638-bf26-8aeb6b667ba4",
  "source": "estacion-ambiental",
  "values": { "temperatura": 24.8, "humedad": 60.5, "co2": 760, "movimiento": true, "corriente": 1.8 }
}
```

Un procesador vehicular registrado usa `"source": "procesador-vehicular"` y `"values": { "cruce": "entrada" }` (o `"salida"`). El endpoint recibe eventos ya procesados. El firmware, las pruebas físicas, la calibración y el procesamiento de JPEG se realizan al integrar los equipos. La aplicación no recibe ni publica los JPEG.

## Vercel

Esta versión necesita ejecución de servidor Node.js y almacenamiento externo. El ZIP estático anterior corresponde al simulador y no sirve para recibir lecturas de hardware.

1. Crea o elige una base PostgreSQL alojada para Nexo y ejecuta `database/001_nexo_monitoring.sql` con el propietario de la base.
2. Configura Vercel como Next.js con Node 22. Agrega `NEXO_DATABASE_URL` (conexión TLS, preferentemente con pooler), `NEXO_SOURCE`, `NEXO_ADMIN_PASSWORD` (mínimo 16 caracteres) y `NEXO_SESSION_SECRET` (mínimo 32). Genera credenciales distintas a las locales. En modo hardware también se puede usar la Data API de Supabase mediante `NEXO_SUPABASE_URL` y `NEXO_SUPABASE_SECRET_KEY`, en lugar de la URL de PostgreSQL.
3. Despliega el proyecto fuente. En Vercel, registra los dispositivos y genera nuevas claves de envío. La base local y la alojada son independientes.
4. Verifica que `/api/monitoring` devuelva un historial vacío, que `/admin` solicite contraseña y que un evento de un solo equipo aparezca en ambas vistas. Prueba primero con un equipo de verificación y luego con el hardware.

## Verificación

```powershell
npm test
npm run typecheck
npm run build
node tests/monitoring-smoke.mjs
```

El ensayo de integración crea una base SQLite temporal, valida sesiones y recepción de distintos eventos, y comprueba la vista pública. Las pruebas de `simulator.ts` corresponden a la Act 3.4 y siguen separadas de la aplicación.

El ensayo de PostgreSQL usa una base vacía de prueba con nombre que empieza por `nexo_test_`. Configura su URL en `NEXO_TEST_DATABASE_URL` y ejecuta `node tests/demo-postgres-smoke.mjs`. La prueba valida las inserciones, los controles del simulador y las vistas de usuario y administrador, y guarda las capturas en `artifacts/`.
