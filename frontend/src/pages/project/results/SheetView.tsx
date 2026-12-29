/**
 * The map in relief: the field at one time as a sheet over the cells around the farms, one value
 * per cell of WRF, smoothed between their centres and never beyond the four around (no ripple that
 * WRF did not compute), in the box of the 3D view of the domains: its far walls graduated in the
 * field's units, its figures, its compass, the names of the farms, its décor. The cells, the coast
 * and a line at each step of value are drawn on the sheet; the turbines stand on it, facing the
 * wind at hub height. With the run without turbines, the wake: its middle line from the last row
 * downwind, a mark every few km, and where it ends. From one time to the next the sheet glides.
 */
import { ActionIcon, useComputedColorScheme } from "@mantine/core";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";

import { resultsApi } from "../../../api/results";
import type { ResultsSheet } from "../../../api/types";
import { defineMessages, useFormat, useT } from "../../../i18n";
import { clamp, prefersReducedMotion, smoothstep } from "../../../motion";
import { GlyphFocus } from "../../../ui/icons";
import {
  type Box,
  BOX_TONES,
  boxMeshes,
  boxOverlay,
  type Camera,
  decorOf,
  fitCamera,
  type Mesh,
  MeshBuilder,
  placeLabels,
  placeTags,
  project,
  type Rgba,
  SceneRenderer,
  sceneTag,
  sceneTurbines,
  type Site,
} from "../../../ui/scene3d";
import { SceneFrame, useSceneParts } from "../../../ui/SceneFrame";
import { ErrorState, LoadingState } from "../../../ui/States";
import { decimals, niceStep } from "../../../ui/ticks";
import { MAP_HEIGHT } from "./shared";

const messages = defineMessages({
  en: { label: "Map in relief", home: "Back to the first view", wake: "Wake {km} km", beyond: "Wake > {km} km" },
  fr: {
    label: "Carte en relief",
    home: "Revenir à la vue de départ",
    wake: "Sillage {km} km",
    beyond: "Sillage > {km} km",
  },
});

// Points of the sheet per cell, along each side
const SUB = 6;
// The box half as high as it is wide; seen from the south-south-east, the wakes of the westerlies
// cross the view from left to right
const HEIGHT_SHARE = 0.45;
const AZIMUTH = 0.35;
// The turbines enlarged to be seen: at 3 km cells, 5.5 times in width, 10 in height; more in
// larger cells
const WIDER = 5.5 / 3;
const TALLER = 10 / 3;
// Where the wake ends: its effect under 0.1 m/s, beyond half a cell
const WAKE_END = 0.1;
// From one time to the next
const GLIDE_MS = 450;
// White turbines on the colours of the sheet, their lines as the theme
const TURBINES = { turbineBody: [0.93, 0.95, 0.94, 1] as Rgba, blade: [0.97, 0.98, 0.97, 1] as Rgba };
const LOOK = {
  dark: {
    coast: [0.933, 0.965, 0.945, 0.85] as Rgba,
    cells: 0.2,
    wake: [1, 1, 1, 0.95] as Rgba,
    turbineLine: [1, 1, 1, 0.5] as Rgba,
  },
  light: {
    coast: [0.055, 0.18, 0.118, 0.7] as Rgba,
    cells: 0.4,
    wake: [0.05, 0.12, 0.08, 0.95] as Rgba,
    turbineLine: [0.1, 0.14, 0.12, 0.55] as Rgba,
  },
};
// On the change due to the farms, pale around the wake, a dark line
const WAKE_ON_PALE: Rgba = [0.04, 0.09, 0.07, 0.92];

/** The field at one time around the farms (shown, or asked for ahead) */
const sheetQuery = (caseId: string, run: string, version: number, field: string, domain: number, time: number) => ({
  queryKey: ["results-sheet", caseId, run, version, field, domain, time],
  queryFn: () => resultsApi.sheet(caseId, field, domain, time, run),
  staleTime: Infinity,
});

/** Catmull-Rom weights of the four cell centres around a place (in cells, centres at 0, 1, ...) */
function weights(t: number, n: number) {
  const i = Math.floor(t),
    f = t - i,
    f2 = f * f,
    f3 = f2 * f;
  return {
    index: [i - 1, i, i + 1, i + 2].map((q) => clamp(q, 0, n - 1)),
    w: [-0.5 * f3 + f2 - 0.5 * f, 1.5 * f3 - 2.5 * f2 + 1, -1.5 * f3 + 2 * f2 + 0.5 * f, 0.5 * f3 - 0.5 * f2],
  };
}
type Weights = ReturnType<typeof weights>;

