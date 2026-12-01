import { getBridge, messagesSince, type BridgeMessage, type BrokerState } from "@/lib/mqtt-server";
import { isLiveTopic } from "@/lib/topics";

/**
 * Each stream is closed after this long and the browser's EventSource reconnects
 * (sending Last-Event-ID, so nothing is missed). Bounded requests let the server
 * free everything a request created; a never-ending one grows forever in dev.
 */
const STREAM_LIFETIME_MS = 60_000;
/** Comment line so proxies do not close an idle connection. */
const PING_INTERVAL_MS = 20_000;

/**
 * GET /api/live?topic=status|sensors
 *
 * Server-Sent Events stream of MQTT messages on one topic.
 *   event: state  data: {"state":"connected","error":null}   (broker connection)
 *   event: mqtt   data: "<payload as a JSON string>"           (with an `id:` line)
 */
export async function GET(request: Request) {
  const topic = new URL(request.url).searchParams.get("topic");
  if (!isLiveTopic(topic)) {
    return Response.json({ error: "topic must be status or sensors" }, { status: 400 });
  }
  const lastEventId = request.headers.get("last-event-id");

  const bridge = getBridge();
  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const write = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          cleanup();
        }
      };
      // JSON.stringify keeps each payload on one line, as SSE requires.
      const sendState = (state: BrokerState, error: string | null) =>
        write(`event: state\ndata: ${JSON.stringify({ state, error })}\n\n`);
      const sendMessage = (m: BridgeMessage) => {
        if (m.topic === topic) write(`id: ${m.id}\nevent: mqtt\ndata: ${JSON.stringify(m.payload)}\n\n`);
      };

      const ping = setInterval(() => write(": ping\n\n"), PING_INTERVAL_MS);
      const lifetime = setTimeout(() => cleanup(), STREAM_LIFETIME_MS);

      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(ping);
        clearTimeout(lifetime);
        bridge.events.off("state", sendState);
        bridge.events.off("message", sendMessage);
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      bridge.events.on("state", sendState);
      bridge.events.on("message", sendMessage);
      request.signal.addEventListener("abort", () => cleanup());

      write("retry: 1000\n\n"); // reconnect quickly after the stream ends
      sendState(bridge.state, bridge.error);
      for (const m of messagesSince(topic, lastEventId)) sendMessage(m);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
