"use client";

import { useRef, useState, type PointerEvent } from "react";
import { DEFAULT_ROI, normalizeRoi, roiEquals, type Roi } from "@/lib/topics";

const pct = (n: number) => `${(n * 100).toFixed(2)}%`;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const round = (n: number) => Math.round(n * 1000) / 1000;

function RoiBox({ roi, variant, label }: { roi: Roi; variant: "active" | "draft"; label: string }) {
  return (
    <div
      className={`pointer-events-none absolute border-2 ${
        variant === "active" ? "border-red-500 bg-red-500/10" : "border-dashed border-blue-500 bg-blue-500/15"
      }`}
      style={{ left: pct(roi.x1), top: pct(roi.y1), width: pct(roi.x2 - roi.x1), height: pct(roi.y2 - roi.y1) }}
    >
      <span
        className={`absolute left-0 top-0 -translate-y-full rounded-t px-1.5 py-0.5 text-xs font-medium text-white ${
          variant === "active" ? "bg-red-500" : "bg-blue-600"
        }`}
      >
        {label}
      </span>
    </div>
  );
}

/**
 * Draw or type the barricade area (ROI) as fractions of the 16:9 camera image.
 * `current` is the ROI the Pi reports in `status`; saving publishes to `roi`
 * (retained) and the Pi confirms with a new `status`.
 */
export default function RoiEditor({
  current,
  backdropUrl,
  canSend,
  onSave,
}: {
  current: Roi | null;
  backdropUrl: string | null;
  canSend: boolean;
  onSave: (roi: Roi) => Promise<string | null>;
}) {
  /** Unsaved edits; null when not editing. */
  const [draft, setDraft] = useState<Roi | null>(null);
  /** Last ROI sent, until the Pi reports it back. */
  const [pending, setPending] = useState<Roi | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);

  const confirmed = pending !== null && roiEquals(current, pending);
  const waiting = pending !== null && !confirmed ? pending : null;
  const shown = draft ?? waiting; // blue box
  const fields = draft ?? waiting ?? current ?? DEFAULT_ROI; // numbers in the inputs
  const valid = normalizeRoi(fields);

  const pointFrom = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: round(clamp01((e.clientX - rect.left) / rect.width)), y: round(clamp01((e.clientY - rect.top) / rect.height)) };
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStart.current = pointFrom(e);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragStart.current) return;
    const p = pointFrom(e);
    const s = dragStart.current;
    setDraft({ x1: Math.min(s.x, p.x), y1: Math.min(s.y, p.y), x2: Math.max(s.x, p.x), y2: Math.max(s.y, p.y) });
  };
  const onPointerUp = () => {
    dragStart.current = null;
  };

  const setField = (key: keyof Roi, value: string) => {
    const n = Number(value);
    setDraft({ ...fields, [key]: Number.isFinite(n) ? n : 0 });
  };

  const save = async () => {
    if (!valid) return;
    setSaving(true);
    const err = await onSave(valid);
    setSaving(false);
    if (err) {
      setNote(`Cannot send: ${err}`);
    } else {
      setPending(valid);
      setDraft(null);
      setNote(null);
    }
  };

  const changed = draft !== null && valid !== null && !roiEquals(valid, current);

  return (
    <div className="flex flex-col gap-5 lg:flex-row">
      <div className="flex-1">
        <div
          ref={frameRef}
          className="relative aspect-video w-full cursor-crosshair touch-none select-none overflow-hidden rounded-2xl border border-slate-300 bg-white"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          role="application"
          aria-label="Camera frame. Drag to draw the barricade area."
        >
          {backdropUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- data: URL from MQTT, not optimisable
            <img src={backdropUrl} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-fill" draggable={false} />
          ) : (
            <div
              className="absolute inset-0"
              style={{
                backgroundImage:
                  "linear-gradient(to right, #e2e8f0 1px, transparent 1px), linear-gradient(to bottom, #e2e8f0 1px, transparent 1px)",
                backgroundSize: "10% 10%",
              }}
            />
          )}
          {current && <RoiBox roi={current} variant="active" label="Active (from Pi)" />}
          {shown && !roiEquals(shown, current) && <RoiBox roi={shown} variant="draft" label={waiting && !draft ? "Sent, waiting…" : "New"} />}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {backdropUrl
            ? "Background: the latest alert image (it already has the ROI of that moment drawn on it)."
            : "No camera image yet. The latest alert image will appear here as a background."}{" "}
          Drag on the frame to draw a new area.
        </p>
      </div>

      <div className="flex w-full flex-col gap-4 lg:w-72">
        <div className="grid grid-cols-2 gap-3">
          {(["x1", "y1", "x2", "y2"] as const).map((k) => (
            <label key={k} className="flex flex-col gap-1 text-sm text-slate-600">
              {k}
              <input
                type="number"
                min={0}
                max={1}
                step={0.01}
                value={fields[k]}
                onChange={(e) => setField(k, e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-base text-slate-900 outline-none focus:ring-2 focus:ring-blue-500"
                style={{ fontVariantNumeric: "tabular-nums" }}
              />
            </label>
          ))}
        </div>
        <p className="text-xs text-slate-500">Fractions of the image: (0,0) is top-left, (1,1) is bottom-right.</p>
        {draft && !valid && <p className="text-sm text-red-600">Values must be between 0 and 1 and the area cannot be empty.</p>}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={save}
            disabled={!changed || !canSend || saving}
            className="rounded-xl bg-blue-600 px-4 py-2 font-medium text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Sending…" : "Save area"}
          </button>
          <button
            type="button"
            onClick={() => setDraft({ ...DEFAULT_ROI })}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-slate-700 hover:bg-slate-50"
          >
            Default
          </button>
          {draft && (
            <button type="button" onClick={() => setDraft(null)} className="rounded-xl px-4 py-2 text-slate-600 hover:bg-slate-100">
              Cancel
            </button>
          )}
        </div>

        <p className="min-h-5 text-sm" aria-live="polite">
          {note ? (
            <span className="text-red-600">{note}</span>
          ) : waiting ? (
            <span className="text-slate-500">Sent. Waiting for the Pi to confirm in its next status…</span>
          ) : confirmed ? (
            <span className="text-green-700">✓ Confirmed by the Pi</span>
          ) : !current ? (
            <span className="text-slate-500">The active area appears after the Pi&apos;s next status (every 15 s).</span>
          ) : null}
        </p>
      </div>
    </div>
  );
}