/** A value smoothed between the cell centres, never beyond the four around it */
function sample(values: Float32Array, nx: number, wx: Weights, wy: Weights): number {
  let sum = 0;
  for (let a = 0; a < 4; a++) {
    const row = wy.index[a] * nx;
    let r = 0;
    for (let q = 0; q < 4; q++) r += wx.w[q] * values[row + wx.index[q]];
    sum += wy.w[a] * r;
  }
  const near = [
    values[wy.index[1] * nx + wx.index[1]],
    values[wy.index[1] * nx + wx.index[2]],
    values[wy.index[2] * nx + wx.index[1]],
    values[wy.index[2] * nx + wx.index[2]],
  ];
  return clamp(sum, Math.min(...near), Math.max(...near));
}

const rgb = (hex: string): [number, number, number] =>
  [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255) as [number, number, number];

/** What does not change from one time to the next: the window, its box and scale, the points of
    the sheet and their land, the colours, the turbines and the farms. */
function frameOf(sheet: ResultsSheet) {
  const { dx_km: dx, nx, ny } = sheet;
  const x0 = sheet.i0 * dx,
    y0 = sheet.j0 * dx;
  const span = Math.max(nx, ny) * dx;
  const margin = 0.03 * nx * dx;
  // Round steps around the values of the run: the floor, the top, the lines of the walls
  const step = niceStep(sheet.high - sheet.low || 1, 5);
  const low = Math.floor(sheet.low / step - 1e-9) * step;
  let high = Math.max(Math.ceil(sheet.high / step - 1e-9) * step, low + step);
  if (sheet.diverging) high = Math.max(high, step);
  const scale = (HEIGHT_SHARE * span) / (high - low);
  const box: Box = {
    west: x0 - margin,
    east: x0 + nx * dx + margin,
    south: y0 - margin,
    north: y0 + ny * dx + margin,
    floor: 0,
    top: (high - low) * scale,
  };
  const NX = nx * SUB + 1,
    NY = ny * SUB + 1;
  const X = Float32Array.from({ length: NX }, (_, i) => x0 + (i * dx) / SUB);
  const Y = Float32Array.from({ length: NY }, (_, j) => y0 + (j * dx) / SUB);
  const WX = Array.from(X, (x) => weights((x - x0) / dx - 0.5, nx));
  const WY = Array.from(Y, (y) => weights((y - y0) / dx - 0.5, ny));
  // The land share between the cell centres: the coast where it crosses one half
  const land = new Float32Array(NX * NY);
  const landAt = (i: number, j: number) => sheet.land[clamp(j, 0, ny - 1) * nx + clamp(i, 0, nx - 1)];
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      const fx = (X[i] - x0) / dx - 0.5,
        fy = (Y[j] - y0) / dx - 0.5;
      const a = Math.floor(fx),
        b = Math.floor(fy),
        u = fx - a,
        v = fy - b;
      land[j * NX + i] =
        (landAt(a, b) * (1 - u) + landAt(a + 1, b) * u) * (1 - v) +
        (landAt(a, b + 1) * (1 - u) + landAt(a + 1, b + 1) * u) * v;
    }
  }
  const limit = Math.max(Math.abs(sheet.low), Math.abs(sheet.high)) || 1;
  const [cmin, cmax] = sheet.diverging
    ? [-limit, limit]
    : [sheet.low, sheet.high === sheet.low ? sheet.low + 1 : sheet.high];
  const stops = sheet.colors.map(rgb);
  const colour = (v: number): [number, number, number] => {
    const t = clamp((v - cmin) / (cmax - cmin), 0, 1) * (stops.length - 1);
    const k = Math.min(stops.length - 2, Math.floor(t)),
      f = t - k;
    return [0, 1, 2].map((c) => stops[k][c] + (stops[k + 1][c] - stops[k][c]) * f) as [number, number, number];
  };
  const placed = sheet.turbines.filter((t) => t.hub_m != null);
  const sites = placed.map((t) => ({
    ...t,
    wx: weights((t.x - x0) / dx - 0.5, nx),
    wy: weights((t.y - y0) / dx - 0.5, ny),
  }));
  const farms = sheet.farms.flatMap((farm) => {
    const own = placed.filter((t) => t.farm === farm.id);
    if (!own.length) return [];
    const x = own.reduce((sum, t) => sum + t.x, 0) / own.length,
      y = own.reduce((sum, t) => sum + t.y, 0) / own.length;
    const tip = Math.max(...own.map((t) => t.hub_m! + (t.rotor_m ?? 0) / 2));
    return [{ ...farm, x, y, tip, wx: weights((x - x0) / dx - 0.5, nx), wy: weights((y - y0) / dx - 0.5, ny) }];
  });
  return {
    dx,
    nx,
    ny,
    x0,
    y0,
    span,
    step,
    low,
    high,
    scale,
    box,
    NX,
    NY,
    X,
    Y,
    WX,
    WY,
    land,
    colour,
    sites,
    farms,
    cmin,
    cmax,
    key: `${sheet.i0}:${sheet.j0}:${nx}:${ny}:${low}:${high}:${sheet.colors.join()}`,
  };
}
type Frame = ReturnType<typeof frameOf>;

