/** Time ranges offered on the sensors page, and the bucket size used to average each one. */
export const SENSOR_RANGES = {
  "1h": { label: "Last hour", ms: 3_600_000, binSeconds: 15 },
  "6h": { label: "Last 6 hours", ms: 6 * 3_600_000, binSeconds: 60 },
  "24h": { label: "Last 24 hours", ms: 24 * 3_600_000, binSeconds: 300 },
  "7d": { label: "Last 7 days", ms: 7 * 24 * 3_600_000, binSeconds: 1800 },
} as const;

export type SensorRange = keyof typeof SENSOR_RANGES;
