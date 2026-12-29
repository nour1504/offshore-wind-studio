/**
 * The vertical levels drawn on a canvas, the projection done by hand: the page (the column up to the
 * height chosen and its bottom seen close) and the 3D view (the same body over the domains, turned by
 * hand). `m` is the passage from one to the other, 0 for the page, 1 for the 3D view. Each image is
 * drawn from the state of that instant: an image that comes late is never a wrong one.
 * One ring per level; in orange, in both views, the layers whose middle (where the wind is computed)
 * is in the rotor, with a line at each middle: as many lines as the figure "in the rotor".
 */
import { clamp, mix, prefersReducedMotion, smoothstep, watchVisible } from "../../../motion";
import { model, shade, type Tint, type V3 } from "../turbines/turbineModel";
import { levelHover } from "./levelHover";

export interface RotorSize {
  hub_height_m: number;
  rotor_diameter_m: number;
}
/** A footprint as shares of the outer domain (0 to 1, y from the north) */
export interface Footprint {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DrawingOptions {
  /** Heights of the levels, the ground first */
  heights: number[];
  /** Middle of each layer (middles[n] is between heights[n] and heights[n + 1]) */
  middles: number[];
  rotor: RotorSize | null;
  /** Height shown, in metres */
  shown: number;
  cube: boolean;
  curtain: boolean;
  dark: boolean;
  /** The domains, the outer one first, and its depth over its width */
  domains: Footprint[];
  aspect: number;
  words: { level: string; height: string; thickness: string; rotor: string };
  number: (value: number, decimals: number) => string;
}

type P2 = readonly [number, number, ...number[]];
type Body = ReturnType<typeof bodyOf>;
interface Ring {
  n: number;
  y: number;
  fade: number;
  points: V3[];
}
interface Cover {
  y0: number;
  y1: number;
  left: boolean;
}
interface Painting {
  shown: number;
  target: number;
  lift: (metres: number) => number;
  alpha: number;
  sea: number;
  /** 1 in the 3D view: the domains on the ground, the curtain, the place of the turbine */
  cube: number;
  /** 1 when the levels are spread evenly */
  even: number;
}
interface Painted extends Painting {
  rings: Ring[];
  near: number;
  ground: V3[];
  top: number;
}

const TAU = Math.PI * 2;

const TINT: Record<"dark" | "light", Tint> = {
  dark: { w: [214, 222, 217], n: [236, 241, 238], s: [240, 244, 242], b: [242, 246, 244] },
  light: { w: [160, 172, 166], n: [176, 188, 182], s: [182, 194, 188], b: [186, 198, 192] },
};

/** The two shapes of the body, in units of the height shown: half its side, its turn, its tilt. */
const PAGE = { half: 0.145, psi: Math.PI / 4, phi: 0.34, sea: 1.2 };
const CUBE = { half: 0.37, psi: 0.6, phi: 0.46, sea: 1 };
const DISTANCE = 4.6,
  SWAY = 0.05;
/** Speed of the passage between the two views (1/s), and how far the wheel magnifies */
const PASSAGE = 9,
  MAGNIFY_MAX = 3.5;
const CLOSE_HEIGHTS = [200, 300, 400, 500, 600, 800];

/** The height of the close view, under the smallest height shown (1 km): at least twice the blade
    tip and a rotor no wider than the column, as far as that allows. */
const closeHeight = (rotor: RotorSize | null) =>
  rotor
    ? (CLOSE_HEIGHTS.find(
        (v) =>
          v >= 2 * (rotor.hub_height_m + rotor.rotor_diameter_m / 2) && rotor.rotor_diameter_m / v <= 2 * PAGE.half,
      ) ?? 800)
    : 500;

/** A round step giving about four marks. */
function roundStep(span: number): number {
  const raw = span / 4,
    size = 10 ** Math.floor(Math.log10(raw)),
    r = raw / size;
  return (r < 1.5 ? 1 : r < 2.25 ? 2 : r < 3.5 ? 2.5 : r < 7.5 ? 5 : 10) * size;
}

/** A body over its ground (x, z) and up to 1 (y): where its points land on the drawing. */
function bodyOf(hx: number, hz: number, psi: number, phi: number, k: number, cx: number, cy: number) {
  const cp = Math.cos(psi),
    sp = Math.sin(psi),
    cf = Math.cos(phi),
    sf = Math.sin(phi);
  const rotate = (q: V3): V3 => {
    const x = q[0] * cp - q[2] * sp,
      z = q[0] * sp + q[2] * cp;
    return [x, q[1] * cf - z * sf, q[1] * sf + z * cf];
  };
  const at = (p: V3): V3 => {
    const v = rotate([p[0], p[1] - 0.5, p[2]]),
      s = DISTANCE / (DISTANCE - v[2]);
    return [cx + k * v[0] * s, cy - k * v[1] * s, v[2]];
  };
  const ring = (y: number, grow = 1): V3[] => {
    const a = hx * grow,
      b = hz * grow;
    return [
      [-a, y, -b],
      [a, y, -b],
      [a, y, b],
      [-a, y, b],
    ];
  };
  // The upright edge furthest on one side: what is written there touches it. When a turn brings
  // another edge in front, the place slides from one to the other along the side between them
  const feet = ring(0),
    across = ring(0.5).map((p) => at(p)[0]);
  const foot = (sign: number) => {
    const [a, b] = [0, 1, 2, 3].sort((u, v) => sign * (across[v] - across[u]));
    const t = 0.5 * (1 - smoothstep(0, 0.2 * k * Math.max(hx, hz), Math.abs(across[a] - across[b])));
    return [mix(feet[a][0], feet[b][0], t), mix(feet[a][2], feet[b][2], t)] as const;
  };
  const left = foot(-1),
    right = foot(1);
  const side = (sign: -1 | 1, y: number) => {
    const f = sign < 0 ? left : right;
    return at([f[0], y, f[1]]);
  };
  return { hx, hz, k, cx, rotate, at, ring, side, level: (y: number) => at([0, y, 0])[1] };
}

/** The scale and the height that keep a shape of ground radius `r` in its place whatever its turn. */
function fit(r: number, phi: number, width: number, top: number, bottom: number) {
  const cf = Math.cos(phi),
    sf = Math.sin(phi);
  let x1 = 0,
    y0 = Infinity,
    y1 = -Infinity;
  for (let i = 0; i < 48; i++) {
    const x = Math.cos((i / 48) * TAU) * r,
      z = Math.sin((i / 48) * TAU) * r;
    for (const y of [-0.5, 0.5]) {
      const s = DISTANCE / (DISTANCE - (y * sf + z * cf)),
        v = -(y * cf - z * sf) * s;
      x1 = Math.max(x1, x * s);
      y0 = Math.min(y0, v);
      y1 = Math.max(y1, v);
    }
  }
  const k = Math.min(width / (2 * x1), (bottom - top) / (y1 - y0));
  return { k, cy: (top + bottom) / 2 - (k * (y0 + y1)) / 2 };
}

/** A share of the column moved by a loupe at `focus`: what is near it spreads, the rest tightens. */
function magnified(share: number, focus: number, strength: number): number {
  if (strength < 1e-3) return share;
  const grow = (v: number) => ((strength + 1) * v) / (strength * v + 1);
  return share >= focus
    ? focus + (1 - focus) * grow((share - focus) / Math.max(1e-6, 1 - focus))
    : focus - focus * grow((focus - share) / Math.max(1e-6, focus));
}

/** The layers of the rotor: those whose middle is between the two tips of the blades. */
const inRotor = (middle: number, rotor: RotorSize | null) =>
  !!rotor &&
  middle >= rotor.hub_height_m - rotor.rotor_diameter_m / 2 &&
  middle <= rotor.hub_height_m + rotor.rotor_diameter_m / 2;

export interface LevelsDrawing {
  update: (next: DrawingOptions) => void;
  dispose: () => void;
}

/** Draws in `host`, which gives the size, the font and the colours (--ows-levels-*). */
export function mountLevels(host: HTMLElement, first: DrawingOptions): LevelsDrawing {
  let o = first;
  const canvas = document.createElement("canvas"),
    probe = document.createElement("span");
  canvas.className = "ows-levels-canvas";
  probe.hidden = true;
  host.append(canvas, probe);
  const pen = canvas.getContext("2d")!;
  let W = 0,
    H = 0,
    ratio = 1;
  let ink = { green: "", rotor: "", text: "", muted: "", card: "", line: "", font: "" };

  // The passage (m, its speed, where it goes); the turn of the 3D view (psi), its speed once let go,
  // where the keys send it, and the turn of the page nearest to it
  let m = o.cube ? 1 : 0,
    speed = 0,
    psi = CUBE.psi,
    spin = 0,
    aim: number | null = null,
    home = PAGE.psi;
  // The height shown, the levels spread evenly, the loupe and its place, the curtain
  let height = o.shown,
    spread = 0,
    spreadTo = 0,
    loupe = 1,
    loupeTo = 1,
    curtain = o.curtain ? 1 : 0;
  let focus: number | null = null,
    focusTo: number | null = null;
  let time = 0,
    lit = 0,
    pointer: readonly [number, number] | null = null;
  let press: { x: number; psi: number; moved: boolean; track: [number, number][] } | null = null;
  let body: Body | null = null;
  // Something still moves by itself; something changed since the last image; every image until then
  let busy = false,
    dirty = true,
    fresh = true,
    lively = 0;
  const written = [new Map<number, number>(), new Map<number, number>()];

  const colours = () => {
    const read = (name: string) => {
      probe.style.color = `var(${name})`;
      return getComputedStyle(probe).color;
    };
    ink = {
      green: read("--ows-levels-green"),
      rotor: read("--ows-levels-rotor"),
      text: read("--mantine-color-text"),
      muted: read("--ows-muted"),
      card: read("--ows-fold-open"),
      line: read("--ows-help-rule"),
      font: getComputedStyle(host).fontFamily,
    };
  };

  /* ---------------------------------------------------------------------------------- pen */
  const trace = (points: readonly P2[], close = false) => {
    pen.beginPath();
    points.forEach((p, i) => (i ? pen.lineTo(p[0], p[1]) : pen.moveTo(p[0], p[1])));
    if (close) pen.closePath();
  };
  const fill = (points: readonly P2[], colour: string, alpha: number) => {
    if (alpha <= 0.003) return;
    pen.globalAlpha = alpha;
    pen.fillStyle = colour;
    trace(points, true);
    pen.fill();
  };
  const stroke = (
    points: readonly P2[],
    colour: string,
    alpha: number,
    width: number,
    dash: number[] = [],
    close = false,
  ) => {
    if (alpha <= 0.003) return;
    pen.globalAlpha = alpha;
    pen.strokeStyle = colour;
    pen.lineWidth = width;
    pen.setLineDash(dash);
    trace(points, close);
    pen.stroke();
  };
  const write = (
    text: string,
    x: number,
    y: number,
    colour: string,
    alpha: number,
    align: CanvasTextAlign,
    weight = 500,
    size = 12.5,
  ) => {
    if (alpha <= 0.01) return;
    pen.globalAlpha = alpha;
    pen.fillStyle = colour;
    pen.textAlign = align;
    pen.textBaseline = "middle";
    pen.font = `${weight} ${size}px ${ink.font}`;
    pen.fillText(text, x, y + 0.5);
  };

  /* --------------------------------------------------------------------------------- places */
  /** Both columns at the same distance from the middle of the card, the 3D view in its middle.
      Too narrow a card for both at their full height: the room around them gives way first (on
      each side and between them, down to what is written there), what is written staying in the
      middle; only then are they smaller. */
  const layout = () => {
    const top = 14,
      bottom = H - 14,
      tight = W < 500,
      r = PAGE.half * Math.SQRT2;
    const outer = tight ? 62 : 104;
    let left = outer,
      right = outer,
      gap = tight ? 112 : clamp(W - 2 * outer - 380, 172, 240);
    const columnOf = () =>
      fit(r * PAGE.sea, PAGE.phi, Math.max(56, (W - left - right - gap) / 2) * PAGE.sea, top, bottom);
    let column = columnOf();
    const full = fit(r * PAGE.sea, PAGE.phi, Infinity, top, bottom).k;
    if (!tight && column.k < full) {
      // What is written: the ruler on the left, the levels (and the rotor) on the right, both between
      const least = { left: 60, right: o.rotor ? outer : 60, gap: 136 };
      const room = left - least.left + (right - least.right) + (gap - least.gap);
      const share = room > 0 ? Math.min(1, ((full / column.k - 1) * (W - left - right - gap)) / room) : 0;
      left -= (left - least.left) * share;
      right -= (right - least.right) * share;
      gap -= (gap - least.gap) * share;
      column = columnOf();
    }
    const cube = fit(
      CUBE.half * Math.hypot(1, o.aspect),
      CUBE.phi,
      Math.max(80, W - 2 * (tight ? 66 : 88)),
      top,
      bottom,
    );
    return {
      tight,
      column,
      cube,
      apart: (2 * r * column.k + gap) / 2,
      shift: (left - right) / 2,
      flat: tight ? 50 : clamp(gap / 2 - 22, 50, 64),
    };
  };
  /** Where a height stands among the levels, as a count of levels. */
  const rank = (metres: number) => {
    const z = o.heights;
    let n = 0;
    while (n < z.length - 2 && metres > z[n + 1]) n++;
    return n + clamp((metres - z[n]) / Math.max(1e-6, z[n + 1] - z[n]), 0, 1);
  };
  const hot = (n: number) => inRotor(o.middles[n - 1], o.rotor);

  /* -------------------------------------------------------------------------------- one body */
  function paint(b: Body, q: Painting): Painted {
    const z = o.heights,
      { lift, alpha } = q,
      ground = b.ring(0).map(b.at),
      foot = b.ring(0);
    const order = [0, 1, 2, 3];
    const near = order.reduce((a, c) => (ground[c][2] > ground[a][2] ? c : a)),
      far = order.reduce((a, c) => (ground[c][2] < ground[a][2] ? c : a));
    const around = (points: V3[], corner: number) => [
      points[(corner + 3) % 4],
      points[corner],
      points[(corner + 1) % 4],
    ];
    const on = (corner: number, y: number) => b.at([foot[corner][0], y, foot[corner][2]]);
    const end = lift(Math.min(q.shown, z[z.length - 1]));
    // The rings from the ground up; those above the height chosen fade while the view moves
    const rings: Ring[] = [];
    for (let n = 1; n < z.length && z[n] <= q.shown * 1.0005; n++) {
      const y = lift(z[n]);
      rings.push({
        n,
        y,
        fade: z[n] <= q.target * 1.0005 ? 1 : clamp((1.0005 - z[n] / q.shown) / 0.04, 0, 1),
        points: b.ring(y).map(b.at),
      });
    }
    const solid = rings.filter((ring) => ring.fade > 0.5).at(-1)?.y ?? end;

    // The sea, and under the 3D view the domains
    const sea = b.ring(0, q.sea).map(b.at);
    fill(sea, ink.green, 0.12 * alpha);
    stroke(sea, ink.green, 0.38 * alpha, 1, [], true);
    if (q.cube > 0.01) {
      const here = alpha * smoothstep(0.35, 1, q.cube),
        CELLS = 24;
      pen.beginPath();
      for (let i = 1; i < CELLS; i++) {
        const u = -1 + (2 * i) / CELLS;
        const cells: V3[] = [
          [u * b.hx, 0, -b.hz],
          [u * b.hx, 0, b.hz],
          [-b.hx, 0, u * b.hz],
          [b.hx, 0, u * b.hz],
        ];
        cells.map(b.at).forEach((p, n) => (n % 2 ? pen.lineTo(p[0], p[1]) : pen.moveTo(p[0], p[1])));
      }
      pen.globalAlpha = 0.11 * here;
      pen.strokeStyle = ink.green;
      pen.lineWidth = 1;
      pen.setLineDash([]);
      pen.stroke();
      for (const r of o.domains.slice(1)) {
        const sides = [
          [r.x, r.y],
          [r.x + r.w, r.y],
          [r.x + r.w, r.y + r.h],
          [r.x, r.y + r.h],
        ].map(([x, y]) => b.at([(x * 2 - 1) * b.hx, 0, (y * 2 - 1) * b.hz]));
        fill(sides, ink.green, 0.1 * here);
        stroke(sides, ink.text, 0.55 * here, 1.1, [], true);
      }
    }
    stroke([on(far, 0), on(far, end)], ink.green, 0.2 * alpha, 1, [2, 4]);
    for (const ring of rings) {
      stroke(around(ring.points, far), ink.green, 0.16 * alpha * ring.fade, 1);
      if (ring.n === lit) fill(ring.points, ink.green, 0.22 * alpha);
    }

    // The curtain: the layers on a vertical cut that goes back and forth
    const cut = b.hz * 0.96 * Math.sin(time * 0.45);
    const sweep = () => {
      const here = alpha * curtain * smoothstep(0.6, 1, q.cube);
      if (here < 0.01) return;
      const across = (y: number) => [b.at([-b.hx, y, cut]), b.at([b.hx, y, cut])];
      for (const ring of rings) {
        const low = across(lift(z[ring.n - 1])),
          high = across(ring.y);
        fill(
          [low[0], low[1], high[1], high[0]],
          hot(ring.n) ? ink.rotor : ink.green,
          (hot(ring.n) ? 0.3 : ring.n % 2 ? 0.17 : 0.1) * here * ring.fade,
        );
      }
      for (const ring of rings) stroke(across(ring.y), hot(ring.n) ? ink.rotor : ink.green, 0.5 * here * ring.fade, 1);
    };
    // The turbine, at the scale of the body: in the middle of the column, in the innermost domain
    const inner = o.domains.at(-1) ?? { x: 0, y: 0, w: 1, h: 1 };
    const spot = [(inner.x + inner.w / 2) * 2 - 1, (inner.y + inner.h / 2) * 2 - 1].map(
      (v, n) => v * q.cube * (n ? b.hz : b.hx),
    );
    const mill = () => {
      if (!o.rotor) return;
      const { hub_height_m: hub, rotor_diameter_m: diameter } = o.rotor;
      const low = lift(Math.max(0, hub - diameter / 2)),
        high = lift(Math.min(q.shown, hub + diameter / 2));
      const size = mix(diameter, (high - low) * q.shown, q.even),
        axis = mix(hub, ((high + low) / 2) * q.shown, q.even);
      const place = (p: V3) => b.at([spot[0] + p[0] / q.shown, p[1] / q.shown, spot[1] + p[2] / q.shown]);
      pen.globalAlpha = alpha;
      pen.setLineDash([]);
      pen.lineWidth = 0.6;
      for (const face of shade(
        model(size, axis, 0.35 + time * 0.5),
        b.rotate,
        place,
        TINT[o.dark ? "dark" : "light"],
      )) {
        trace(face.p, true);
        pen.fillStyle = pen.strokeStyle = face.fill;
        pen.fill();
        pen.stroke();
      }
    };
    if (b.at([spot[0], 0, cut])[2] < b.at([spot[0], 0, spot[1]])[2]) {
      sweep();
      mill();
    } else {
      mill();
      sweep();
    }

    // The two sides facing us, then the layers of the rotor with their middle, then the levels
    const before = (near + 3) % 4,
      after = (near + 1) % 4;
    const [one, two] = ground[before][0] < ground[after][0] ? [before, after] : [after, before];
    const wall = (a: number, c: number, y0: number, y1: number) => [on(a, y0), on(c, y0), on(c, y1), on(a, y1)];
    fill(wall(one, near, 0, solid), ink.green, 0.07 * alpha);
    fill(wall(near, two, 0, solid), ink.green, 0.03 * alpha);
    const swept = rings.filter((ring) => hot(ring.n));
    for (const ring of swept) {
      const y0 = lift(z[ring.n - 1]);
      fill(wall(one, near, y0, ring.y), ink.rotor, 0.22 * alpha * ring.fade);
      fill(wall(near, two, y0, ring.y), ink.rotor, 0.12 * alpha * ring.fade);
    }
    for (const ring of swept)
      stroke(around(b.ring(lift(o.middles[ring.n - 1])).map(b.at), near), ink.rotor, alpha * ring.fade, 2);
    for (const ring of rings)
      stroke(
        around(ring.points, near),
        ink.green,
        (ring.n === lit ? 1 : 0.62) * alpha * ring.fade,
        ring.n === lit ? 2.4 : 1.1,
      );
    for (const corner of [one, near, two]) {
      stroke([on(corner, 0), on(corner, solid)], ink.green, 0.55 * alpha, 1.1);
      if (end - solid > 0.004) stroke([on(corner, solid), on(corner, end)], ink.green, 0.3 * alpha, 1, [2, 4]);
    }
    // Where the view cuts the column, or the top of the model when it is in view
    const lid = b.ring(end).map(b.at);
    if (end < 0.9995) {
      fill(lid, ink.green, 0.08 * alpha);
      stroke(lid, ink.green, 0.7 * alpha, 1.1, [3, 4], true);
    } else if (end - solid > 0.004) stroke(lid, ink.green, 0.3 * alpha, 1, [2, 4], true);
    return { ...q, rings, near, ground, top: on(far, end)[1] };
  }

  /** The level whose near edge passes closest to a point, 16 px at most (0: none). */
  function hit(q: Painted, x: number, y: number): number {
    const xs = q.ground.map((p) => p[0]);
    if (x < Math.min(...xs) - 4 || x > Math.max(...xs) + 4 || y < q.top - 6 || y > q.ground[q.near][1] + 6) return 0;
    let best = 0,
      distance = 16;
    for (const ring of q.rings) {
      if (ring.fade < 0.5) continue;
      const front = ring.points[q.near];
      for (const other of [ring.points[(q.near + 3) % 4], ring.points[(q.near + 1) % 4]]) {
        const [a, b] = other[0] < front[0] ? [other, front] : [front, other];
        if (x < a[0] - 4 || x > b[0] + 4) continue;
        const u = clamp((x - a[0]) / (b[0] - a[0] || 1), 0, 1),
          d = Math.abs(y - (a[1] + (b[1] - a[1]) * u));
        if (d < distance) {
          distance = d;
          best = ring.n;
        }
      }
    }
    return best;
  }

  /* --------------------------------------------------------------------------------- scales */
  const metres = (v: number, top: number) =>
    v === 0
      ? "0"
      : top > 1500 && (top > 6000 || v % 1000 === 0)
        ? `${o.number(v / 1000, v % 1000 === 0 ? 0 : 1)} km`
        : `${o.number(v, 0)} m`;

  /** On the left the ruler, at round heights; on the right each level at its own height. */
  function scales(b: Body, q: Painted, index: number, dt: number, cover: Cover | null, above: number, quiet: boolean) {
    const r = Math.hypot(b.hx, b.hz) * b.k * 1.01,
      xl = b.cx - r - 9,
      xr = b.cx + r + 9;
    const covered = (y: number, left: boolean) =>
      !!cover && cover.left === left && y > cover.y0 - 8 && y < cover.y1 + 8;
    const ruler = q.alpha * (1 - q.even);
    for (let v = 0, step = roundStep(q.target); v <= q.target + 1e-6 && v / q.shown <= 1.0005; v += step) {
      const p = b.side(-1, q.lift(v));
      if (covered(p[1], true)) continue;
      stroke([[xl, p[1]], p], ink.muted, 0.75 * ruler, 1);
      write(metres(v, q.target), xl - 6, p[1], ink.muted, ruler, "right");
    }
    // The levels are written where there is room, never two on one another, the one read first
    const keep = new Set<number>(),
      room = q.target > 1500 ? 23 : 16;
    if (!quiet) {
      const foot = above ? b.level(q.lift(above)) : Infinity;
      const places = q.rings
        .filter((ring) => ring.fade > 0.5)
        .map((ring) => ({ n: ring.n, y: b.level(ring.y) }))
        .filter((place) => foot - place.y > 10);
      const read = places.find((place) => place.n === lit)?.y;
      let last = -Infinity;
      for (const { n, y } of places.reverse()) {
        if (n !== lit && (y - last < room || (read !== undefined && Math.abs(y - read) < room))) continue;
        keep.add(n);
        last = Math.max(last, y);
      }
    }
    for (const ring of q.rings) {
      const want = keep.has(ring.n) ? 1 : 0,
        now = written[index].get(ring.n) ?? 0;
      const next = fresh || Math.abs(want - now) < 0.01 ? want : now + (want - now) * (1 - Math.exp(-dt * 14));
      written[index].set(ring.n, next);
      if (next !== want) busy = true;
      const alpha = next * q.alpha * ring.fade,
        read = ring.n === lit,
        p = b.side(1, ring.y);
      if (alpha < 0.01 || covered(p[1], false)) continue;
      stroke([p, [xr, p[1]]], ink.green, (read ? 1 : 0.62) * alpha, read ? 1.8 : 1.1);
      pen.globalAlpha = alpha;
      pen.fillStyle = ink.green;
      pen.beginPath();
      pen.arc(p[0], p[1], read ? 2.6 : 1.8, 0, TAU);
      pen.fill();
      const v = o.heights[ring.n];
      write(
        q.target > 6000 && v >= 1000 ? `${o.number(v / 1000, 1)} km` : `${o.number(v, 0)} m`,
        xr + 6,
        p[1],
        ink.text,
        alpha,
        "left",
        read ? 700 : 500,
        read ? 13.5 : 12.5,
      );
    }
    return xr;
  }

  /* -------------------------------------------------------------------------------- an image */
  /** Towards a value, as fast whatever the number of images a second. */
  const ease = (now: number, want: number, dt: number, rate: number) => {
    const next = fresh ? want : now + (want - now) * (1 - Math.exp(-dt * rate));
    if (Math.abs(next - want) < 1e-3) return want;
    busy = true;
    return next;
  };

  function advance(dt: number) {
    busy = false;
    fresh = fresh || prefersReducedMotion();
    // The passage: a spring without rebound. It leaves and lands at no speed, both ways, and turns
    // back from where it is when the view is changed again on the way
    const to = o.cube ? 1 : 0,
      x = m - to;
    if (fresh || (Math.abs(x) < 2e-4 && Math.abs(speed) < 2e-3)) {
      m = to;
      speed = 0;
    } else {
      const pull = speed + PASSAGE * x,
        fade = Math.exp(-PASSAGE * dt);
      m = to + (x + pull * dt) * fade;
      speed = (speed - PASSAGE * pull * dt) * fade;
      busy = true;
    }
    // Another height slides to its place, evenly on a logarithmic scale
    const next = o.shown * Math.exp(Math.log(height / o.shown) * Math.exp(-dt * 7));
    if (fresh || Math.abs(next / o.shown - 1) < 0.002) height = o.shown;
    else {
      height = next;
      busy = true;
    }
    spread = ease(spread, spreadTo, dt, 8);
    loupe = ease(loupe, loupeTo, dt, 14);
    curtain = ease(curtain, o.curtain ? 1 : 0, dt, 9);
    if (focusTo !== null) focus = focus === null ? focusTo : ease(focus, focusTo, dt, 14);
    // The turn: under the hand it is the hand; let go, it lands softly
    if (!press) {
      if (aim !== null) {
        psi = ease(psi, aim, dt, 12);
        if (psi === aim) aim = null;
      } else if (!fresh && Math.abs(spin) > 0.004) {
        const T = 0.13;
        psi += spin * T * (1 - Math.exp(-dt / T));
        spin *= Math.exp(-dt / T);
        busy = true;
      } else spin = 0;
    }
    if (!prefersReducedMotion()) time += dt;
  }

  function draw(dt: number) {
    if (!W || !H || o.heights.length < 2) return;
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.clearRect(0, 0, W, H);
    pen.lineJoin = pen.lineCap = "round";
    const place = layout(),
      beside = 1 - smoothstep(0, 0.34, m),
      sway = SWAY * Math.sin(time * 0.42) * (1 - m);
    const even = spread * m,
      count = Math.max(1e-3, rank(Math.min(height, o.heights[o.heights.length - 1])));
    const eye = focus ?? (o.rotor ? rank(o.rotor.hub_height_m) / count : 0);
    const lift = (v: number) =>
      even < 1e-3 ? v / height : mix(v / height, magnified(clamp(rank(v) / count, 0, 1), eye, loupe - 1), even);
    const close = closeHeight(o.rotor);
    const whole = bodyOf(
      mix(PAGE.half, CUBE.half, m),
      mix(PAGE.half, CUBE.half * o.aspect, m),
      mix(home, psi, m) + sway,
      mix(PAGE.phi, CUBE.phi, m),
      mix(place.column.k, place.cube.k, m),
      W / 2 + (place.shift - place.apart) * (1 - m),
      mix(place.column.cy, place.cube.cy, m),
    );
    const bottom = bodyOf(
      PAGE.half,
      PAGE.half,
      PAGE.psi - sway,
      PAGE.phi,
      place.column.k,
      W / 2 + place.shift + place.apart + 36 * m,
      place.column.cy,
    );
    body = whole;

    // The close view tied to the bottom of the column, from edge to edge and the same on both sides:
    // flat along what is written on each side, one curve in the middle
    if (beside > 0.01) {
      const a0 = whole.side(1, 0),
        a1 = whole.side(1, Math.min(1, close / height)),
        b0 = bottom.side(-1, 0),
        b1 = bottom.side(-1, 1);
      const xa = a0[0] + place.flat,
        xb = b0[0] - place.flat,
        bend = (xb - xa) * 0.62;
      const there = (a: V3, b: V3) => pen.bezierCurveTo(xa + bend, a[1], xb - bend, b[1], xb, b[1]);
      pen.globalAlpha = (o.dark ? 0.045 : 0.05) * beside;
      pen.fillStyle = ink.text;
      pen.beginPath();
      pen.moveTo(a1[0], a1[1]);
      pen.lineTo(xa, a1[1]);
      there(a1, b1);
      pen.lineTo(b1[0], b1[1]);
      pen.lineTo(b0[0], b0[1]);
      pen.lineTo(xb, b0[1]);
      pen.bezierCurveTo(xb - bend, b0[1], xa + bend, a0[1], xa, a0[1]);
      pen.lineTo(a0[0], a0[1]);
      pen.closePath();
      pen.fill();
      pen.globalAlpha = 0.6 * beside;
      pen.strokeStyle = ink.muted;
      pen.lineWidth = 1;
      pen.setLineDash([3, 4]);
      pen.beginPath();
      pen.moveTo(xa, a1[1]);
      there(a1, b1);
      pen.moveTo(xa, a0[1]);
      there(a0, b0);
      pen.stroke();
    }
    const seen = paint(whole, {
      shown: height,
      target: o.shown,
      lift,
      alpha: 1,
      sea: mix(PAGE.sea, CUBE.sea, m),
      cube: m,
      even,
    });
    const near =
      beside > 0.01
        ? paint(bottom, {
            shown: close,
            target: close,
            lift: (v) => v / close,
            alpha: beside,
            sea: PAGE.sea,
            cube: 0,
            even: 0,
          })
        : null;

    // The level under the pointer, found again on each image (the columns move under a still pointer)
    // and shared with the 3D view of the domains, which lights it too
    const was = lit,
      still = m < 0.02 || m > 0.98;
    lit =
      !still || press?.moved
        ? 0
        : pointer
          ? hit(seen, pointer[0], pointer[1]) || (near ? hit(near, pointer[0], pointer[1]) : 0)
          : (levelHover.get() ?? 0);
    if (pointer) levelHover.set(lit || null);
    if (was !== lit) busy = true;
    const tip =
      lit && pointer && m < 0.02
        ? { w: 146, h: 78, x: W / 2 + place.shift - 73, y: clamp(pointer[1] - 39, 4, H - 82) }
        : null;
    const cover = (left: boolean): Cover | null => tip && { y0: tip.y, y1: tip.y + tip.h, left };
    // What the close view reads is not written twice, unless it is most of the column
    scales(
      whole,
      seen,
      0,
      dt,
      cover(false),
      m < 0.4 && close <= o.shown / 2 ? close : 0,
      (m > 0.4 && m < 0.6) || (place.tight && m < 0.4),
    );
    if (near) {
      const x = scales(bottom, near, 1, dt, cover(true), 0, false) + 52;
      if (o.rotor) {
        const { hub_height_m: hub, rotor_diameter_m: diameter } = o.rotor;
        const y0 = bottom.side(1, (hub - diameter / 2) / close)[1],
          y1 = bottom.side(1, (hub + diameter / 2) / close)[1];
        stroke(
          [
            [x - 4, y1],
            [x, y1],
            [x, y0],
            [x - 4, y0],
          ],
          ink.rotor,
          beside,
          1.6,
        );
        if (!place.tight) write(o.words.rotor, x + 8, (y0 + y1) / 2, ink.rotor, beside, "left", 600, 13);
      }
    }
    if (tip) {
      const { x, y, w, h } = tip,
        r = 12;
      pen.globalAlpha = 1;
      pen.fillStyle = ink.card;
      pen.strokeStyle = ink.line;
      pen.lineWidth = 1;
      pen.setLineDash([]);
      pen.beginPath();
      pen.moveTo(x + r, y);
      pen.arcTo(x + w, y, x + w, y + h, r);
      pen.arcTo(x + w, y + h, x, y + h, r);
      pen.arcTo(x, y + h, x, y, r);
      pen.arcTo(x, y, x + w, y, r);
      pen.closePath();
      pen.fill();
      pen.stroke();
      write(`${o.words.level} ${lit + 1}`, x + 15, y + 20, ink.text, 1, "left", 600, 14);
      write(`${o.words.height}  ${o.number(o.heights[lit], 0)} m`, x + 15, y + 40, ink.muted, 1, "left", 500, 13);
      write(
        `${o.words.thickness}  ${o.number(o.heights[lit] - o.heights[lit - 1], 0)} m`,
        x + 15,
        y + 60,
        ink.muted,
        1,
        "left",
        500,
        13,
      );
    }
    pen.globalAlpha = 1;
    fresh = false;
  }

  /* ----------------------------------------------------------------------------------- clock */
  // Every image while something moves, 30 a second at rest, none out of sight
  let raf = 0,
    last = 0,
    drawn = -Infinity;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (window.devicePixelRatio !== screen) resize();
    const moving = busy || dirty || !!press || now < lively;
    if (!moving && (prefersReducedMotion() || now - drawn < 30)) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
    last = drawn = now;
    dirty = false;
    advance(dt);
    draw(dt);
  };
  const run = (on: boolean) => {
    if (on && !raf) {
      last = 0;
      raf = requestAnimationFrame(frame);
    } else if (!on && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };
  let screen = window.devicePixelRatio;
  const resize = () => {
    screen = window.devicePixelRatio;
    if (!host.clientWidth || !host.clientHeight) return;
    W = host.clientWidth;
    H = host.clientHeight;
    ratio = clamp(screen || 1, 1, 3);
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    draw(0);
  };

  /* ------------------------------------------------------------------------------------ hand */
  const point = (event: MouseEvent): [number, number] => {
    const box = canvas.getBoundingClientRect();
    return [((event.clientX - box.left) * W) / (box.width || 1), ((event.clientY - box.top) * H) / (box.height || 1)];
  };
  const follow = () => {
    if (spreadTo < 1 || loupeTo <= 1.01 || !pointer || !body) return;
    const y0 = body.level(0),
      y1 = body.level(1);
    focusTo = clamp((pointer[1] - y0) / (y1 - y0), 0, 1);
  };
  const toggleSpread = () => {
    spreadTo = spreadTo ? 0 : 1;
    loupeTo = 1;
    focusTo = null;
    if (spreadTo) focus = null;
    dirty = true;
  };
  const down = (event: PointerEvent) => {
    if (event.button) return;
    pointer = point(event);
    dirty = true;
    if (!o.cube) return;
    press = { x: pointer[0], psi, moved: false, track: [[event.timeStamp, psi]] };
    spin = 0;
    aim = null;
    canvas.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    pointer = point(event);
    dirty = true;
    if (!press) return follow();
    // Past 3 px it is a turn, counted from there: no step at the start
    if (!press.moved) {
      if (Math.abs(pointer[0] - press.x) < 3) return;
      press.moved = true;
      press.x = pointer[0];
      host.dataset.turning = "";
    }
    // The corner in front stays under the pointer
    psi = press.psi - (pointer[0] - press.x) / (Math.hypot(CUBE.half, CUBE.half * o.aspect) * (body?.k ?? 300));
    press.track.push([event.timeStamp, psi]);
    while (press.track.length > 2 && event.timeStamp - press.track[0][0] > 90) press.track.shift();
  };
  const up = (event: PointerEvent) => {
    const held = press;
    press = null;
    delete host.dataset.turning;
    if (!held) return;
    if (!held.moved) return void (event.type === "pointerup" && toggleSpread());
    const [t0, from] = held.track[0],
      [t1, to] = held.track[held.track.length - 1],
      dt = (t1 - t0) / 1000;
    spin = held.track.length > 2 && dt > 0.01 && event.timeStamp - t1 < 60 ? clamp((to - from) / dt, -5, 5) : 0;
    dirty = true;
  };
  const leave = () => {
    if (press) return;
    pointer = null;
    levelHover.set(null);
    dirty = true;
  };
  // Once spread, the wheel magnifies; at either end the page scrolls as usual
  const wheel = (event: WheelEvent) => {
    if (!o.cube || spreadTo < 1) return;
    const next = clamp(
      loupeTo * Math.exp(-(event.deltaMode === 1 ? event.deltaY * 33 : event.deltaY) * 0.0015),
      1,
      MAGNIFY_MAX,
    );
    if (Math.abs(next - loupeTo) < 1e-3) return;
    event.preventDefault();
    loupeTo = next;
    dirty = true;
    follow();
  };
  const key = (event: KeyboardEvent) => {
    if (!o.cube || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      spin = 0;
      aim = (aim ?? psi) + (event.key === "ArrowLeft" ? 0.2 : -0.2);
    } else if (spreadTo && (event.key === "ArrowUp" || event.key === "ArrowDown"))
      loupeTo = clamp(loupeTo * (event.key === "ArrowUp" ? 1.2 : 1 / 1.2), 1, MAGNIFY_MAX);
    else if (event.key === "Enter" || event.key === " ") {
      if (!event.repeat) toggleSpread();
    } else return;
    event.preventDefault();
    dirty = true;
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("pointerleave", leave);
  canvas.addEventListener("wheel", wheel, { passive: false });
  canvas.addEventListener("keydown", key);

  // Still, it is a picture; in 3D, it is turned and opened by hand or with the keys
  const role = () => {
    canvas.setAttribute("role", o.cube ? "application" : "img");
    canvas.tabIndex = o.cube ? 0 : -1;
  };
  role();
  colours();
  const size = new ResizeObserver(resize);
  size.observe(host);
  const unshare = levelHover.subscribe(() => {
    if (!pointer) dirty = true;
  });
  // Still while the fold opens
  let unwatch = () => {};
  const start = window.setTimeout(() => {
    unwatch = watchVisible(canvas, run);
  }, 620);

  return {
    update(next) {
      const before = o;
      o = next;
      if (before.cube !== o.cube) {
        role();
        press = null;
        delete host.dataset.turning;
        spreadTo = 0;
        loupeTo = 1;
        focusTo = null;
        // Back to the page by the shortest way round; to the 3D view, always its own turn first
        if (!o.cube) {
          aim = null;
          if (m > 0.98) home = PAGE.psi + TAU * Math.round((psi - PAGE.psi) / TAU);
        } else if (m < 0.02) {
          home = PAGE.psi;
          psi = CUBE.psi;
          spin = 0;
          aim = null;
        } else {
          spin = 0;
          aim = home - PAGE.psi + CUBE.psi;
        }
        // The rate of the images does not change at the moment the view lands
        lively = performance.now() + 2500;
      }
      dirty = true;
      if (before.dark !== o.dark) {
        colours();
        draw(0);
      }
    },
    dispose() {
      window.clearTimeout(start);
      unwatch();
      run(false);
      size.disconnect();
      unshare();
      if (pointer) levelHover.set(null);
      canvas.remove();
      probe.remove();
    },
  };
}
