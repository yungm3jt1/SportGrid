/**
 * Uruchomienie atrapy device API: SIM_DEVICE_ID=dev-pitch-01-gate SIM_DEVICE_TOKEN=... node src/mock-main.ts
 * Port: MOCK_PORT (domyślnie 4010). Tylko localhost. ATRAPA — nie zastępuje backendu.
 */
import { createMockDeviceApi } from './mock-server.ts';

const id = process.env.SIM_DEVICE_ID ?? 'dev-pitch-01-gate';
const token = process.env.SIM_DEVICE_TOKEN;
if (!token) {
  console.error('Ustaw SIM_DEVICE_TOKEN (dowolny losowy ciąg, ten sam dla symulatora).');
  process.exit(2);
}
const port = Number(process.env.MOCK_PORT ?? 4010);
const { server } = createMockDeviceApi({ devices: { [id]: token } });
server.listen(port, '127.0.0.1', () => {
  console.log(`[ATRAPA device API] http://127.0.0.1:${port}/api/v1 — urządzenie ${id}`);
  console.log(`Wyślij komendę: curl -X POST http://127.0.0.1:${port}/api/v1/access/unlock -H "content-type: application/json" -d '{"bookingId":"bk-demo","deviceId":"${id}","requestId":"r1"}'`);
});
