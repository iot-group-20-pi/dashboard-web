/**
 * Minimal InfluxDB 3 client for the API routes (server-side only).
 * Uses the SQL HTTP API: POST /api/v3/query_sql {db, q, format: "json"}.
 * Never import this from a "use client" file: it reads the token.
 */

export function getInfluxConfig() {
  const url = process.env.INFLUX_URL;
  const token = process.env.INFLUX_TOKEN;
  const missing = [!url && "INFLUX_URL", !token && "INFLUX_TOKEN"].filter(Boolean);
  if (missing.length) throw new ConfigError(`Missing environment variables: ${missing.join(", ")}`);
  return {
    url: url!.replace(/\/+$/, ""),
    token: token!,
    database: process.env.INFLUX_DATABASE || "main",
    maxRows: Math.max(1, Math.floor(Number(process.env.INFLUX_MAX_ROWS) || 5000)),
  };
}

export class ConfigError extends Error {}

export async function querySql(sql: string): Promise<Record<string, unknown>[]> {
  const cfg = getInfluxConfig();
  const res = await fetch(`${cfg.url}/api/v3/query_sql`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ db: cfg.database, q: sql, format: "json" }),
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`InfluxDB responded ${res.status}: ${text.slice(0, 500)}`);
  if (!text.trim()) return [];
  const body: unknown = JSON.parse(text);
  return Array.isArray(body) ? (body as Record<string, unknown>[]) : [];
}

/**
 * SQL timestamp literal. Only ever built from a Date via toISOString(),
 * so user input can never reach the query text.
 */
export function sqlTime(date: Date) {
  return `'${date.toISOString()}'`;
}

/** Turns an exception into a JSON error response, logging the details server-side. */
export function errorResponse(err: unknown) {
  if (err instanceof ConfigError) return Response.json({ error: err.message }, { status: 500 });
  console.error("InfluxDB query failed:", err);
  return Response.json({ error: "Failed to query InfluxDB" }, { status: 502 });
}
