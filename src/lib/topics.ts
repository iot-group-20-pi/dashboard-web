/**
 * MQTT topics and the payloads the website publishes, per the group docs
 * (schema/*.md) and the Raspberry Pi barricade integration (web.md).
 * Safe to import from both server and browser code: no secrets here.
 */

export const TOPICS = {
  status: "status",
  sensors: "sensors",
  notification: "notification",
  command: "command",
  train: "train",
  roi: "roi",
} as const;

/** Topics the browser can listen to through /api/live. */
export const LIVE_TOPICS = ["status", "sensors", "notification"] as const;
export type LiveTopic = (typeof LIVE_TOPICS)[number];

export function isLiveTopic(value: unknown): value is LiveTopic {
  return typeof value === "string" && (LIVE_TOPICS as readonly string[]).includes(value);
}

export const COMMANDS = ["buzzer_off", "buzzer_on", "gate_open", "gate_close"] as const;
export type Command = (typeof COMMANDS)[number];

export function isCommand(value: unknown): value is Command {
  return typeof value === "string" && (COMMANDS as readonly string[]).includes(value);
}

/* ---------- Region of interest (barricade area) ---------- */

/** Rectangle on the camera image, as fractions of the image (0 to 1). */
export type Roi = { x1: number; y1: number; x2: number; y2: number };

export const DEFAULT_ROI: Roi = { x1: 0.25, y1: 0.4, x2: 0.75, y2: 1.0 };

/**
 * Validates and normalises an ROI the same way the Pi does: swaps reversed
 * corners, rejects values outside 0–1 and zero-size rectangles.
 */
export function normalizeRoi(value: unknown): Roi | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const nums = [v.x1, v.y1, v.x2, v.y2].map((n) => (typeof n === "number" ? n : typeof n === "string" ? Number(n) : NaN));
  if (nums.some((n) => !Number.isFinite(n) || n < 0 || n > 1)) return null;
  const [ax, ay, bx, by] = nums;
  const roi = { x1: Math.min(ax, bx), y1: Math.min(ay, by), x2: Math.max(ax, bx), y2: Math.max(ay, by) };
  if (roi.x2 - roi.x1 <= 0 || roi.y2 - roi.y1 <= 0) return null;
  return roi;
}

export function roiEquals(a: Roi | null, b: Roi | null, tolerance = 0.0005) {
  if (!a || !b) return a === b;
  return (["x1", "y1", "x2", "y2"] as const).every((k) => Math.abs(a[k] - b[k]) <= tolerance);
}

/* ---------- Payloads ---------- */

/** Current Unix time in nanoseconds (microsecond resolution), as a BigInt. */
function nowNanoseconds(): bigint {
  const micros = Math.round((performance.timeOrigin + performance.now()) * 1000);
  return BigInt(micros) * BigInt(1000);
}

// The nanosecond timestamps exceed Number.MAX_SAFE_INTEGER, so they are written
// into the JSON text directly instead of going through JSON.stringify as a number.

/**
 * `command`: {"command":"…","from":"web_service","timestamp":<ns>}.
 * The Pi ignores commands older than 30 s; `from` is stored by Telegraf (schema/command.md).
 */
export function buildCommandPayload(command: Command): string {
  return `{"command":${JSON.stringify(command)},"from":"web_service","timestamp":${nowNanoseconds().toString()}}`;
}

/** `train`: starts the train cycle. The Pi ignores it if older than 60 s. */
export function buildTrainPayload(): string {
  return `{"timestamp":${nowNanoseconds().toString()}}`;
}

/** `roi`: published with retain = true so the Pi gets it again after reconnecting. */
export function buildRoiPayload(roi: Roi): string {
  const r = (n: number) => Math.round(n * 10_000) / 10_000;
  return JSON.stringify({ x1: r(roi.x1), y1: r(roi.y1), x2: r(roi.x2), y2: r(roi.y2) });
}