/** The sheet at one time: the value, height and colour of each point, and the heights of the
    turbines and farm names; the change due to the farms and the wind, for the wake. */
function surfaceOf(frame: Frame, sheet: ResultsSheet) {
  const fill = (list: (number | null)[]) => Float32Array.from(list, (v) => (v == null ? frame.low : v));
  const cells = fill(sheet.values);
  const N = frame.NX * frame.NY;
  const value = new Float32Array(N),
    Z = new Float32Array(N),
    col = new Float32Array(N * 3);
  for (let j = 0; j < frame.NY; j++) {
    for (let i = 0; i < frame.NX; i++) {
      const k = j * frame.NX + i,
        v = sample(cells, frame.nx, frame.WX[i], frame.WY[j]);
      value[k] = v;
      Z[k] = (clamp(v, frame.low, frame.high) - frame.low) * frame.scale;
      col.set(frame.colour(v), k * 3);
    }
  }
  const height = (wx: Weights, wy: Weights) =>
    (clamp(sample(cells, frame.nx, wx, wy), frame.low, frame.high) - frame.low) * frame.scale;
  return {
    value,
    Z,
    col,
    turbines: Float32Array.from(frame.sites, (s) => height(s.wx, s.wy)),
    farms: Float32Array.from(frame.farms, (s) => height(s.wx, s.wy)),
    effect: sheet.effect ? fill(sheet.effect) : null,
    wind: sheet.wind,
  };
}
type Surface = ReturnType<typeof surfaceOf>;

function mixed(a: Surface, b: Surface, t: number): Surface {
  const blend = (x: Float32Array, y: Float32Array) => x.map((v, k) => v + (y[k] - v) * t);
  return {
    ...b,
    value: blend(a.value, b.value),
    Z: blend(a.Z, b.Z),
    col: blend(a.col, b.col),
    turbines: blend(a.turbines, b.turbines),
    farms: blend(a.farms, b.farms),
  };
}

/** Height of the sheet at a place (km), between its points */
function zAt(frame: Frame, s: Surface, x: number, y: number): number {
  const fi = clamp(((x - frame.x0) / (frame.nx * frame.dx)) * (frame.NX - 1), 0, frame.NX - 1.001);
  const fj = clamp(((y - frame.y0) / (frame.ny * frame.dx)) * (frame.NY - 1), 0, frame.NY - 1.001);
  const i = Math.floor(fi),
    j = Math.floor(fj),
    u = fi - i,
    w = fj - j,
    k = j * frame.NX + i;
  return (s.Z[k] * (1 - u) + s.Z[k + 1] * u) * (1 - w) + (s.Z[k + frame.NX] * (1 - u) + s.Z[k + frame.NX + 1] * u) * w;
}

/** The wake: from the middle of the last row downwind, along the wind, until its effect fades or
    the window ends; its line on the sheet, a mark every `tick` km, its length. */
