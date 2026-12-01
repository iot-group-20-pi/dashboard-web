/**
 * MQTT topics and the command payload, per the group docs (schema/*.md).
 * Safe to import from both server and browser code: no secrets here.
 */

export const TOPICS = {
  status: "status",
  sensors: "sensors",
  command: "command",
} as const;

/** Topics the browser can listen to through /api/live. */
export type LiveTopic = "status" | "sensors";

export function isLiveTopic(value: unknown): value is LiveTopic {
  return value === "status" || value === "sensors";
}

export const COMMANDS = ["buzzer_off", "buzzer_on", "gate_open", "gate_close"] as const;
export type Command = (typeof COMMANDS)[number];

export function isCommand(value: unknown): value is Command {
  return typeof value === "string" && (COMMANDS as readonly string[]).includes(value);
}

/** Current Unix time in nanoseconds (microsecond resolution), as a BigInt. */
function nowNanoseconds(): bigint {
  const micros = Math.round((performance.timeOrigin + performance.now()) * 1000);
  return BigInt(micros) * BigInt(1000);
}

/**
 * Builds {"command":"…","from":"web_service","timestamp":<ns>} (schema/command.md).
 * The nanosecond timestamp exceeds Number.MAX_SAFE_INTEGER, so it is written
 * into the JSON text directly instead of going through JSON.stringify as a number.
 */
export function buildCommandPayload(command: Command): string {
  return `{"command":${JSON.stringify(command)},"from":"web_service","timestamp":${nowNanoseconds().toString()}}`;
}
