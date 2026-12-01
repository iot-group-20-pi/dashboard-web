"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import LineChart, { type ChartSeries } from "@/components/line-chart";
import { ConnectionBadge, DeviceSelect, Select, formatDate } from "@/components/ui";
import { SENSOR_RANGES, type SensorRange } from "@/lib/sensor-ranges";
import { listDevices, mergePoints, parseSensorMessage, type SensorNumberField, type SensorPoint } from "@/lib/telemetry";
import { SENSORS_TOPIC, useMqtt } from "@/lib/use-mqtt";

type Fetched = { range: SensorRange; series: SensorPoint[]; latest: SensorPoint[] };

const MAX_LIVE_POINTS = 5000;

const RANGE_OPTIONS = (Object.keys(SENSOR_RANGES) as SensorRange[]).map((value) => ({ value, label: SENSOR_RANGES[value].label }));

// Categorical slots 1 and 2 of the reference chart palette (blue, orange).
const SERIES_1 = "#257de0";
const SERIES_2 = "#f47230";

const oneDecimal = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 });
const fmt = (v: number) => oneDecimal.format(v);

const FIELDS: Record<SensorNumberField, { label: string; unit: string }> = {
  temp_dht11: { label: "Temperature (DHT11)", unit: "°C" },
  temp_bmp180: { label: "Temperature (BMP180)", unit: "°C" },
  humidity: { label: "Humidity", unit: "%" },
  pressure: { label: "Pressure", unit: "hPa" },
  light: { label: "Light", unit: "" },
};

function withUnit(v: number | null, unit: string) {
  if (v === null) return "—";
  return unit ? `${fmt(v)} ${unit}` : fmt(v);
}

function toChartPoints(points: SensorPoint[], field: SensorNumberField) {
  const out: { t: number; v: number }[] = [];
  for (const p of points) {
    const v = p[field];
    if (v !== null) out.push({ t: new Date(p.time).getTime(), v });
  }
  return out;
}

function ValueCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-3xl font-semibold text-slate-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

