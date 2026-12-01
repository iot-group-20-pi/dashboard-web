import { NotConnectedError, publishCommand } from "@/lib/mqtt-server";
import { isCommand } from "@/lib/topics";

/**
 * POST /api/command  {"command":"gate_open"|"gate_close"|"buzzer_on"|"buzzer_off"}
 * Publishes {"command":…,"from":"web_service","timestamp":<ns>} to the `command` topic.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Body must be JSON" }, { status: 400 });
  }
  const command = (body as { command?: unknown } | null)?.command;
  if (!isCommand(command)) {
    return Response.json({ error: "Unknown command" }, { status: 400 });
  }

  try {
    const payload = await publishCommand(command);
    return Response.json({ ok: true, payload });
  } catch (err) {
    if (err instanceof NotConnectedError) return Response.json({ error: err.message }, { status: 503 });
    console.error("MQTT publish failed:", err);
    return Response.json({ error: "Failed to publish command" }, { status: 502 });
  }
}
