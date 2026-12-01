import { errorResponse, getInfluxConfig, querySql, sqlTime } from "@/lib/influx";
import { toStatusPoint, type StatusPoint } from "@/lib/telemetry";

const COLUMNS = "device, time, gate_open, buzzer_on";

/**
 * GET /api/status?start=<ISO date>
 *
 * Returns rows from the `status` table since `start` (or all time), oldest first,
 * plus `previous`: each device's last row before `start`, so the client knows the
 * gate/buzzer state at the start of the range.
 */
export async function GET(request: Request) {
  const startParam = new URL(request.url).searchParams.get("start");
  const start = startParam ? new Date(startParam) : null;
  if (start && Number.isNaN(start.getTime())) {
    return Response.json({ error: "Invalid start date" }, { status: 400 });
  }

  try {
    const { maxRows } = getInfluxConfig();
    const where = start ? `WHERE time >= ${sqlTime(start)}` : "";

    const [rows, before] = await Promise.all([
      // Newest rows first so the LIMIT keeps the most recent data, reversed below.
      querySql(`SELECT ${COLUMNS} FROM status ${where} ORDER BY time DESC LIMIT ${maxRows + 1}`),
      start
        ? querySql(
            `SELECT ${COLUMNS} FROM (
               SELECT ${COLUMNS}, ROW_NUMBER() OVER (PARTITION BY device ORDER BY time DESC) AS rn
               FROM status WHERE time < ${sqlTime(start)}
             ) WHERE rn = 1`,
          )
        : Promise.resolve([]),
    ]);

    const truncated = rows.length > maxRows;
    const points = rows
      .slice(0, maxRows)
      .map((r) => toStatusPoint(r, "time"))
      .filter((p): p is StatusPoint => p !== null)
      .reverse();
    const previous = before.map((r) => toStatusPoint(r, "time")).filter((p): p is StatusPoint => p !== null);

    return Response.json({ points, previous, truncated });
  } catch (err) {
    return errorResponse(err);
  }
}
