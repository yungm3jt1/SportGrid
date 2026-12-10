// Uruchamiane w każdym workerze vitest przed importami testów.
import { config as loadEnv } from "./load-env";

loadEnv();
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error("TEST_DATABASE_URL nie jest ustawione (patrz .env.example)");
if (!/test/.test(testUrl)) throw new Error("TEST_DATABASE_URL musi wskazywać bazę testową (nazwa zawiera 'test')");
process.env.DATABASE_URL = testUrl;
process.env.DEMO_MODE = "true";
process.env.VIRTUAL_DEVICE_LATENCY_MS = "1000";
process.env.UNLOCK_COMMAND_TTL_MS = "15000";
process.env.DEVICE_OFFLINE_AFTER_MS = "30000";
