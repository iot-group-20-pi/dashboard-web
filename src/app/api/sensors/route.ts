import { errorResponse, querySql, sqlTime } from "@/lib/influx";
import { SENSOR_NUMBER_FIELDS, toSensorPoint, type SensorPoint } from "@/lib/telemetry";
import { SENSOR_RANGES, type SensorRange } from "@/lib/sensor-ranges";

/**
 * GET /api/sensors?range=1h|6h|24h|7d
 *
 * - `series`: rows from the `sensors` table in the range, averaged into time
 *   buckets (so a 7-day chart stays a few hundred points), oldest first.
 * - `latest`: each device's most recent raw row (any age), including `led_on`.
 */
export async function GET(request: Request) {
  const rangeParam = new URL(request.url).searchParams.get("range") ?? "1h";
  if (!Object.hasOwn(SENSOR_RANGES, rangeParam)) {
    return Response.json({ error: "Invalid range" }, { status: 400 });
  }
  const range = SENSOR_RANGES[rangeParam as SensorRange];
  const start = new Date(Date.now() - range.ms);

  const averages = SENSOR_NUMBER_FIELDS.map((f) => `avg(${f}) AS ${f}`).join(", ");
  const columns = `device, time, ${SENSOR_NUMBER_FIELDS.join(", ")}, led_on`;

  try {
    const [rows, latestRows] = await Promise.all([
      querySql(
        `SELECT device, date_bin(INTERVAL '${range.binSeconds} seconds', time) AS bucket, ${averages}
         FROM sensors
         WHERE time >= ${sqlTime(start)}
         GROUP BY device, bucket
         ORDER BY bucket`,
      ),
      querySql(
        `SELECT ${columns} FROM (
           SELECT ${columns}, ROW_NUMBER() OVER (PARTITION BY device ORDER BY time DESC) AS rn
           FROM sensors
         ) WHERE rn = 1`,
      ),
    ]);

    const series = rows.map((r) => toSensorPoint(r, "bucket")).filter((p): p is SensorPoint => p !== null);
    const latest = latestRows.map((r) => toSensorPoint(r, "time")).filter((p): p is SensorPoint => p !== null);

    return Response.json({ rangeStart: start.toISOString(), series, latest });
  } catch (err) {
    return errorResponse(err);
  }
}
