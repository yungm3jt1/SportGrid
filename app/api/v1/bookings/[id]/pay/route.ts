import { PayBody } from "@/lib/contracts/api";
import { rateLimit, requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { err } from "@/server/errors";
import { json, parseBody, route } from "@/server/http";
import { payBooking } from "@/server/services/bookings";

export const dynamic = "force-dynamic";

/** Płatność MOCK. Wymaga nagłówka Idempotency-Key lub requestId w body. */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser(req);
  rateLimit(`pay:${user.id}`, 20, 60_000);
  const body = await parseBody(req, PayBody);
  const key = req.headers.get("idempotency-key")?.trim() || body.requestId;
  if (!key || key.length < 8 || key.length > 100) {
    throw err.validation("Wymagany nagłówek Idempotency-Key (8–100 znaków) lub requestId w body");
  }
  return json(await payBooking(user, id, { mockPaymentResult: body.mockPaymentResult, idempotencyKey: key }, now()));
});
