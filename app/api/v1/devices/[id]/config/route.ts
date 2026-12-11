import { requireDevice } from "@/server/auth";
import { now } from "@/server/clock";
import { json, route } from "@/server/http";
import { deviceConfig } from "@/server/services/control";

export const dynamic = "force-dynamic";

/** [v0.4] ESP32: konfiguracja wyjść (GPIO z bazy, bez zmian w firmware). Token urządzenia ograniczony do :id. */
export const GET = route<{ id: string }>(async (req, { id }) => {
  const device = await requireDevice(req, id);
  return json(await deviceConfig(device, now()));
});
