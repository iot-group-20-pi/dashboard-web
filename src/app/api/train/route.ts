import { NotConnectedError, publishTrain } from "@/lib/mqtt-server";

/**
 * POST /api/train
 * Publishes {"timestamp":<ns>} to the `train` topic, which starts the Pi's train cycle:
 * buzzer on, wait until the ROI is clear, close the gate, re-open after 10 s.
 */
export async function POST() {
  try {
    const payload = await publishTrain();
    return Response.json({ ok: true, payload });
  } catch (err) {
    if (err instanceof NotConnectedError) return Response.json({ error: err.message }, { status: 503 });
    console.error("MQTT publish failed:", err);
    return Response.json({ error: "Failed to publish train message" }, { status: 502 });
  }
}
