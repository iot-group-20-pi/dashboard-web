/**
 * Runs once when the Next.js server starts.
 * Opens the shared MQTT connection here, outside of any request, so its socket
 * and timers do not live inside (and keep alive) the first request's async context.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getBridge } = await import("./lib/mqtt-server");
    getBridge();
  }
}
