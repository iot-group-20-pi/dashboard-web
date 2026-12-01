"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import mqtt, { type MqttClient } from "mqtt";

// NEXT_PUBLIC_* values are inlined into the browser bundle at build time.
const MQTT_URL = process.env.NEXT_PUBLIC_MQTT_URL;
const MQTT_USERNAME = process.env.NEXT_PUBLIC_MQTT_USERNAME;
const MQTT_PASSWORD = process.env.NEXT_PUBLIC_MQTT_PASSWORD;
export const STATUS_TOPIC = process.env.NEXT_PUBLIC_MQTT_STATUS_TOPIC || "status";
export const SENSORS_TOPIC = process.env.NEXT_PUBLIC_MQTT_SENSORS_TOPIC || "sensors";
const COMMAND_TOPIC = process.env.NEXT_PUBLIC_MQTT_COMMAND_TOPIC || "command";

export const COMMANDS = ["buzzer_off", "buzzer_on", "gate_open", "gate_close"] as const;
export type Command = (typeof COMMANDS)[number];

/** Current Unix time in nanoseconds (microsecond resolution), as a BigInt. */
function nowNanoseconds(): bigint {
  const micros = Math.round((performance.timeOrigin + performance.now()) * 1000);
  return BigInt(micros) * BigInt(1000);
}

/**
 * Builds {"command":"…","from":"web_service","timestamp":<ns>}.
 * The nanosecond timestamp exceeds Number.MAX_SAFE_INTEGER, so it is written
 * into the JSON text directly instead of going through JSON.stringify as a number.
 */
export function buildCommandPayload(command: Command): string {
  return `{"command":${JSON.stringify(command)},"from":"web_service","timestamp":${nowNanoseconds().toString()}}`;
}

export type ConnectionState = "connecting" | "connected" | "disconnected" | "error" | "not-configured";

/**
 * Connects to the broker, subscribes to `topic` and calls `onMessage` with each
 * payload as text. Also exposes `sendCommand` for the command topic.
 */
export function useMqtt(topic: string, onMessage: (payload: string) => void) {
  const [connection, setConnection] = useState<ConnectionState>(MQTT_URL ? "connecting" : "not-configured");
  const [error, setError] = useState<string | null>(null);
  const clientRef = useRef<MqttClient | null>(null);
  const onMessageRef = useRef(onMessage);

  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    if (!MQTT_URL) return;

    const client = mqtt.connect(MQTT_URL, {
      username: MQTT_USERNAME || undefined,
      password: MQTT_PASSWORD || undefined,
      clientId: `dashboard-${Math.random().toString(16).slice(2, 10)}`,
      reconnectPeriod: 3000,
      connectTimeout: 10_000,
    });
    clientRef.current = client;

    client.on("connect", () => {
      setConnection("connected");
      setError(null);
      client.subscribe(topic, { qos: 1 });
    });
    client.on("reconnect", () => setConnection("connecting"));
    client.on("close", () => setConnection((c) => (c === "error" ? c : "disconnected")));
    client.on("error", (err) => {
      setConnection("error");
      setError(err.message);
    });
    client.on("message", (t, payload) => {
      if (t === topic) onMessageRef.current(payload.toString());
    });

    return () => {
      client.end(true);
      clientRef.current = null;
    };
  }, [topic]);

  const sendCommand = useCallback((command: Command) => {
    const client = clientRef.current;
    if (!client?.connected) return false;
    client.publish(COMMAND_TOPIC, buildCommandPayload(command), { qos: 1 });
    return true;
  }, []);

  return { connection, error, sendCommand };
}
