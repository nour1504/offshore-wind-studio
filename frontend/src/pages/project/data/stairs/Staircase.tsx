/**
 * The drawing of the staircase: its steps (back pieces, then front ones, each from the lowest to the
 * highest), the spin-up as a hatched ledge, the rail, the dates around it and the step standing out.
 * One step in two is lighter at every level. The colours are in styles.css (--ows-stair-*).
 */
import { memo, useMemo } from "react";

import { CLOCK, HOUR_MS, useFormat } from "../../../../i18n";
import { blocks, detail, type Layer, LAYERS, type Played, type Stairs, type Target, visibleRange } from "./model";
import { drawn, type Geometry, type Shape, slabs } from "./spiral";
import type { Range } from "./view";

/** Dates written around the steps: for every window up to this many in view, then one in two, three... */
const DATES_MOST = 10;
/** The opening: the rail is drawn and the steps rise, from the first date to the last, ms */
export const OPENING = 1100;

function StepFaces({
  shape,
  layer,
  front,
  hatch,
  intro,
  spinLit,
  played,
}: {
  shape: Shape;
  layer: Layer;
  front: boolean;
  hatch: string;
  intro: boolean;
  spinLit: boolean;
  played: Played | null;
}) {
  const pieces = shape.pieces.filter((p) => p.front === front);
  const spin = shape.spin?.front === front ? shape.spin : null;
  if (!pieces.length && !spin) return null;
  // Played: the blocks already computed are lit, the last one arrives, the others wait
  const rank = layer === played?.layer ? played.rank.get(shape.index) : undefined;
  const play = !played
    ? undefined
    : rank === undefined || rank >= played.lit
      ? played.lit === 0
        ? "dim"
        : "off"
      : rank === played.lit - 1
        ? "now"
        : "on";
  return (
    <g
      data-k={`${layer}:${shape.index}`}
      data-play={play}
      className={intro ? "ows-stair ows-stair-in" : "ows-stair"}
      style={intro ? { animationDelay: `${Math.round(shape.at * OPENING * 0.85)}ms` } : undefined}
    >
      {pieces.map((piece, n) => (
        <g key={n}>
          <path d={piece.stringer} fill={front ? "var(--ows-stair-out)" : "var(--ows-stair-in)"} />
          <path d={piece.under} fill="none" stroke="var(--ows-stair-under)" strokeWidth={1} />
          {piece.side && <path d={piece.side} fill="var(--ows-stair-side)" />}
          {piece.riser && <path d={piece.riser} fill="var(--ows-stair-riser)" />}
          <path d={piece.top} fill={shape.index % 2 ? "var(--ows-stair-alt)" : "var(--ows-stair-top)"} />
          {piece.nose && <path d={piece.nose} fill="none" stroke="var(--ows-stair-nose)" strokeWidth={1} />}
        </g>
      ))}
      {spin && (
        <path
          d={spin.d}
          fill={`url(#${hatch})`}
          stroke={spinLit ? "var(--mantine-color-text)" : "var(--ows-muted)"}
          strokeOpacity={spinLit ? 0.9 : 0.5}
          strokeWidth={spinLit ? 1.4 : 0.6}
        />
      )}
    </g>
  );
}

/** The staircase for a part of the period, with its ground and its rail. */
export const Staircase = memo(function Staircase({
  stairs,
  range,
  geometry,
  hatch,
  intro,
  spinLit,
  played,
}: {
  stairs: Stairs;
  range: Range;
  geometry: Geometry;
  hatch: string;
  intro: boolean;
  spinLit: boolean;
  played: Played | null;
}) {
  const shown = detail(stairs, range);
  const all = useMemo(
    () => ({ windows: blocks(stairs, "windows"), months: blocks(stairs, "months"), years: blocks(stairs, "years") }),
    [stairs],
  );
  const part = drawn(range, stairs.typical);
  const layers = LAYERS.filter((layer) => shown[layer] > 0.02).map((layer) => {
    const [a, b] = visibleRange(
      all[layer].map((i) => ({ x0: i.h0, x1: i.h1 })),
      range.t0,
      range.t1,
    );
    return {
      layer,
      opacity: shown[layer],
      shapes: slabs(all[layer].slice(a, b), part, geometry).sort((p, q) => p.z - q.z),
    };
  });
  // The rail runs along the period only (a short period does not fill the turn)
  const from = (range.t0 - part.t0) / (part.t1 - part.t0) - 1e-6;
  const to = (range.t1 - part.t0) / (part.t1 - part.t0) + 1e-6;
  const rail = (front: boolean) =>
    geometry.rail
      .filter((r) => r.front === front && r.from >= from - 1 / 48 && r.to <= to + 1 / 48)
      .map((r, n) => (
        <path
          key={n}
          d={r.d}
          pathLength={1}
          fill="none"
          stroke="var(--ows-stair-rail)"
          strokeWidth={1.1}
          strokeLinecap="round"
          className={intro ? "ows-rail-in" : undefined}
          style={
            intro
              ? {
                  animationDelay: `${Math.round(r.from * OPENING)}ms`,
                  animationDuration: `${Math.max(20, Math.round((r.to - r.from) * OPENING))}ms`,
                }
              : undefined
          }
        />
      ));
  const half = (front: boolean) =>
    layers.map(({ layer, opacity, shapes }) => (
      <g key={`${front}-${layer}`} opacity={opacity}>
        {shapes.map((shape) => (
          <StepFaces
            key={shape.key}
            shape={shape}
            layer={layer}
            front={front}
            hatch={hatch}
            intro={intro}
            spinLit={spinLit}
            played={played}
          />
        ))}
      </g>
    ));
  return (
    <>
      <path d={geometry.shadow} fill={`url(#${hatch}-glow)`} className={intro ? "ows-stair-ground" : undefined} />
      {rail(false)}
      {half(false)}
      {half(true)}
      {rail(true)}
    </>
  );
});

