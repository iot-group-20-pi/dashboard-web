import { NotConnectedError, publishRoi } from "@/lib/mqtt-server";
import { normalizeRoi } from "@/lib/topics";

/**
 * POST /api/roi  {"x1":0.25,"y1":0.4,"x2":0.75,"y2":1}
 * Publishes the barricade area to the `roi` topic with retain = true.
 * Values are fractions of the camera image (0 to 1). The Pi confirms by
 * sending a `status` with the new `roi`.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Body must be JSON" }, { status: 400 });
  }
  const roi = normalizeRoi(body);
  if (!roi) {
    return Response.json({ error: "ROI values must be between 0 and 1 and not zero-size" }, { status: 400 });
  }

  try {
    const payload = await publishRoi(roi);
    return Response.json({ ok: true, payload });
  } catch (err) {
    if (err instanceof NotConnectedError) return Response.json({ error: err.message }, { status: 503 });
    console.error("MQTT publish failed:", err);
    return Response.json({ error: "Failed to publish ROI" }, { status: 502 });
  }
}
