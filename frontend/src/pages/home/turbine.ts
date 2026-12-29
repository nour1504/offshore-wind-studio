/**
 * The turbine of the sea block, one unit from tip to tip: its pile, its tower, its nacelle and its
 * rotor in one drawing, that the graphics card repeats for each turbine of a project.
 */
import { mix, smoothstep } from "../../motion";
import { TAU } from "./numbers";

/** Height of the tower, then where the rotor turns: over it and before it */
const TOWER = 0.92;
export const HUB = [TOWER + 0.012, 0.062] as const;

/** What a point belongs to: its colour, and whether it turns */
const WHITE = 0,
  YELLOW = 1,
  ROTOR = 2;
/** Numbers for each point: where it is, its normal, what it belongs to */
export const POINT = 7;

/** How wide a blade is along its length */
const CHORD = [
  [0, 0.02],
  [0.06, 0.021],
  [0.2, 0.036],
  [0.4, 0.029],
  [0.7, 0.018],
  [0.95, 0.008],
  [1, 0.002],
] as const;
function chord(u: number): number {
  let i = 0;
  while (i < CHORD.length - 2 && u > CHORD[i + 1][0]) i++;
  const [from, a] = CHORD[i],
    [to, b] = CHORD[i + 1];
  return mix(a, b, smoothstep(0, 1, (u - from) / (to - from)));
}

export interface Mesh {
  points: Float32Array;
  faces: Uint16Array;
}

/** `fine`: seen from near; otherwise fewer faces, and all a little thicker. */
export function turbineMesh(fine: boolean): Mesh {
  const points: number[] = [],
    faces: number[] = [],
    sides = fine ? 12 : 6,
    rings = fine ? 10 : 5,
    wide = fine ? 1 : 1.35;
  type Place = (along: number, turn: number) => [x: number, y: number, z: number, nx: number, ny: number, nz: number];
  /** A skin closed on itself, in rows of `around` points */
  const skin = (rows: number, around: number, kind: number, place: Place) => {
    const first = points.length / POINT;
    for (let r = 0; r <= rows; r++)
      for (let k = 0; k < around; k++) points.push(...place(r / rows, (k / around) * TAU), kind);
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < around; k++) {
        const a = first + r * around + k,
          b = first + r * around + ((k + 1) % around);
        faces.push(a, b, a + around, b, b + around, a + around);
      }
    }
    return first;
  };
  const tube = (low: number, high: number, from: number, to: number, kind: number) =>
    skin(1, sides, kind, (v, a) => {
      const r = mix(low, high, v) * wide,
        slope = ((low - high) * wide) / (to - from),
        l = Math.hypot(1, slope);
      return [Math.sin(a) * r, mix(from, to, v), Math.cos(a) * r, Math.sin(a) / l, slope / l, Math.cos(a) / l];
    });
  const ball = (radius: number, high: number, long: number, y: number, z: number, kind: number) =>
    skin(rings, sides, kind, (v, a) => {
      const r = radius * wide,
        out = Math.sin(v * Math.PI),
        n = [Math.cos(a) * out, Math.cos(v * Math.PI), Math.sin(a) * out];
      const l = Math.hypot(n[0], n[1] / high, n[2] / long);
      return [n[0] * r, n[1] * r * high + y, n[2] * r * long + z, n[0] / l, n[1] / high / l, n[2] / long / l];
    });

  tube(0.028, 0.028, -0.4, 0.1, YELLOW);
  tube(0.023, 0.0135, 0.1, TOWER, WHITE);
  tube(0.043, 0.043, 0.096, 0.104, YELLOW);
  skin(1, sides, YELLOW, (v, a) => [Math.sin(a) * 0.043 * wide * v, 0.104, Math.cos(a) * 0.043 * wide * v, 0, 1, 0]);
  ball(0.029, 0.95, 2.5, TOWER, -0.03, WHITE);
  ball(0.026, 1, 1.25, 0, 0, ROTOR);

  // a blade: its sections, each twisted a little less than the one before
  const along = fine ? 14 : 5,
    around = fine ? 8 : 4,
    from = faces.length;
  const first = skin(along, around, ROTOR, (u, a) => {
    const c = chord(u) * wide,
      thick = c * mix(0.62, 0.16, smoothstep(0, 0.3, u)),
      twist = 0.3 * (1 - u) ** 2;
    const x = Math.cos(a) * c * 0.5 - c * 0.12 * smoothstep(0.05, 0.3, u),
      z = Math.sin(a) * thick * 0.5;
    return [
      x * Math.cos(twist) - z * Math.sin(twist),
      0.022 + u * 0.478,
      x * Math.sin(twist) + z * Math.cos(twist) + 0.014 * u * u,
      0,
      0,
      0,
    ];
  });
  const last = points.length / POINT;
  // its normals: those of the faces around each point
  for (let f = from; f < faces.length; f += 3) {
    const [a, b, c] = faces.slice(f, f + 3).map((k) => k * POINT),
      edge = (p: number, k: number) => points[p + k] - points[a + k];
    const n = [0, 1, 2].map(
      (k) => edge(b, (k + 1) % 3) * edge(c, (k + 2) % 3) - edge(b, (k + 2) % 3) * edge(c, (k + 1) % 3),
    );
    for (const p of [a, b, c]) for (let k = 0; k < 3; k++) points[p + 3 + k] -= n[k];
  }
  for (let p = first * POINT; p < last * POINT; p += POINT) {
    const l = Math.hypot(points[p + 3], points[p + 4], points[p + 5]) || 1;
    for (let k = 3; k < 6; k++) points[p + k] /= l;
  }
  // the two others are the same, a third of a turn further each time
  const blade = points.slice(first * POINT, last * POINT),
    skinOf = faces.slice(from);
  for (const third of [1, 2]) {
    const c = Math.cos((third * TAU) / 3),
      s = Math.sin((third * TAU) / 3),
      shift = points.length / POINT - first;
    for (let p = 0; p < blade.length; p += POINT) {
      const [x, y, z, nx, ny, nz, kind] = blade.slice(p, p + POINT);
      points.push(x * c - y * s, x * s + y * c, z, nx * c - ny * s, nx * s + ny * c, nz, kind);
    }
    faces.push(...skinOf.map((k) => k + shift));
  }

  // every face turns the same way, seen from outside
  for (let f = 0; f < faces.length; f += 3) {
    const [a, b, c] = faces.slice(f, f + 3).map((k) => k * POINT),
      edge = (p: number, k: number) => points[p + k] - points[a + k];
    let out = 0;
    for (let k = 0; k < 3; k++)
      out +=
        (edge(b, (k + 1) % 3) * edge(c, (k + 2) % 3) - edge(b, (k + 2) % 3) * edge(c, (k + 1) % 3)) *
        (points[a + 3 + k] + points[b + 3 + k] + points[c + 3 + k]);
    if (out < 0) [faces[f + 1], faces[f + 2]] = [faces[f + 2], faces[f + 1]];
  }
  return { points: new Float32Array(points), faces: new Uint16Array(faces) };
}