export default function SensorsDashboard() {
  const [range, setRange] = useState<SensorRange>("1h");
  const [fetched, setFetched] = useState<Fetched | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [live, setLive] = useState<SensorPoint[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<string | null>(null);
  // Right edge of the charts. Set on the client only so prerendering stays deterministic.
  const [now, setNow] = useState(0);

  // 1. Load history + latest values from InfluxDB whenever the range changes.
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/sensors?range=${range}`, { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
        setFetched({ range, series: body.series, latest: body.latest });
        setFetchError(null);
        setNow(Date.now());
      })
      .catch((err: Error) => {
        if (err.name !== "AbortError") setFetchError(err.message);
      });
    return () => controller.abort();
  }, [range]);

  // Slide the time window forward even when no messages arrive.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);

  // 2. Live readings from MQTT, merged with the fetched data below.
  const handleMessage = useCallback((payload: string) => {
    const point = parseSensorMessage(payload);
    if (!point) return;
    setLive((prev) => [...prev.slice(-(MAX_LIVE_POINTS - 1)), point]);
    setNow(Date.now());
  }, []);

  const { connection, error: mqttError } = useMqtt(SENSORS_TOPIC, handleMessage);

  // 3. Fetched + live = one continuous series.
  const rangeMs = SENSOR_RANGES[range].ms;
  const xMax = now;
  const xMin = now - rangeMs;

  const all = useMemo(() => mergePoints(fetched?.series ?? [], live), [fetched, live]);
  const devices = useMemo(() => listDevices(all, fetched?.latest ?? []), [all, fetched]);
  const device = selectedDevice !== null && devices.includes(selectedDevice) ? selectedDevice : (devices[0] ?? "");

  const points = useMemo(() => {
    const fromIso = new Date(xMin).toISOString();
    return all.filter((p) => p.device === device && p.time >= fromIso);
  }, [all, device, xMin]);

  const latest = useMemo(() => {
    const fromDb = fetched?.latest.find((p) => p.device === device) ?? null;
    const fromLive = live.findLast((p) => p.device === device) ?? null;
    if (!fromLive) return fromDb;
    if (!fromDb) return fromLive;
    return fromLive.time >= fromDb.time ? fromLive : fromDb;
  }, [fetched, live, device]);

  const charts = useMemo(() => {
    const single = (field: SensorNumberField): ChartSeries[] => [
      { key: field, label: FIELDS[field].label, color: SERIES_1, points: toChartPoints(points, field) },
    ];
    return [
      {
        title: "Temperature (°C)",
        series: [
          { key: "temp_dht11", label: "DHT11", color: SERIES_1, points: toChartPoints(points, "temp_dht11") },
          { key: "temp_bmp180", label: "BMP180", color: SERIES_2, points: toChartPoints(points, "temp_bmp180") },
        ],
      },
      { title: "Humidity (%)", series: single("humidity") },
      { title: "Pressure (hPa)", series: single("pressure") },
      { title: "Light", series: single("light") },
    ];
  }, [points]);

  const loading = !fetched || fetched.range !== range;
  const gapMs = Math.max(SENSOR_RANGES[range].binSeconds * 3000, rangeMs / 50);

  return (
    <div className="flex flex-1 justify-center px-4 py-6 font-sans text-slate-900 sm:px-8">
      <main className="flex w-full max-w-6xl flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold">Sensors</h1>
            <ConnectionBadge state={connection} error={mqttError} />
          </div>
          <div className="flex flex-wrap gap-3">
            <Select label="Time range" value={range} onChange={setRange} options={RANGE_OPTIONS} />
            <DeviceSelect devices={devices} value={device} onChange={setSelectedDevice} />
          </div>
        </div>

        {fetchError && <p className="text-lg text-red-500">Could not load sensor data: {fetchError}</p>}

        {/* Latest values */}
        <section aria-label="Latest values">
          <p className="mb-3 text-sm text-slate-500">Latest reading: {formatDate(latest?.time)}</p>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
            {(Object.keys(FIELDS) as SensorNumberField[]).map((f) => (
              <ValueCard key={f} label={FIELDS[f].label} value={withUnit(latest?.[f] ?? null, FIELDS[f].unit)} />
            ))}
            <ValueCard label="LED" value={latest?.led_on == null ? "—" : latest.led_on ? "ON" : "OFF"} />
          </div>
        </section>

        {/* Charts */}
        <section className={`grid gap-4 transition-opacity lg:grid-cols-2 ${loading ? "opacity-50" : ""}`} aria-busy={loading}>
          {now > 0 &&
            charts.map((c) => (
              <LineChart key={c.title} title={c.title} series={c.series} xMin={xMin} xMax={xMax} gapMs={gapMs} format={fmt} />
            ))}
        </section>

        {/* Table view of the same data */}
        <details className="rounded-2xl border border-slate-200 bg-white p-5">
          <summary className="cursor-pointer text-base font-medium text-slate-700">Show data table ({points.length} rows)</summary>
          <p className="mt-2 text-xs text-slate-500">
            Rows from InfluxDB are {SENSOR_RANGES[range].binSeconds}-second averages; rows received live over MQTT are raw readings.
          </p>
          <div className="mt-3 max-h-96 overflow-auto">
            <table className="w-full text-left text-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
              <thead className="sticky top-0 bg-white text-slate-500">
                <tr>
                  <th className="py-2 pr-4 font-medium">Time</th>
                  {(Object.keys(FIELDS) as SensorNumberField[]).map((f) => (
                    <th key={f} className="py-2 pr-4 text-right font-medium">
                      {FIELDS[f].label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="text-slate-800">
                {points
                  .slice(-500)
                  .reverse()
                  .map((p) => (
                    <tr key={p.time} className="border-t border-slate-100">
                      <td className="py-1.5 pr-4 whitespace-nowrap">{formatDate(p.time)}</td>
                      {(Object.keys(FIELDS) as SensorNumberField[]).map((f) => (
                        <td key={f} className="py-1.5 pr-4 text-right">
                          {withUnit(p[f], FIELDS[f].unit)}
                        </td>
                      ))}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </details>
      </main>
    </div>
  );
}