/** The day each window starts, outside the rail, while the windows are told apart; that of the window
    the card is about steps aside for its thread. */
export function Dates({
  stairs,
  range,
  geometry,
  without,
  quiet,
  intro,
}: {
  stairs: Stairs;
  range: Range;
  geometry: Geometry;
  without: number | null;
  quiet: boolean;
  intro: boolean;
}) {
  // The hour too when windows are shorter than a day (several start the same day)
  const day = useFormat().utc({ day: "numeric", month: "short", ...(stairs.typical < 24 && CLOCK) });
  const opacity = detail(stairs, range).windows;
  if (opacity <= 0.6) return null;
  const part = drawn(range, stairs.typical);
  const [a, b] = visibleRange(stairs.steps, range.t0, range.t1);
  const seen = slabs(blocks(stairs, "windows").slice(a, b), part, geometry);
  const every = Math.max(1, Math.ceil(seen.length / DATES_MOST));
  return (
    <g opacity={opacity} pointerEvents="none" className={intro ? "ows-stair-ground" : undefined}>
      <g className="ows-stair-dates" data-quiet={quiet || undefined}>
        {seen
          .filter(({ index }) => index % every === 0 && index !== without && stairs.steps[index].x0 >= part.t0 - 1e-6)
          .map(({ key, index, mark }) => (
            <text
              key={key}
              x={mark.at[0]}
              y={mark.at[1] + 4}
              fontSize={12}
              fill="var(--ows-muted)"
              textAnchor={mark.side > 0.25 ? "start" : mark.side < -0.25 ? "end" : "middle"}
              className="ows-num"
            >
              {day.format(new Date(stairs.origin + stairs.steps[index].x0 * HOUR_MS)).replace(",", "")}
            </text>
          ))}
      </g>
    </g>
  );
}

/** The step under the pointer: lifted, lighter, outlined, its spin-up with it. */
export function Lifted({
  stairs,
  range,
  geometry,
  target,
  hatch,
}: {
  stairs: Stairs;
  range: Range;
  geometry: Geometry;
  target: Target;
  hatch: string;
}) {
  const [shape] = slabs([blocks(stairs, target.layer)[target.index]], drawn(range, stairs.typical), geometry);
  if (!shape) return null;
  return (
    <g pointerEvents="none">
      <g key={`${target.layer}:${target.index}`} className="ows-stair-lift">
        {shape.pieces.map((piece, n) => (
          <path
            key={n}
            d={piece.top}
            fill="var(--ows-stair-lift)"
            fillOpacity={0.22}
            stroke="var(--mantine-color-text)"
            strokeOpacity={0.75}
            strokeWidth={1.3}
            strokeLinejoin="round"
          />
        ))}
        {shape.spin && (
          <path
            d={shape.spin.d}
            fill={`url(#${hatch}-lit)`}
            stroke="var(--mantine-color-text)"
            strokeOpacity={0.85}
            strokeWidth={1.2}
          />
        )}
      </g>
    </g>
  );
}

/** What the drawing fills its faces with: the hatching of a spin-up, the same one lit, the light on the ground. */
export function Fills({ hatch }: { hatch: string }) {
  const lines = (id: string, stroke: string, width: number) => (
    <pattern id={id} width={4} height={4} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width={4} height={4} fill="var(--ows-stair-hatch-bg)" />
      <line x1={0} y1={0} x2={0} y2={4} stroke={stroke} strokeWidth={width} />
    </pattern>
  );
  return (
    <defs>
      {lines(hatch, "var(--ows-stair-hatch)", 1.7)}
      {lines(`${hatch}-lit`, "var(--mantine-color-text)", 1.9)}
      <radialGradient id={`${hatch}-glow`} cx="50%" cy="50%" r="50%">
        <stop offset="0" style={{ stopColor: "var(--ows-stair-glow)" }} />
        <stop offset="1" style={{ stopColor: "var(--ows-stair-glow-edge)" }} />
      </radialGradient>
    </defs>
  );
}
