/**
 * Data shapes shared by the InfluxDB API routes (server) and the MQTT listener (browser).
 * Field names match the InfluxDB columns and the MQTT JSON payloads.
 */

import { normalizeRoi, type Roi } from "./topics";

/** Table `status`, MQTT topic `status`. */
export type StatusPoint = {
  device: string;
  /** ISO 8601, UTC, millisecond precision */
  time: string;
  gate_open: boolean | null;
  buzzer_on: boolean | null;
  /** True while a train cycle runs. MQTT only (not stored in InfluxDB). */
  gate_closing: boolean | null;
  /** ROI the Pi currently uses. MQTT only (not stored in InfluxDB). */
  roi: Roi | null;
};

/** MQTT topic `notification`: something is inside the ROI during a train cycle. Never stored. */
export type BarricadeNotification = {
  device: string;
  /** When the camera frame was captured. ISO 8601. */
  time: string;
  type: string;
  /** YOLO objects inside the ROI and their counts. */
  objects: Record<string, number>;
  description: string;
  /** false = Gemini failed and `description` is a fallback. */
  geminiOk: boolean;
  roi: Roi | null;
  /** data: URL of the annotated JPEG, or null if missing/invalid. */
  imageUrl: string | null;
};

/** Table `sensors`, MQTT topic `sensors`. */
export type SensorPoint = {
  device: string;
  /** ISO 8601, UTC, millisecond precision */
  time: string;
  temp_dht11: number | null;
  temp_bmp180: number | null;
  humidity: number | null;
  pressure: number | null;
  light: number | null;
  led_on: boolean | null;
};

export const SENSOR_NUMBER_FIELDS = ["temp_dht11", "temp_bmp180", "humidity", "pressure", "light"] as const;
export type SensorNumberField = (typeof SENSOR_NUMBER_FIELDS)[number];

/* ---------- Value normalisation ---------- */

/** Converts a numeric Unix timestamp in s, ms, µs or ns (guessed by magnitude) to ms. */
export function epochToMs(ts: number) {
  if (ts < 1e11) return ts * 1000; // seconds
  if (ts < 1e14) return ts; // milliseconds
  if (ts < 1e17) return ts / 1e3; // microseconds
  return ts / 1e6; // nanoseconds, e.g. 1709572232123456789
}

/**
 * Accepts a numeric epoch (s/ms/µs/ns) or a date string such as InfluxDB 3's
 * "2024-03-04T17:10:32.123456789" (UTC, no zone suffix). Returns ISO 8601 or null.
 */
export function toIsoTime(value: unknown): string | null {
  let date: Date;
  if (typeof value === "number") {
    date = new Date(epochToMs(value));
  } else if (typeof value === "string") {
    const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d+))?\s*(Z|[+-]\d{2}:?\d{2})?$/i.exec(value.trim());
    if (m) {
      // JS dates only hold milliseconds, so cut nanosecond fractions down to 3 digits.
      const fraction = (m[3] ?? "").padEnd(3, "0").slice(0, 3);
      const zone = !m[4] || m[4].toUpperCase() === "Z" ? "Z" : m[4].replace(/^([+-]\d{2})(\d{2})$/, "$1:$2");
      date = new Date(`${m[1]}T${m[2]}.${fraction}${zone}`);
    } else if (/^\d+$/.test(value.trim())) {
      date = new Date(epochToMs(Number(value)));
    } else {
      date = new Date(value);
    }
  } else {
    return null;
  }
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function toBool(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    if (v === "true" || v === "1") return true;
    if (v === "false" || v === "0") return false;
  }
  return null;
}

export function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/* ---------- Row / message parsing ---------- */

type Row = Record<string, unknown>;

/** `timeKey` is "time" for InfluxDB rows and "timestamp" for MQTT payloads. */
export function toStatusPoint(row: Row, timeKey: string): StatusPoint | null {
  const time = toIsoTime(row[timeKey]);
  if (!time) return null;
  return {
    device: row.device == null ? "" : String(row.device),
    time,
    gate_open: toBool(row.gate_open),
    buzzer_on: toBool(row.buzzer_on),
    gate_closing: toBool(row.gate_closing),
    roi: normalizeRoi(row.roi),
  };
}