function wakeOf(frame: Frame, s: Surface, look: { line: Rgba }) {
  if (!s.effect || !s.wind || !frame.sites.length) return null;
  const speed = Math.hypot(s.wind[0], s.wind[1]);
  if (speed < 0.5) return null;
  const u = [s.wind[0] / speed, s.wind[1] / speed],
    across = [-u[1], u[0]];
  const cx = frame.sites.reduce((sum, t) => sum + t.x, 0) / frame.sites.length,
    cy = frame.sites.reduce((sum, t) => sum + t.y, 0) / frame.sites.length;
  let ahead = -Infinity,
    left = Infinity,
    right = -Infinity;
  for (const t of frame.sites) {
    const rx = t.x - cx,
      ry = t.y - cy;
    ahead = Math.max(ahead, rx * u[0] + ry * u[1]);
    const c = rx * across[0] + ry * across[1];
    left = Math.min(left, c);
    right = Math.max(right, c);
  }
  const middle = (left + right) / 2;
  const start = [cx + u[0] * ahead + across[0] * middle, cy + u[1] * ahead + across[1] * middle];
  const { x0, y0, dx, nx, ny } = frame;
  const inside = (p: number[]) =>
    p[0] > x0 + 0.05 && p[0] < x0 + nx * dx - 0.05 && p[1] > y0 + 0.05 && p[1] < y0 + ny * dx - 0.05;
  const effectAt = (p: number[]) =>
    sample(s.effect!, nx, weights((p[0] - x0) / dx - 0.5, nx), weights((p[1] - y0) / dx - 0.5, ny));
  if (Math.abs(effectAt(start)) < WAKE_END) return null;
  const points: { d: number; p: number[] }[] = [];
  let end: number | null = null;
  for (let d = 0; ; d += dx / 15) {
    const p = [start[0] + u[0] * d, start[1] + u[1] * d];
    if (!inside(p)) break;
    points.push({ d, p });
    if (d > dx / 2 && Math.abs(effectAt(p)) < WAKE_END) {
      end = d;
      break;
    }
  }
  if (points.length < 2) return null;
  const width = frame.span / 320,
    lift = (0.012 * frame.span) / 40;
  const z = (p: number[]) => zAt(frame, s, p[0], p[1]) + lift;
  const ribbon = new MeshBuilder("triangles", true, 3);
  const quad = (q: number[][]) => {
    for (const v of [0, 1, 2, 0, 2, 3]) ribbon.vertex(q[v][0], q[v][1], q[v][2], look.line);
  };
  const side = (p: number[], w: number, along = 0) => [
    p[0] + across[0] * w + u[0] * along,
    p[1] + across[1] * w + u[1] * along,
  ];
  for (let n = 0; n < points.length - 1; n++) {
    const a = points[n].p,
      b = points[n + 1].p;
    quad([
      [...side(a, width), z(a)],
      [...side(b, width), z(b)],
      [...side(b, -width), z(b)],
      [...side(a, -width), z(a)],
    ]);
  }
  const last = points[points.length - 1].d;
  const tick = niceStep(frame.span, 10);
  const marks: { at: [number, number, number]; km: number }[] = [];
  for (let d = tick; d <= last + 1e-6; d += tick) {
    const c = [start[0] + u[0] * d, start[1] + u[1] * d],
      h = width * 7,
      w = width * 1.1;
    const a = side(c, -h),
      b = side(c, h);
    quad([
      [...side(a, 0, -w), z(a)],
      [...side(b, 0, -w), z(b)],
      [...side(b, 0, w), z(b)],
      [...side(a, 0, w), z(a)],
    ]);
    const at = side(c, h + width * 4);
    marks.push({ at: [at[0], at[1], z(at)], km: d });
  }
  const tip = points[points.length - 1].p;
  return { mesh: ribbon.build(), marks, tick, end, last, at: [tip[0], tip[1], z(tip)] as [number, number, number] };
}

