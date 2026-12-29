/**
 * The wind farms of a project laid on its block of sea: where each turbine stands, how large it is
 * drawn, and the line that goes around each farm. All in the units of the block, x to the right and
 * z to the front when the block is seen from the south.
 */
import type { FarmPlan } from "../../api/types";
import { clamp, mix, smoothstep } from "../../motion";
import { seeded, TAU } from "./numbers";

/** How far from the middle of the block the turbines go, and less when there are few of them */
const REACH = 4.3,
  FEW = 14,
  CLOSER = 0.62;
/** Turbines drawn at most, and the least room for each: closer ones are left out of the drawing */
const MOST = 900,
  ROOM = 0.15;
/** Where the wind goes, on the block */
export const WIND = [0.94, 0.34] as const;

type Spot = readonly [x: number, z: number];
/** A point of the line around a farm, and which way is outside */
export type Border = readonly [x: number, z: number, nx: number, nz: number];

export interface Farm {
  name: string;
  count: number;
  middle: Spot;
  border: Border[];
}
export interface Layout {
  /** For each turbine: x, z, a number of its own, and how late it rises, from 0 to 1 */
  turbines: Float32Array;
  /** Diameter of the rotors */
  size: number;
  farms: Farm[];
}

/** Leaves out the turbines that have not `room` around them. */
function spread(all: Spot[], room: number): Spot[] {
  const kept = new Map<string, Spot[]>(),
    out: Spot[] = [];
  for (const spot of all) {
    const i = Math.floor(spot[0] / room),
      j = Math.floor(spot[1] / room);
    let free = true;
    for (let a = i - 1; free && a <= i + 1; a++)
      for (let b = j - 1; free && b <= j + 1; b++) {
        free = !kept.get(`${a} ${b}`)?.some(([x, z]) => Math.hypot(x - spot[0], z - spot[1]) < room);
      }
    if (!free) continue;
    const cell = `${i} ${j}`,
      there = kept.get(cell);
    if (there) there.push(spot);
    else kept.set(cell, [spot]);
    out.push(spot);
  }
  return out;
}

/** The rounded line around some points, `out` from them. */
function borderOf(points: Spot[], out: number): Border[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: Spot, a: Spot, b: Spot) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Spot[]) => {
    const line: Spot[] = [];
    for (const p of list) {
      while (line.length > 1 && turn(line[line.length - 2], line[line.length - 1], p) <= 0) line.pop();
      line.push(p);
    }
    line.pop();
    return line;
  };
  const corners = [...half(sorted), ...half(sorted.reverse())],
    n = corners.length || 1;
  if (!corners.length) corners.push(sorted[0]);
  const angles = corners.map(([x, z], i) => {
    const next = corners[(i + 1) % n];
    return Math.atan2(-(next[0] - x), next[1] - z);
  });
  return corners.flatMap(([x, z], i) => {
    const from = angles[(i + n - 1) % n];
    let round = n > 1 ? angles[i] - from : TAU;
    while (round < 0) round += TAU;
    const steps = Math.max(2, Math.ceil(round / 0.16));
    return Array.from({ length: steps + 1 }, (_, k): Border => {
      const a = from + (round * k) / steps;
      return [x + Math.cos(a) * out, z + Math.sin(a) * out, Math.cos(a), Math.sin(a)];
    });
  });
}

/** Lays the farms of a project, whose turbines are given from -1 to 1, on its block. */
export function lay(plans: FarmPlan[]): Layout {
  const total = plans.reduce((sum, { turbines }) => sum + turbines.length, 0),
    scale = REACH * (total < FEW ? CLOSER : 1);
  const farms = plans
    .filter(({ turbines }) => turbines.length)
    .map(({ name, turbines }) => ({ name, spots: turbines.map(([x, y]): Spot => [x * scale, y * scale]) }));
  const all = farms.flatMap(({ spots }) => spots);
  let spots = spread(all, ROOM);
  for (let room = ROOM * 1.2; spots.length > MOST; room *= 1.2) spots = spread(all, room);
  const gaps = spots
    .map(([x, z], i) =>
      spots.reduce((least, [a, b], j) => (i === j ? least : Math.min(least, Math.hypot(a - x, b - z))), 9),
    )
    .sort((a, b) => a - b);
  const gap = gaps[Math.floor(spots.length * 0.4)] ?? 1,
    size = clamp(gap * mix(1.42, 1.02, smoothstep(0.35, 0.9, gap)), 0.34, 1);
  const random = seeded(total),
    turbines = new Float32Array(spots.length * 4);
  // the wind crosses the block: the first turbines it meets rise first
  spots.forEach(([x, z], i) =>
    turbines.set([x, z, random() * TAU, ((x * WIND[0] + z * WIND[1]) / scale + 1.1) / 2.2 + random() * 0.08], i * 4),
  );
  return {
    turbines,
    size,
    farms: farms.map(({ name, spots: own }) => {
      const border = borderOf(own, size * 0.62 + 0.1),
        n = border.length;
      return {
        name,
        count: own.length,
        middle: [border.reduce((s, b) => s + b[0], 0) / n, border.reduce((s, b) => s + b[1], 0) / n],
        border,
      };
    }),
  };
}