export function toSensorPoint(row: Row, timeKey: string): SensorPoint | null {
  const time = toIsoTime(row[timeKey]);
  if (!time) return null;
  return {
    device: row.device == null ? "" : String(row.device),
    time,
    temp_dht11: toNumber(row.temp_dht11),
    temp_bmp180: toNumber(row.temp_bmp180),
    humidity: toNumber(row.humidity),
    pressure: toNumber(row.pressure),
    light: toNumber(row.light),
    led_on: toBool(row.led_on),
  };
}

function parseJsonObject(text: string): Row | null {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Row) : null;
  } catch {
    return null;
  }
}

/** Parses an MQTT `status` payload. Falls back to the receive time if `timestamp` is missing. */
export function parseStatusMessage(text: string): StatusPoint | null {
  const row = parseJsonObject(text);
  if (!row) return null;
  return toStatusPoint({ ...row, timestamp: row.timestamp ?? Date.now() }, "timestamp");
}

/** Parses an MQTT `sensors` payload. Falls back to the receive time if `timestamp` is missing. */
export function parseSensorMessage(text: string): SensorPoint | null {
  const row = parseJsonObject(text);
  if (!row) return null;
  return toSensorPoint({ ...row, timestamp: row.timestamp ?? Date.now() }, "timestamp");
}

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Parses an MQTT `notification` payload (web.md). */
export function parseNotificationMessage(text: string): BarricadeNotification | null {
  const row = parseJsonObject(text);
  if (!row) return null;
  const time = toIsoTime(row.timestamp ?? Date.now());
  if (!time) return null;

  const objects: Record<string, number> = {};
  if (row.objects && typeof row.objects === "object") {
    for (const [name, count] of Object.entries(row.objects as Record<string, unknown>)) {
      const n = toNumber(count);
      if (n !== null && n > 0) objects[name] = n;
    }
  }

  // Only build a data: URL from a known image type and plain base64 text.
  const imageType = typeof row.image_type === "string" ? row.image_type.toLowerCase() : "image/jpeg";
  const image = typeof row.image === "string" ? row.image.replace(/\s+/g, "") : "";
  const imageUrl = IMAGE_TYPES.has(imageType) && /^[A-Za-z0-9+/]+=*$/.test(image) ? `data:${imageType};base64,${image}` : null;

  return {
    device: row.device == null ? "" : String(row.device),
    time,
    type: typeof row.type === "string" ? row.type : "roi_object",
    objects,
    description: typeof row.description === "string" ? row.description : "",
    geminiOk: toBool(row.gemini_ok) ?? true,
    roi: normalizeRoi(row.roi),
    imageUrl,
  };
}

/** "1 person, 1 dog" */
export function describeObjects(objects: Record<string, number>) {
  const parts = Object.entries(objects).map(([name, count]) => `${count} ${name}`);
  return parts.length ? parts.join(", ") : "unknown object";
}

/* ---------- Merging fetched + live data ---------- */

/**
 * Combines two point lists into one, oldest first. A point in `b` replaces a
 * point in `a` with the same device and time, so live data never duplicates
 * a row that InfluxDB already returned.
 */
export function mergePoints<T extends { device: string; time: string }>(a: T[], b: T[]): T[] {
  const byKey = new Map<string, T>();
  for (const p of a) byKey.set(`${p.device}\u0000${p.time}`, p);
  for (const p of b) byKey.set(`${p.device}\u0000${p.time}`, p);
  // ISO strings from toISOString() all have the same format, so they sort chronologically.
  return [...byKey.values()].sort((x, y) => (x.time < y.time ? -1 : x.time > y.time ? 1 : 0));
}

/** Sorted unique device names, keeping "" (untagged) last. */
export function listDevices(...lists: { device: string }[][]): string[] {
  const set = new Set<string>();
  for (const list of lists) for (const p of list) set.add(p.device);
  return [...set].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)));
}
