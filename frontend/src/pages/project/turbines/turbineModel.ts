/**
 * The wind turbine in three dimensions, as faces in metres (y up, rotor facing +z, foot of the tower
 * at the origin), lit from the upper left: drawn by the turbine type page, by the vertical levels and
 * by the 3D view of the domains.
 */
export type V3 = [number, number, number];
interface Face {
  k: "w" | "n" | "s" | "b";
  c: 0 | 1;
  n: V3;
  p: V3[];
}

const nrm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const crs = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dif = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const LIGHT = nrm([-0.5, 0.78, 0.62]);

// In the 3D views the rotors face the south-west, the prevailing wind of north-western Europe:
// AHEAD points upwind (x east, y north)
const FACING = (225 * Math.PI) / 180;
export const AHEAD: [number, number] = [Math.sin(FACING), Math.cos(FACING)];

/** The faces of a turbine of diameter D and hub height H, its blades turned by th; `sides` around
    the tower and the spinner, fewer where hundreds of them are drawn. */
export function model(
  D: number,
  H: number,
  th: number,
  sides: { tower: number; spinner: number } = { tower: 22, spinner: 14 },
) {
  const R = D / 2,
    F: Face[] = [];
  const rb = Math.max(2.4, D * 0.04),
    rt = rb * 0.62;
  const nh = Math.max(3.2, D * 0.052),
    nw = nh * 0.9,
    nl = Math.max(9, D * 0.17);
  const zf = nl * 0.3,
    rs = nh * 0.62,
    zr = zf + rs * 0.4,
    ht = H - nh * 0.5;
  const NS = sides.tower;
  for (let i = 0; i < NS; i++) {
    const a0 = (i / NS) * 2 * Math.PI,
      a1 = ((i + 1) / NS) * 2 * Math.PI,
      am = (a0 + a1) / 2;
    F.push({
      k: "w",
      c: 1,
      n: nrm([Math.cos(am), 0.06, Math.sin(am)]),
      p: [
        [Math.cos(a0) * rb, 0, Math.sin(a0) * rb],
        [Math.cos(a1) * rb, 0, Math.sin(a1) * rb],
        [Math.cos(a1) * rt, ht, Math.sin(a1) * rt],
        [Math.cos(a0) * rt, ht, Math.sin(a0) * rt],
      ],
    });
  }
  const x0 = -nw / 2,
    x1 = nw / 2,
    y0 = H - nh / 2,
    y1 = H + nh / 2,
    z0 = -nl * 0.7,
    z1 = zf;
  const box: [V3, V3[]][] = [
    [
      [1, 0, 0],
      [
        [x1, y0, z0],
        [x1, y0, z1],
        [x1, y1, z1],
        [x1, y1, z0],
      ],
    ],
    [
      [-1, 0, 0],
      [
        [x0, y0, z0],
        [x0, y1, z0],
        [x0, y1, z1],
        [x0, y0, z1],
      ],
    ],
    [
      [0, 1, 0],
      [
        [x0, y1, z0],
        [x1, y1, z0],
        [x1, y1, z1],
        [x0, y1, z1],
      ],
    ],
    [
      [0, -1, 0],
      [
        [x0, y0, z0],
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y0, z0],
      ],
    ],
    [
      [0, 0, 1],
      [
        [x0, y0, z1],
        [x0, y1, z1],
        [x1, y1, z1],
        [x1, y0, z1],
      ],
    ],
    [
      [0, 0, -1],
      [
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y1, z0],
        [x0, y1, z0],
      ],
    ],
  ];
  box.forEach((b) => F.push({ k: "n", c: 1, n: b[0], p: b[1] }));
  const NC = sides.spinner,
    tip: V3 = [0, H, zf + rs * 1.55];
  for (let i = 0; i < NC; i++) {
    const a0 = (i / NC) * 2 * Math.PI,
      a1 = ((i + 1) / NC) * 2 * Math.PI,
      am = (a0 + a1) / 2;
    F.push({
      k: "s",
      c: 1,
      n: nrm([Math.cos(am), Math.sin(am), 0.65]),
      p: [[Math.cos(a0) * rs, H + Math.sin(a0) * rs, zf], [Math.cos(a1) * rs, H + Math.sin(a1) * rs, zf], tip],
    });
  }
  const c0 = D * 0.034,
    cm = D * 0.062,
    ct = D * 0.012,
    u0 = rs * 0.7;
  const blade = [
    [u0, -c0 / 2],
    [0.2 * R, -cm * 0.32],
    [0.62 * R, -cm * 0.2],
    [R, -ct * 0.45],
    [R, ct * 0.55],
    [0.62 * R, cm * 0.32],
    [0.2 * R, cm * 0.68],
    [u0, c0 / 2],
  ];
  for (let b = 0; b < 3; b++) {
    const a = th + (b * 2 * Math.PI) / 3,
      ca = Math.cos(a),
      sa = Math.sin(a);
    const p = blade.map((q): V3 => [q[0] * ca - q[1] * sa, H + q[0] * sa + q[1] * ca, zr + q[1] * 0.22]);
    F.push({ k: "b", c: 0, n: nrm(crs(dif(p[1], p[0]), dif(p[p.length - 1], p[0]))), p });
  }
  return { F, R, zr };
}

/** How much light a face takes (0.42 in the shade to 1), the light coming from the upper left; a
    blade, thin, is lit on both of its sides. */
export function lit(f: Face): number {
  const dot = f.n[0] * LIGHT[0] + f.n[1] * LIGHT[1] + f.n[2] * LIGHT[2];
  return 0.42 + 0.58 * (f.c ? Math.max(0, dot) : Math.abs(dot));
}

/** The colour of each part before the light: tower, nacelle, spinner, blades. */
export type Tint = Record<Face["k"], readonly [number, number, number]>;

/** The faces seen by a camera, from the farthest to the nearest: rotate turns a direction, place
    puts a point on the drawing (x, y, depth). */
export function shade(
  turbine: ReturnType<typeof model>,
  rotate: (n: V3) => V3,
  place: (p: V3) => V3,
  tint: Tint,
): { p: V3[]; fill: string }[] {
  const faces: { depth: number; p: V3[]; fill: string }[] = [];
  for (const f of turbine.F) {
    if (f.c && rotate(f.n)[2] <= 0.02) continue;
    const p = f.p.map(place);
    const depth = p.reduce((sum, q) => sum + q[2], 0) / p.length;
    const i = lit(f),
      col = tint[f.k];
    faces.push({
      depth,
      p,
      fill: `rgb(${Math.round(col[0] * i)},${Math.round(col[1] * i)},${Math.round(col[2] * i)})`,
    });
  }
  return faces.sort((a, b) => a.depth - b.depth);
}
