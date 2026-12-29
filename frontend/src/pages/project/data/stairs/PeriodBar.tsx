/**
 * The whole period, under the staircase: one segment a month (a year past three years), its name
 * under it, the part seen filled and framed. Pointing at a segment points at its step, a click frames
 * it, the part seen can be dragged. Pointer only: the keys move the part seen on the staircase itself.
 */
import { Box } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { useId, useRef } from "react";

import { useFormat } from "../../../../i18n";
import type { Played, Stairs } from "./model";
import type { Limits, Range } from "./view";

const TRACK = 10;
const TOP = 6;
const GAP = 4;
const HEIGHT = 52;

/** The level of its segments. */
export const barLayer = (stairs: Stairs) => (stairs.months.length <= 36 ? "months" : "years");

export function PeriodBar({
  stairs,
  range,
  limits,
  pointed,
  played,
  onPoint,
  onFrame,
  onMove,
}: {
  stairs: Stairs;
  range: Range;
  limits: Limits;
  /** The segment of the step under the pointer, -1 for none */
  pointed: number;
  played: Played | null;
  onPoint: (index: number | null) => void;
  onFrame: (index: number) => void;
  onMove: (range: Range) => void;
}) {
  const f = useFormat();
  const { ref, width } = useElementSize();
  const clip = useId().replace(/:/g, "");
  const press = useRef<{ x: number; range: Range | null; moved: boolean } | null>(null);
  const layer = barLayer(stairs);
  const marks = stairs[layer];
  // The period itself, without the spin-up before it
  const length = limits.span - stairs.spinUp;
  const x = (hours: number) => (Math.max(0, hours - stairs.spinUp) / length) * width;
  const month = f.utc({ month: "short" });
  const name = (time: number) =>
    layer === "months" ? month.format(new Date(time)).replace(".", "") : String(new Date(time).getUTCFullYear());
  // Names only where they fit
  const every = Math.max(1, Math.ceil(34 / Math.max(1, width / marks.length)));
  const zoomed = range.t1 - range.t0 < limits.span - 1e-6;
  const left = x(range.t0);
  const right = x(range.t1);
  const segments = marks.map((mark, n) => {
    const from = x(mark.x0) + (n ? GAP / 2 : 0);
    return { from, width: Math.max(1, x(mark.x1) - (n < marks.length - 1 ? GAP / 2 : 0) - from) };
  });

  const at = (event: React.PointerEvent<SVGSVGElement>) =>
    event.clientX - event.currentTarget.getBoundingClientRect().left;
  const segment = (px: number) => {
    const n = marks.findIndex((mark) => px < x(mark.x1));
    return n < 0 ? marks.length - 1 : n;
  };
  const down = (event: React.PointerEvent<SVGSVGElement>) => {
    const px = at(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    press.current = { x: px, range: zoomed && px >= left - 4 && px <= right + 4 ? range : null, moved: false };
  };
  const move = (event: React.PointerEvent<SVGSVGElement>) => {
    const px = at(event);
    const held = press.current;
    if (!held) return onPoint(segment(px));
    if (!held.moved && Math.abs(px - held.x) < 4) return;
    held.moved = true;
    if (!held.range) return;
    const by = ((px - held.x) / Math.max(1, width)) * length;
    onMove({ t0: held.range.t0 + by, t1: held.range.t1 + by });
  };
  const up = () => {
    const held = press.current;
    press.current = null;
    if (held && !held.moved) onFrame(segment(held.x));
  };

  return (
    <Box ref={ref} className="ows-stairs-bar" style={{ height: HEIGHT }}>
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          aria-hidden="true"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => {
            press.current = null;
          }}
          onPointerLeave={() => onPoint(null)}
        >
          <rect width={width} height={HEIGHT} fill="transparent" />
          {marks.map((mark, n) => {
            const { from, width: w } = segments[n];
            const middle = from + w / 2;
            const rank = played?.layer === layer ? played.rank.get(n) : undefined;
            const done = rank !== undefined && rank < played!.lit;
            const seen = zoomed && Math.min(mark.x1, range.t1) - Math.max(mark.x0, range.t0) > (mark.x1 - mark.x0) / 2;
            const date = new Date(mark.time);
            return (
              <g key={mark.key} className="ows-bar-mark" data-on={n === pointed || seen || undefined}>
                <rect
                  className="ows-bar-part"
                  data-lit={n === pointed || undefined}
                  data-done={done ? (rank === played!.lit - 1 ? "now" : "yes") : undefined}
                  x={from}
                  y={TOP}
                  width={w}
                  height={TRACK}
                  rx={TRACK / 2}
                />
                {n % every === 0 && (
                  <text className="ows-num" x={middle} y={TOP + TRACK + 18} fontSize={12.5} textAnchor="middle">
                    {name(mark.time)}
                  </text>
                )}
                {layer === "months" && (n === 0 || date.getUTCMonth() === 0) && (
                  <text
                    className="ows-bar-year ows-num"
                    x={middle}
                    y={TOP + TRACK + 34}
                    fontSize={11.5}
                    textAnchor="middle"
                  >
                    {date.getUTCFullYear()}
                  </text>
                )}
              </g>
            );
          })}
          {zoomed && (
            <>
              <clipPath id={clip}>
                {segments.map((s, n) => (
                  <rect key={n} x={s.from} y={TOP} width={s.width} height={TRACK} rx={TRACK / 2} />
                ))}
              </clipPath>
              <rect
                className="ows-bar-seen"
                clipPath={`url(#${clip})`}
                x={left}
                y={TOP}
                width={Math.max(4, right - left)}
                height={TRACK}
              />
              <rect
                className="ows-bar-frame"
                x={left - 3}
                y={TOP - 4}
                width={Math.max(10, right - left + 6)}
                height={TRACK + 8}
                rx={(TRACK + 8) / 2}
              />
            </>
          )}
        </svg>
      )}
    </Box>
  );
}
