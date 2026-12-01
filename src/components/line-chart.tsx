"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

export type ChartSeries = {
  key: string;
  label: string;
  color: string;
  /** Sorted by t ascending. t = epoch ms. */
  points: { t: number; v: number }[];
};

const HEIGHT = 220;
const MARGIN = { top: 12, bottom: 28, left: 52 };
const INK_SECONDARY = "#666666";
const GRID = "#e7e7e7";
const BASELINE = "#c2c2c2";
const SURFACE = "#ffffff";

function niceStep(raw: number) {
  const pow = 10 ** Math.floor(Math.log10(raw));
  const n = raw / pow;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * pow;
}

function yScaleFor(series: ChartSeries[]) {
  let min = Infinity;
  let max = -Infinity;
  for (const s of series) for (const p of s.points) {
    if (p.v < min) min = p.v;
    if (p.v > max) max = p.v;
  }
  if (!Number.isFinite(min)) return null;
  if (min === max) {
    const pad = Math.abs(min) * 0.05 || 1;
    min -= pad;
    max += pad;
  }
  const step = niceStep((max - min) / 4);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toPrecision(12)));
  return { lo, hi, ticks };
}

const timeFmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
const dayFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const fullFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export default function LineChart({
  title,
  series,
  xMin,
  xMax,
  gapMs,
  format,
}: {
  title: string;
  series: ChartSeries[];
  xMin: number;
  xMax: number;
  /** Lines break where two neighbouring points are further apart than this. */
  gapMs: number;
  format: (v: number) => string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const multi = series.length > 1;
  const marginRight = multi ? 72 : 16;
  const plotW = Math.max(0, width - MARGIN.left - marginRight);
  const plotH = HEIGHT - MARGIN.top - MARGIN.bottom;

  const y = useMemo(() => yScaleFor(series), [series]);
  const xSpan = Math.max(1, xMax - xMin);
  const sx = (t: number) => MARGIN.left + ((t - xMin) / xSpan) * plotW;
  const sy = (v: number) => (y ? MARGIN.top + (1 - (v - y.lo) / (y.hi - y.lo)) * plotH : 0);

  // Every distinct timestamp, for the crosshair to snap to.
  const times = useMemo(() => {
    const set = new Set<number>();
    for (const s of series) for (const p of s.points) set.add(p.t);
    return [...set].sort((a, b) => a - b);
  }, [series]);

  const valueAt = useMemo(() => series.map((s) => new Map(s.points.map((p) => [p.t, p.v]))), [series]);

  const paths = series.map((s) => {
    let d = "";
    let prevT: number | null = null;
    for (const p of s.points) {
      const cmd = prevT === null || p.t - prevT > gapMs ? "M" : "L";
      d += `${cmd}${sx(p.t).toFixed(1)},${sy(p.v).toFixed(1)}`;
      prevT = p.t;
    }
    return d;
  });

  // Direct labels at each line's end, nudged apart so they never overlap.
  const endLabels = multi
    ? series
        .map((s, i) => {
          const last = s.points.at(-1);
          return last ? { i, label: s.label, y: sy(last.v) } : null;
        })
        .filter((l): l is { i: number; label: string; y: number } => l !== null)
        .sort((a, b) => a.y - b.y)
        .map((l, idx, arr) => {
          if (idx > 0 && l.y - arr[idx - 1].y < 14) l.y = arr[idx - 1].y + 14;
          return l;
        })
    : [];

  const multiDay = xSpan > 2 * 86_400_000;
  const xTicks = Array.from({ length: 5 }, (_, i) => xMin + (xSpan * i) / 4);

  const hoverT = hoverIndex !== null ? times[hoverIndex] : null;

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!times.length || plotW <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const t = xMin + ((e.clientX - rect.left - MARGIN.left) / plotW) * xSpan;
    // Binary search for the nearest timestamp.
    let lo = 0;
    let hi = times.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] < t) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && t - times[lo - 1] < times[lo] - t) lo--;
    setHoverIndex(lo);
  };

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    if (!times.length) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      setHoverIndex((i) => {
        const cur = i ?? times.length - 1;
        return Math.min(times.length - 1, Math.max(0, cur + (e.key === "ArrowRight" ? 1 : -1)));
      });
    } else if (e.key === "Escape") {
      setHoverIndex(null);
    }
  };

  const tooltipLeft = hoverT !== null ? sx(hoverT) : 0;
  const flip = tooltipLeft > width - 180;

  return (
    <figure className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-5">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-lg font-semibold text-slate-900">{title}</span>
        {multi && (
          <span className="flex flex-wrap gap-4 text-sm" style={{ color: INK_SECONDARY }}>
            {series.map((s) => (
              <span key={s.key} className="inline-flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-4 rounded" style={{ background: s.color }} />
                {s.label}
              </span>
            ))}
          </span>
        )}
      </figcaption>

      <div ref={wrapRef} className="relative" style={{ height: HEIGHT }}>
        {!y ? (
          <p className="flex h-full items-center justify-center text-sm text-slate-500">No data in this range</p>
        ) : (
          width > 0 && (
            <>
              <svg
                width={width}
                height={HEIGHT}
                className="block touch-none outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                tabIndex={0}
                role="img"
                aria-label={`${title} line chart. Use left and right arrow keys to read values.`}
                onPointerMove={onPointerMove}
                onPointerLeave={() => setHoverIndex(null)}
                onKeyDown={onKeyDown}
                onBlur={() => setHoverIndex(null)}
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {/* Grid + y axis labels */}
                {y.ticks.map((v) => (
                  <g key={v}>
                    <line x1={MARGIN.left} x2={MARGIN.left + plotW} y1={sy(v)} y2={sy(v)} stroke={v === y.lo ? BASELINE : GRID} strokeWidth={1} />
                    <text x={MARGIN.left - 8} y={sy(v)} dy="0.32em" textAnchor="end" fontSize={11} fill={INK_SECONDARY}>
                      {format(v)}
                    </text>
                  </g>
                ))}
                {/* X axis labels */}
                {xTicks.map((t, i) => (
                  <text
                    key={t}
                    x={sx(t)}
                    y={HEIGHT - 8}
                    textAnchor={i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"}
                    fontSize={11}
                    fill={INK_SECONDARY}
                  >
                    {multiDay ? dayFmt.format(t) : timeFmt.format(t)}
                  </text>
                ))}
                {/* Lines */}
                {paths.map((d, i) => (
                  <path key={series[i].key} d={d} fill="none" stroke={series[i].color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                ))}
                {/* Direct labels */}
                {endLabels.map((l) => (
                  <text key={l.i} x={MARGIN.left + plotW + 8} y={l.y} dy="0.32em" fontSize={11} fill={INK_SECONDARY}>
                    {l.label}
                  </text>
                ))}
                {/* Crosshair */}
                {hoverT !== null && (
                  <g pointerEvents="none">
                    <line x1={sx(hoverT)} x2={sx(hoverT)} y1={MARGIN.top} y2={MARGIN.top + plotH} stroke={BASELINE} strokeWidth={1} />
                    {series.map((s, i) => {
                      const v = valueAt[i].get(hoverT);
                      return v === undefined ? null : (
                        <circle key={s.key} cx={sx(hoverT)} cy={sy(v)} r={4} fill={s.color} stroke={SURFACE} strokeWidth={2} />
                      );
                    })}
                  </g>
                )}
              </svg>

              {hoverT !== null && (
                <div
                  className="pointer-events-none absolute top-2 z-10 min-w-36 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-md"
                  style={flip ? { right: width - tooltipLeft + 12 } : { left: tooltipLeft + 12 }}
                >
                  <div className="mb-1 text-xs" style={{ color: INK_SECONDARY }}>
                    {fullFmt.format(hoverT)}
                  </div>
                  {series.map((s, i) => {
                    const v = valueAt[i].get(hoverT);
                    return (
                      <div key={s.key} className="flex items-center gap-2">
                        <span className="inline-block h-0.5 w-3 rounded" style={{ background: s.color }} />
                        <span className="font-semibold text-slate-900">{v === undefined ? "—" : format(v)}</span>
                        {multi && <span style={{ color: INK_SECONDARY }}>{s.label}</span>}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )
        )}
      </div>
    </figure>
  );
}
