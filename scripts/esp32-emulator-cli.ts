/**
 * CLI EMULATORA TESTOWEGO (nie fizyczny ESP32): `npm run esp32:emu`. Logika w ./esp32-emulator.ts.
 */
import { EMULATOR_BANNER, startEmulator } from "./esp32-emulator";

const deviceId = process.env.EMU_DEVICE_ID;
const deviceToken = process.env.EMU_DEVICE_TOKEN;
if (!deviceId || !deviceToken) {
  console.error("Ustaw EMU_DEVICE_ID i EMU_DEVICE_TOKEN (token z formularza „Zarejestruj ESP32”).");
  process.exit(2);
}
console.log(`*** ${EMULATOR_BANNER} ***`);
const emu = startEmulator({
  baseUrl: process.env.EMU_BASE_URL ?? "http://localhost:3100",
  deviceId,
  deviceToken,
  pollMs: Number(process.env.EMU_POLL_MS ?? 1000),
  heartbeatMs: Number(process.env.EMU_HB_MS ?? 5000),
  firmwareVersion: process.env.EMU_FIRMWARE ?? "emu-1.0.0",
  failNext: process.env.EMU_FAIL_NEXT || null,
});
const shutdown = () => void emu.stop().then(() => process.exit(0));
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
