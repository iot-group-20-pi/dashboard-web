"use client";

import { useEffect, useRef, useState } from "react";
import type { Command, LiveTopic, Roi } from "./topics";

export type ConnectionState = "connecting" | "connected" | "disconnected" | "error" | "not-configured";

/**
 * Listens to an MQTT topic through the server's /api/live SSE stream and calls
 * `onMessage` with each payload as text. `connection` is the broker state as
 * seen by the server (or "connecting" while the stream itself reconnects).
 */
export function useLive(topic: LiveTopic, onMessage: (payload: string) => void) {
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  const [error, setError] = useState<string | null>(null);
  const onMessageRef = useRef(onMessage);

  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    const source = new EventSource(`/api/live?topic=${topic}`);
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

    source.addEventListener("state", (e) => {
      clearTimeout(reconnectTimer);
      const { state, error } = JSON.parse((e as MessageEvent<string>).data) as { state: ConnectionState; error: string | null };
      setConnection(state);
      setError(error);
    });
    source.addEventListener("mqtt", (e) => {
      onMessageRef.current(JSON.parse((e as MessageEvent<string>).data) as string);
    });
    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) {
        // The server refused the stream; EventSource will not retry.
        setConnection("disconnected");
        setError(null);
        return;
      }
      // The server ends each stream every minute and EventSource reconnects on its own
      // (resuming from the last message id). Only show it if reconnecting takes a while.
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        setConnection("connecting");
        setError(null);
      }, 5000);
    };

    return () => {
      clearTimeout(reconnectTimer);
      source.close();
    };
  }, [topic]);

  return { connection, error };
}

/** Asks the server to publish a command. Returns an error message, or null on success. */
export function sendCommand(command: Command): Promise<string | null> {
  return postJson("/api/command", { command });
}

/** Starts a train cycle on the Pi. Returns an error message, or null on success. */
export function sendTrain(): Promise<string | null> {
  return postJson("/api/train", {});
}

/** Sets the barricade area (retained). Returns an error message, or null on success. */
export function sendRoi(roi: Roi): Promise<string | null> {
  return postJson("/api/roi", roi);
}

async function postJson(url: string, data: unknown): Promise<string | null> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (res.ok) return null;
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    return body.error ?? `Request failed (${res.status})`;
  } catch (err) {
    return (err as Error).message;
  }
}
