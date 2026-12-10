import { ScheduleQuery } from "@/lib/contracts/api";
import { requireUser } from "@/server/auth";
import { now } from "@/server/clock";
import { json, parseQuery, route } from "@/server/http";
import { getSchedule } from "@/server/services/schedule";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const user = await requireUser(req, ["OPERATOR", "SCHOOL"]);
  return json(await getSchedule(user, parseQuery(req, ScheduleQuery), now()));
});
