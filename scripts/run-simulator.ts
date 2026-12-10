/**
 * npm run sim [-- <deviceId>] — uruchamia symulator SmartGate (packages/device-sim, Agent 3) przeciw
 * lokalnemu backendowi, z tokenem urządzenia z .secrets/device-tokens.json (wygenerowanym przez seed).
 * Token przekazywany przez env procesu potomnego — nie jest wypisywany.
 *   SIM_API_BASE_URL (domyślnie http://localhost:3000), pozostałe SIM_* jak w packages/device-sim/README.md
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const deviceId = process.argv[2] ?? process.env.SIM_DEVICE_ID ?? "dev-hall-01-entrance";
const file = ".secrets/device-tokens.json";
if (!existsSync(file)) {
  console.error(`Brak ${file} — uruchom najpierw \`npm run db:seed\` lub \`npm run demo:reset\`.`);
  process.exit(2);
}
const tokens = JSON.parse(readFileSync(file, "utf8")) as Record<string, string>;
const token = process.env.SIM_DEVICE_TOKEN ?? tokens[deviceId];
if (!token) {
  console.error(`Urządzenie ${deviceId} nie ma tokenu (nie jest HTTP_POLL). Dostępne: ${Object.keys(tokens).join(", ")}.`);
  console.error(`Aby podłączyć symulator do innego urządzenia: SEED_HTTP_POLL_DEVICES=${deviceId} npm run db:seed`);
  process.exit(2);
}
const child = spawn(process.execPath, ["packages/device-sim/src/main.ts"], {
  stdio: "inherit",
  env: {
    ...process.env,
    SIM_DEVICE_ID: deviceId,
    SIM_DEVICE_TOKEN: token,
    SIM_API_BASE_URL: process.env.SIM_API_BASE_URL ?? "http://localhost:3000",
    SIM_STATE_FILE: process.env.SIM_STATE_FILE ?? `.sim-state/${deviceId}.json`,
  },
});
child.on("exit", (code) => process.exit(code ?? 0));
