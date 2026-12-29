/**
 * The block of sea: its shape, where the eye is, and where its points are on the page. In its own
 * units, ten along a side: its water is at height 0, its middle at (0, 0).
 */
import type { Border } from "./farms";
import { TAU } from "./numbers";
import type { Mesh } from "./turbine";

/** Half its side, the roundness of its corners, the depth of its water and the thickness of its ground */
export const HALF = 5,
  CORNER = 0.5,
  WATER = 1.5,
  GROUND = 1.75;
/** What it stands on */
export const FLOOR = -WATER - GROUND;
/** How far the eye is, and how high the water is over the point it looks at */
export const FAR = 52,
  LIFT = 0.55;

/** The block on the page: its middle and its unit in pixels, how far it is turned, and how high the eye is (radians) */
export interface Pose {
  x: number;
  y: number;
  unit: number;
  turn: number;
  tilt: number;
}

/** Where a point of the block is on the page. */
export function onPage({ x, y, unit, turn, tilt }: Pose, px: number, py: number, pz: number): [number, number] {
  const c = Math.cos(turn),
    s = Math.sin(turn),
    up = py + LIFT,
    side = c * px + s * pz,
    front = c * pz - s * px;
  const far = 1 - (Math.sin(tilt) * up + Math.cos(tilt) * front) / FAR;
  return [x + (side / far) * unit, y - ((Math.cos(tilt) * up - Math.sin(tilt) * front) / far) * unit];
}

/** The point of the water under a point of the page, on the block or beside it. */
export function onWater({ x, y, unit, turn, tilt }: Pose, px: number, py: number): [number, number] | null {
  const c = Math.cos(turn),
    s = Math.sin(turn),
    sin = Math.sin(tilt),
    cos = Math.cos(tilt),
    up = (y - py) / unit,
    slope = sin - (up * cos) / FAR;
  if (slope <= 1e-3) return null;
  const front = (cos * LIFT - up + (up * sin * LIFT) / FAR) / slope,
    side = ((px - x) / unit) * (1 - (sin * LIFT + cos * front) / FAR);
  return [c * side - s * front, s * side + c * front];
}

/** The line around the block: straight sides, round corners. */
const AROUND: Border[] = (() => {
  const straight = HALF - CORNER,
    line: Border[] = [];
  for (let corner = 0; corner < 4; corner++) {
    const from = (corner * TAU) / 4,
      c = Math.round(Math.cos(from)),
      s = Math.round(Math.sin(from));
    const turned = (x: number, z: number): [number, number] => [c * x - s * z, s * x + c * z];
    for (let i = 0; i <= 12; i++) {
      const a = from + (i / 12) * (TAU / 4),
        [x, z] = turned(straight, straight);
      line.push([x + Math.cos(a) * CORNER, z + Math.sin(a) * CORNER, Math.cos(a), Math.sin(a)]);
    }
    for (let i = 1; i < 36; i++) line.push([...turned(straight - (2 * straight * i) / 36, HALF), ...turned(0, 1)]);
  }
  return line;
})();

/** The bed of the sea, uneven */
const bed = (x: number, z: number) =>
  -WATER + WATER * 0.08 * (Math.sin(x * 0.7 + 4) * 0.6 + Math.sin(z * 0.61 + 8) * 0.5 + Math.sin((x + z) * 1.1) * 0.25);

/** Numbers for each point: where it is, which way its side looks, how far it is under the top of its layer */
export const CORNER_POINT = 6;
/** Its faces: from which one, and how many numbers */
export type Part = readonly [from: number, count: number];

/** The faces of a band that closes on itself, its n pairs of points from `first` on. */
export function closeBand(faces: number[], first: number, n: number) {
  for (let i = 0; i < n; i++) {
    const a = first + i * 2,
      b = first + ((i + 1) % n) * 2;
    faces.push(a, b, a + 1, a + 1, b, b + 1);
  }
}

/** The bed, the ground, the sides of the water and its top. */
export function blockMesh(): Mesh & Record<"bed" | "ground" | "sides" | "top", Part> {
  const points: number[] = [],
    faces: number[] = [],
    n = AROUND.length;
  /** A surface inside the line, in rings */
  const flat = (rings: number, high: (x: number, z: number) => number): Part => {
    const from = faces.length,
      middle = points.length / CORNER_POINT;
    points.push(0, high(0, 0), 0, 0, 0, 0);
    for (let r = 1; r <= rings; r++)
      for (const [x, z] of AROUND)
        points.push((x * r) / rings, high((x * r) / rings, (z * r) / rings), (z * r) / rings, 0, 0, 0);
    for (let r = 0; r < rings; r++) {
      for (let i = 0; i < n; i++) {
        const a = middle + 1 + r * n + i,
          b = middle + 1 + r * n + ((i + 1) % n);
        if (r) faces.push(a - n, b, a, a - n, b - n, b);
        else faces.push(middle, b, a);
      }
    }
    return [from, faces.length - from];
  };
  /** A band along the line, from one height to another */
  const band = (high: (x: number, z: number) => number, low: (x: number, z: number) => number): Part => {
    const from = faces.length,
      first = points.length / CORNER_POINT;
    for (const [x, z, nx, nz] of AROUND)
      points.push(x, high(x, z), z, nx, nz, 0, x, low(x, z), z, nx, nz, high(x, z) - low(x, z));
    closeBand(faces, first, n);
    return [from, faces.length - from];
  };
  const parts = {
    bed: flat(14, bed),
    ground: band(bed, () => FLOOR),
    sides: band(() => 0, bed),
    top: flat(1, () => 0),
  };
  return { points: new Float32Array(points), faces: new Uint16Array(faces), ...parts };
}
