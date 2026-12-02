/**
 * Server-side MQTT bridge (Node.js only, never import from "use client" code).
 *
 * The broker from the group docs (mqtt/README.md) is Mosquitto with a single
 * TLS listener on 8883, username/password auth and often a self-signed CA.
 * Browsers cannot open raw MQTT/TLS connections, so the Next.js server holds
 * ONE shared connection and fans messages out to browsers via /api/live (SSE).
 *
 * The connection is started from src/instrumentation.ts at server start-up,
 * NOT inside a request: anything created inside a request inherits that
 * request's async context, which in dev is tracked by React until it ends.
 */

import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import mqtt, { type IClientOptions, type MqttClient } from "mqtt";
import { LIVE_TOPICS, TOPICS, buildCommandPayload, buildRoiPayload, buildTrainPayload, type Command, type Roi } from "./topics";

export type BrokerState = "connecting" | "connected" | "disconnected" | "error" | "not-configured";

export type BridgeMessage = {
  /** "<bootId>-<seq>", used as the SSE event id so reconnecting clients can resume. */
  id: string;
  seq: number;
  topic: string;
  payload: string;
};

type Bridge = {
  client: MqttClient | null;
  state: BrokerState;
  error: string | null;
  /** Random per server start, so ids from before a restart are recognised as stale. */
  bootId: string;
  seq: number;
  /** Most recent messages, oldest first, replayed to clients that reconnect. */
  recent: BridgeMessage[];
  /** Last `status` message per device, so new pages get gate_closing/roi right away. */
  lastStatus: Map<string, BridgeMessage>;
  /** "state" (state, error) and "message" (BridgeMessage) events. */
  events: EventEmitter;
};

/** How many recent messages to keep for replay (covers a few seconds of reconnect). */
const RECENT_LIMIT = 500;

// Kept on globalThis so dev hot-reloads and every route bundle share one connection.
const globalForMqtt = globalThis as typeof globalThis & { __mqttBridge?: Bridge };

function readOptionalFile(path: string | undefined) {
  return path ? readFileSync(path) : undefined;
}

function createBridge(): Bridge {
  const events = new EventEmitter();
  events.setMaxListeners(0); // one listener per open browser tab
  const bridge: Bridge = {
    client: null,
    state: "not-configured",
    error: null,
    bootId: Math.random().toString(36).slice(2, 10),
    seq: 0,
    recent: [],
    lastStatus: new Map(),
    events,
  };

  const setState = (state: BrokerState, error: string | null = null) => {
    if (bridge.state === state && bridge.error === error) return;
    bridge.state = state;
    bridge.error = error;
    events.emit("state", state, error);
  };

  const url = process.env.MQTT_URL;
  if (!url) return bridge;

  let options: IClientOptions;
  try {
    options = {
      username: process.env.MQTT_USERNAME || undefined,
      password: process.env.MQTT_PASSWORD || undefined,
      clientId: `web_service-${Math.random().toString(16).slice(2, 10)}`,
      reconnectPeriod: 3000,
      connectTimeout: 10_000,
      // TLS (mqtts://). CA is needed for a self-signed broker certificate.
      ca: readOptionalFile(process.env.MQTT_CA_FILE),
      // Only if the broker sets require_certificate true (mTLS).
      cert: readOptionalFile(process.env.MQTT_CERT_FILE),
      key: readOptionalFile(process.env.MQTT_KEY_FILE),
      // Certificate name to check when MQTT_URL uses an IP, e.g. "mqtt.server".
      servername: process.env.MQTT_TLS_SERVERNAME || undefined,
    };
  } catch (err) {
    setState("error", `Cannot read MQTT TLS file: ${(err as Error).message}`);
    return bridge;
  }

  bridge.state = "connecting";
  const client = mqtt.connect(url, options);
  bridge.client = client;

  client.on("connect", () => {
    setState("connected");
    client.subscribe([...LIVE_TOPICS], { qos: 1 });
  });
  client.on("reconnect", () => setState("connecting"));
  client.on("close", () => {
    if (bridge.state !== "error") setState("disconnected");
  });
  client.on("error", (err) => {
    console.error("MQTT error:", err.message);
    setState("error", err.message);
  });
  client.on("message", (topic, payload) => {
    const seq = ++bridge.seq;
    const message: BridgeMessage = { id: `${bridge.bootId}-${seq}`, seq, topic, payload: payload.toString() };
    bridge.recent.push(message);
    if (bridge.recent.length > RECENT_LIMIT) bridge.recent.splice(0, bridge.recent.length - RECENT_LIMIT);
    if (topic === TOPICS.status) {
      try {
        const device = (JSON.parse(message.payload) as { device?: unknown }).device;
        bridge.lastStatus.set(device == null ? "" : String(device), message);
      } catch {
        // not JSON: the page ignores it too
      }
    }
    events.emit("message", message);
  });

  return bridge;
}

/** The shared bridge. Normally already started by instrumentation.ts. */
export function getBridge(): Bridge {
  globalForMqtt.__mqttBridge ??= createBridge();
  return globalForMqtt.__mqttBridge;
}

/**
 * Messages on `topic` newer than the SSE `Last-Event-ID` the client sent.
 * Without an id (first connect) or with one from before a restart, returns all
 * buffered messages; the pages drop duplicates by device + timestamp.
 */
export function messagesSince(topic: string, lastEventId: string | null): BridgeMessage[] {
  const bridge = getBridge();
  let after = 0;
  if (lastEventId) {
    const [boot, seq] = lastEventId.split("-");
    if (boot === bridge.bootId && Number.isFinite(Number(seq))) after = Number(seq);
  }
  const messages = bridge.recent.filter((m) => m.topic === topic && m.seq > after);
  if (topic === TOPICS.status && after === 0) {
    // Fresh page: include each device's last status even if it left the buffer.
    const included = new Set(messages.map((m) => m.seq));
    const extra = [...bridge.lastStatus.values()].filter((m) => !included.has(m.seq));
    return [...extra, ...messages].sort((a, b) => a.seq - b.seq);
  }
  return messages;
}

export class NotConnectedError extends Error {}

async function publish(topic: string, payload: string, retain = false): Promise<string> {
  const { client, state, error } = getBridge();
  if (!client?.connected) {
    throw new NotConnectedError(state === "not-configured" ? "MQTT is not configured" : `MQTT is ${state}${error ? `: ${error}` : ""}`);
  }
  await client.publishAsync(topic, payload, { qos: 1, retain });
  return payload;
}

/** Manual control on the `command` topic. Returns the payload that was sent. */
export function publishCommand(command: Command): Promise<string> {
  return publish(TOPICS.command, buildCommandPayload(command));
}

/** Starts a train cycle on the Pi (`train` topic). */
export function publishTrain(): Promise<string> {
  return publish(TOPICS.train, buildTrainPayload());
}

/** Sets the barricade area (`roi` topic), retained so the Pi gets it after reconnecting. */
export function publishRoi(roi: Roi): Promise<string> {
  return publish(TOPICS.roi, buildRoiPayload(roi), true);
}