/** The meshes of the sheet at one time: the sheet, the sides of its slab, the turbines, the wake. */
function meshesOf(frame: Frame, s: Surface, theme: "dark" | "light", wakeField: boolean) {
  const look = LOOK[theme];
  const { NX, NY, X, Y } = frame;
  const { Z, col, value } = s;
  // Normals from the slope of the sheet
  const normals = new Float32Array(NX * NY * 3);
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      const l = Math.max(0, i - 1),
        r = Math.min(NX - 1, i + 1),
        b = Math.max(0, j - 1),
        t = Math.min(NY - 1, j + 1);
      const gx = (Z[j * NX + r] - Z[j * NX + l]) / (X[r] - X[l]),
        gy = (Z[t * NX + i] - Z[b * NX + i]) / (Y[t] - Y[b]);
      const n = Math.hypot(gx, gy, 1);
      normals.set([-gx / n, -gy / n, 1 / n], (j * NX + i) * 3);
    }
  }
  const count = (NX - 1) * (NY - 1) * 6;
  const positions = new Float32Array(count * 3),
    facing = new Float32Array(count * 3),
    colors = new Float32Array(count * 4),
    values = new Float32Array(count);
  let v = 0;
  const put = (k: number) => {
    const i = k % NX,
      j = (k - i) / NX;
    positions.set([X[i], Y[j], Z[k]], v * 3);
    facing.set(normals.subarray(k * 3, k * 3 + 3), v * 3);
    colors.set([col[k * 3], col[k * 3 + 1], col[k * 3 + 2], frame.land[k]], v * 4);
    values[v++] = value[k];
  };
  for (let j = 0; j < NY - 1; j++) {
    for (let i = 0; i < NX - 1; i++) {
      const a = j * NX + i,
        b = a + 1,
        c = a + NX + 1,
        d = a + NX;
      for (const k of [a, b, c, a, c, d]) put(k);
    }
  }
  const minor = niceStep(frame.high - frame.low, 30);
  const sheet: Mesh = {
    positions,
    colors,
    mode: "triangles",
    sheet: {
      normals: facing,
      values,
      cells: [frame.x0, frame.y0, frame.dx, look.cells],
      coast: look.coast,
      step: minor,
      major: 5,
    },
  };
  // The sides of the slab, a constant thickness under the sheet, darker
  const edge = (0.45 * frame.span) / 40;
  const sides = new MeshBuilder("triangles", false, 0, { ambient: 1 });
  const wall = (ka: number, kb: number, n: [number, number, number]) => {
    const dark = (k: number): Rgba => [col[k * 3] * 0.58, col[k * 3 + 1] * 0.58, col[k * 3 + 2] * 0.58, 1];
    const at = (k: number, down: number): [number, number, number] => [X[k % NX], Y[Math.floor(k / NX)], Z[k] - down];
    const quad: [[number, number, number], Rgba][] = [
      [at(ka, 0), dark(ka)],
      [at(kb, 0), dark(kb)],
      [at(kb, edge), dark(kb)],
      [at(ka, edge), dark(ka)],
    ];
    for (const q of [0, 1, 2, 0, 2, 3]) sides.vertex(...quad[q][0], quad[q][1], n);
  };
  for (let i = 0; i < NX - 1; i++) {
    wall(i, i + 1, [0, -1, 0]);
    wall((NY - 1) * NX + i + 1, (NY - 1) * NX + i, [0, 1, 0]);
  }
  for (let j = 0; j < NY - 1; j++) {
    wall((j + 1) * NX, j * NX, [-1, 0, 0]);
    wall(j * NX + NX - 1, (j + 1) * NX + NX - 1, [1, 0, 0]);
  }
  // The turbines stand on the sheet, facing the wind
  const speed = s.wind ? Math.hypot(s.wind[0], s.wind[1]) : 0;
  const ahead: [number, number] | undefined =
    s.wind && speed > 0.1 ? [-s.wind[0] / speed, -s.wind[1] / speed] : undefined;
  const up = (TALLER * frame.dx) / 1000;
  const sites = frame.sites.map((t, n): Site => ({
    x: t.x,
    y: t.y,
    base: s.turbines[n],
    hub: t.hub_m!,
    rotor: t.rotor_m ?? 0,
    across: (WIDER * frame.dx) / 1000,
  }));
  const turbines = sceneTurbines(sites, {
    ahead,
    up,
    ambient: 0.86,
    tones: { ...TURBINES, turbineLine: look.turbineLine },
  });
  const wake = wakeOf(frame, s, { line: wakeField ? WAKE_ON_PALE : look.wake });
  return { meshes: [sheet, sides.build(), ...turbines, ...(wake ? [wake.mesh] : [])], wake, up };
}

export function SheetView({
  caseId,
  run,
  version,
  field,
  domain,
  time,
  times,
  onRange,
}: {
  caseId: string;
  run: string;
  version: number;
  field: string;
  domain: number;
  time: number;
  times: number;
  onRange: (range: { vmin: number; vmax: number } | null) => void;
}) {
  const t = useT(messages);
  const f = useFormat();
  const theme = useComputedColorScheme("light") === "light" ? "light" : "dark";
  const tones = BOX_TONES[theme];
  const parts = useSceneParts();
  const marks = useRef<HTMLDivElement>(null);
  const query = useQuery({
    ...sheetQuery(caseId, run, version, field, domain, time),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const sheet = query.data;
  const client = useQueryClient();
  const renderer = useRef<SceneRenderer | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [moved, setMoved] = useState(false);
  const frame = useMemo(() => (sheet ? frameOf(sheet) : null), [sheet]);
  const key = frame?.key;
  // The same frame while only the time changes: the sheet glides from one to the next
  const stable = useRef<Frame | null>(null);
  if (frame && stable.current?.key !== key) stable.current = frame;
  const shown = useRef<Surface | null>(null);

  // The next time, asked for ahead
  useEffect(() => {
    if (time + 1 < times) void client.prefetchQuery(sheetQuery(caseId, run, version, field, domain, time + 1));
  }, [client, caseId, run, version, field, domain, time, times]);

  useEffect(() => {
    onRange(frame ? { vmin: frame.cmin, vmax: frame.cmax } : null);
  }, [frame, onRange]);

  const aspect = () => {
    const canvas = parts.canvas.current;
    return canvas && canvas.clientHeight > 0 ? canvas.clientWidth / canvas.clientHeight : 2;
  };
  const corners = (b: Box, low: number, high: number) =>
    [b.west, b.east].flatMap((x) =>
      [b.south, b.north].flatMap((y) => [low, high].map((z): [number, number, number] => [x, y, z])),
    );
  const home = (fr: Frame): Camera =>
    fitCamera(AZIMUTH, 0.66, corners(fr.box, fr.box.floor, fr.box.top), aspect(), 0.06);

  // One renderer for the life of the view, at the first view of the first frame
  useEffect(() => {
    if (!parts.canvas.current || !stable.current) return;
    try {
      const view = new SceneRenderer(parts.canvas.current, home(stable.current));
      view.onHand = () => setMoved(true);
      renderer.current = view;
    } catch (problem) {
      setError(problem);
    }
    return () => {
      renderer.current?.destroy();
      renderer.current = null;
    };
    // Once the first frame is there
  }, [key === undefined]);

  // Another window or scale: its box, its décor, the first view again
  const framed = useRef<{ key: string; meshes: Mesh[]; walls: Mesh[] } | null>(null);
  useEffect(() => {
    const view = renderer.current,
      fr = stable.current;
    if (!view || !fr) return;
    const { meshes, walls } = boxMeshes(fr.box, tones, fr.step * fr.scale);
    framed.current = { key: fr.key, meshes, walls };
    view.background = tones.background;
    view.decor = decorOf(fr.box, tones);
    const first = home(fr);
    view.minDistance = first.distance * 0.04;
    view.maxDistance = first.distance * 1.6;
    view.animateTo(first, shown.current ? 650 : 0);
    shown.current = null;
    setMoved(false);
  }, [key, theme]);

  // Each time: the sheet glides from what is shown to it
  useEffect(() => {
    const view = renderer.current,
      fr = stable.current,
      box = framed.current;
    if (!view || !fr || !sheet || !box || box.key !== fr.key) return;
    const target = surfaceOf(fr, sheet);
    const from = shown.current;
    const started = performance.now();
    let raf = 0;
    let wake: ReturnType<typeof meshesOf>["wake"] = null;
    let up = 0;
    const step = () => {
      const k = from && !prefersReducedMotion() ? smoothstep(0, 1, (performance.now() - started) / GLIDE_MS) : 1;
      const now = k < 1 && from ? mixed(from, target, k) : target;
      shown.current = now;
      const built = meshesOf(fr, now, theme, field === "wake");
      wake = built.wake;
      up = built.up;
      view.setMeshes([...box.meshes, ...built.meshes]);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    step();
    // Over the view: the figures of the box, the marks of the wake, the names of the farms and
    // where the wake ends
    const digits = decimals(fr.step);
    const up0: { z: number; text: string }[] = [];
    for (let k = Math.round((fr.high - fr.low) / fr.step); k >= 0; k--) {
      const v = fr.low + k * fr.step;
      up0.push({
        z: (v - fr.low) * fr.scale,
        text:
          k === Math.round((fr.high - fr.low) / fr.step)
            ? `${f.number(v, digits)} ${sheet.units}`
            : f.number(v, digits),
      });
    }
    const along = niceStep(Math.max(fr.box.east - fr.box.west, fr.box.north - fr.box.south), 6);
    const alongDigits = decimals(along);
    const tags = parts.tags.current;
    const ends = wake ? 1 : 0;
    if (tags) {
      tags.replaceChildren(
        ...fr.farms.map((farm) =>
          sceneTag(farm.name, () => {
            // The farm in its hollow, seen from above its rim
            const s = shown.current!,
              size = 10 * (fr.dx / 3),
              points: [number, number, number][] = [];
            let low = Infinity,
              rim = -Infinity;
            for (let a = 0; a <= 8; a++)
              for (let b = 0; b <= 8; b++) {
                const z = zAt(fr, s, farm.x + (a / 8 - 0.5) * size, farm.y + (b / 8 - 0.5) * size);
                low = Math.min(low, z);
                rim = Math.max(rim, z);
              }
            for (const x of [farm.x - size / 2, farm.x + size / 2])
              for (const y of [farm.y - size / 2, farm.y + size / 2])
                points.push([x, y, low], [x, y, Math.max(rim, low + farm.tip * up)]);
            setMoved(true);
            view.animateTo(fitCamera(AZIMUTH, 0.78, points, aspect(), 0.08));
          }),
        ),
        ...(ends ? [sceneTag("")] : []),
      );
    }
    view.onFrame = (matrix, width, height) => {
      const overlay = parts.overlay.current,
        s = shown.current;
      if (!overlay || !s || !framed.current) return;
      boxOverlay(
        overlay,
        view,
        matrix,
        width,
        height,
        fr.box,
        framed.current.walls,
        up0,
        along,
        (km, last) => (last ? `${f.number(km, alongDigits)} km` : f.number(km, alongDigits)),
        parts.compass.current,
      );
      const w = wake;
      if (marks.current)
        placeLabels(
          marks.current,
          view,
          matrix,
          width,
          height,
          (w?.marks ?? []).map((m) => ({ at: m.at, text: `${f.number(m.km, decimals(w!.tick))} km` })),
          "ows-scene-mark",
        );
      if (!tags) return;
      const points = fr.farms.map((farm, n) =>
        project(matrix, [farm.x, farm.y, s.farms[n] + farm.tip * up], width, height),
      );
      if (w && tags.children.length > fr.farms.length) {
        const end = tags.children[fr.farms.length].firstElementChild as HTMLElement;
        const text = w.end != null ? t("wake", { km: f.number(w.end, 0) }) : t("beyond", { km: f.number(w.last, 0) });
        if (end.textContent !== text) end.textContent = text;
        points.push(project(matrix, w.at, width, height));
      }
      placeTags(tags, points, width, height);
    };
    view.request();
    return () => cancelAnimationFrame(raf);
  }, [sheet, key, theme, field, f]);

  if (error) return <ErrorState error={error} />;
  // Once shown, the view stays (its canvas holds the renderer): a later failed time keeps the last one
  if (!sheet)
    return query.error ? (
      <ErrorState error={query.error} onRetry={() => void query.refetch()} />
    ) : (
      <LoadingState rows={6} />
    );
  return (
    <SceneFrame parts={parts} tones={tones} label={t("label")} height={MAP_HEIGHT}>
      <div ref={marks} style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }} />
      <ActionIcon
        className="ows-scene-home"
        data-shown={moved || undefined}
        size={34}
        variant="default"
        aria-label={t("home")}
        title={t("home")}
        onClick={() => {
          const view = renderer.current,
            fr = stable.current;
          if (!view || !fr) return;
          view.animateTo(home(fr));
          setMoved(false);
        }}
      >
        <GlyphFocus size={18} stroke={1.8} />
      </ActionIcon>
    </SceneFrame>
  );
}
