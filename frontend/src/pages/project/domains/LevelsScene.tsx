/**
 * 3D view of the vertical levels over a domain: shaded terrain, sea by depth, model levels as grids
 * and as bands on a curtain moved by hand in the view (the layer under the pointer is read on it),
 * turbines at true size, a compass. Levels are real.exe's (server,
 * core/method/scene.py); on this finer terrain each moves by B(eta) × the ground difference, flat
 * above etac. The vertical exaggeration is a GPU scale.
 */
import { Group, SegmentedControl, Select, Slider, Stack, Text, Tooltip, useComputedColorScheme } from "@mantine/core";
import { useDebouncedValue, useLocalStorage } from "@mantine/hooks";
import {
  IconArrowAutofitHeight,
  IconChartArea,
  IconCylinder,
  IconMountain,
  IconRotate360,
  IconSquareOff,
  IconStack2,
  IconStack3,
} from "@tabler/icons-react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { post } from "../../../api/client";
import type { Case } from "../../../api/types";
import { defineMessages, useFormat, useT } from "../../../i18n";
import { clamp, watchVisible } from "../../../motion";
import { Fold } from "../../../ui/Fold";
import { type Glyph, GlyphGrid, GlyphPropeller, GlyphTurbines } from "../../../ui/icons";
import { FieldLabel } from "../../../ui/Inputs";
import { PathInput } from "../../../ui/PathInput";
import {
  BOX_TONES,
  boxMeshes,
  boxOverlay,
  type BoxTones,
  type Camera,
  decorOf,
  fitCamera,
  type Mesh,
  MeshBuilder,
  mixTints,
  placeTags,
  project,
  type Rgba,
  SceneRenderer,
  sceneTag,
  sceneTurbines,
  type SeaTones,
  type Site,
} from "../../../ui/scene3d";
import { SceneFrame, SceneWaits, useSceneParts } from "../../../ui/SceneFrame";
import { ErrorState } from "../../../ui/States";
import { decimals, niceStep } from "../../../ui/ticks";
import { ToolBar, ToolChoice, ToolGroup, ToolToggle } from "../../../ui/ToolBar";
import { domainName } from "./grid";
import { levelHover } from "./levelHover";

type Source = "geo_em" | "wps_geog" | "tiles" | "flat";

interface SceneData {
  domain: number;
  source: Source;
  source_detail: string;
  problems: string[];
  nx: number;
  ny: number;
  xs_km: number[];
  ys_km: number[];
  terrain_m: string;
  display: { source: Source; factor: number; nx: number; ny: number; terrain_m: string };
  b_full: number[];
  levels: number;
  heights_m: string;
  sea_level_heights_m: number[];
  hybrid_opt: number;
  /** Every domain: its extent in the plane of the domain shown (km), its real cells and its parent */
  domains: {
    number: number;
    west: number;
    south: number;
    east: number;
    north: number;
    dx_km: number;
    cells_x: number;
    cells_y: number;
    parent: number;
  }[];
  turbines: { x: number; y: number; farm: string; hub_m: number | null; rotor_m: number | null }[];
  farms: { id: string; name: string }[];
}

type Layer = "terrain" | "sheets" | "curtain" | "rotor" | "turbines" | "air";
type Cells = "none" | "ground" | "levels";
const LAYER_ICONS: Record<Layer, Glyph> = {
  terrain: IconMountain,
  sheets: IconStack2,
  curtain: IconChartArea,
  rotor: GlyphPropeller,
  turbines: GlyphTurbines,
  air: IconCylinder,
};
const CELL_ICONS: Record<Cells, Glyph> = { none: IconSquareOff, ground: GlyphGrid, levels: IconStack3 };

const messages = defineMessages({
  en: {
    sources: "Terrain",
    used: { geo_em: "geo_em file", wps_geog: "WPS_GEOG", tiles: "Public tiles", flat: "Flat" },
    relief: "geo_em file or geography folder",
    reliefInfo: "A parent folder is accepted, subfolders are searched.",
    reliefEmpty: "Empty: engine geography",
    usedPath: "Used:",
    reliefModes: { geography: "Geography", tiles: "Public tiles" },
    tilesInfo: "Terrain downloaded from the Internet, with bathymetry. Without Internet access, the geography is used.",
    domain: "Domain",
    orbit: "Turn around",
    layers: {
      terrain: "Terrain",
      sheets: "Levels",
      curtain: "Curtain",
      rotor: "Rotor layers",
      turbines: "Turbines",
      air: "Farm air",
    },
    hints: {
      terrain: "Model terrain and sea floor",
      sheets: "Outline of each level",
      curtain: "The layers on a vertical cut, from green near the sea to blue aloft",
      rotor: "Layers whose middle is in the rotor, in orange on the curtain",
      turbines: "At their hub height and rotor diameter",
      air: "Over each farm, from the sea to the top of the blades",
    },
    tools: "Display",
    cells: "Grid cells",
    cellsModes: { none: "No grid cells", ground: "Grid cells on the ground", levels: "Grid cells on the levels" },
    cellsInfo: "Model cells: {d} {dx} km{every}",
    every: " (one line in {k})",
    ceiling: "Up to",
    all: "Top",
    exaggeration: "Vertical exaggeration",
    curtain: "Curtain direction",
    westEast: "W–E",
    farm: "Frame a farm",
    southNorth: "S–N",
  },
  fr: {
    sources: "Relief",
    used: { geo_em: "Fichier geo_em", wps_geog: "WPS_GEOG", tiles: "Tuiles publiques", flat: "Plat" },
    relief: "Fichier geo_em ou dossier de géographie",
    reliefInfo: "Un dossier parent est accepté, les sous-dossiers sont parcourus.",
    reliefEmpty: "Vide : géographie du moteur",
    usedPath: "Utilisé :",
    reliefModes: { geography: "Géographie", tiles: "Tuiles publiques" },
    tilesInfo: "Relief téléchargé sur Internet, avec la bathymétrie. Sans accès Internet, la géographie est utilisée.",
    domain: "Domaine",
    orbit: "Tourner autour",
    layers: {
      terrain: "Relief",
      sheets: "Niveaux",
      curtain: "Rideau",
      rotor: "Couches des rotors",
      turbines: "Éoliennes",
      air: "Air des parcs",
    },
    hints: {
      terrain: "Relief du modèle et fond de la mer",
      sheets: "Contour de chaque niveau",
      curtain: "Les couches sur une coupe verticale, du vert près de la mer au bleu en altitude",
      rotor: "Couches dont le milieu est dans le rotor, en orange sur le rideau",
      turbines: "À leur hauteur de moyeu et leur diamètre de rotor",
      air: "Au-dessus de chaque parc, de la mer au haut des pales",
    },
    tools: "Affichage",
    cells: "Mailles",
    cellsModes: { none: "Sans mailles", ground: "Mailles au sol", levels: "Mailles sur les niveaux" },
    cellsInfo: "Mailles du modèle : {d} {dx} km{every}",
    every: " (une ligne sur {k})",
    ceiling: "Jusqu'à",
    all: "Sommet",
    exaggeration: "Exagération verticale",
    curtain: "Sens du rideau",
    westEast: "O–E",
    farm: "Cadrer un parc",
    southNorth: "S–N",
  },
});

// ------------------------------------------------------------------ colours (0 to 1)
// Muted hypsometric tints: green lowlands, ochre hills, grey and light grey heights
const LAND: [number, Rgba][] = [
  [0, [0.4, 0.53, 0.39, 1]],
  [200, [0.53, 0.6, 0.43, 1]],
  [600, [0.69, 0.65, 0.47, 1]],
  [1200, [0.62, 0.55, 0.45, 1]],
  [2000, [0.73, 0.72, 0.69, 1]],
  [3200, [0.9, 0.9, 0.89, 1]],
];
// Lines of cells drawn along a side at most: beyond, one line in `every`
const MOST_CELL_LINES = 120;
const ROTOR_A: Rgba = [0.98, 0.72, 0.32, 0.62];
const ROTOR_B: Rgba = [0.99, 0.84, 0.55, 0.42];
const GRADIENT_LOW: Rgba = [0.3, 0.78, 0.53, 0.62];
const GRADIENT_HIGH: Rgba = [0.4, 0.62, 0.95, 0.4];
const COLUMN: Rgba = [0.98, 0.72, 0.32, 0.13];
const COLUMN_EDGE: Rgba = [0.99, 0.8, 0.45, 0.75];

/** Convex hull of points (monotone chain), counter-clockwise. */
function convexHull(points: [number, number][]): [number, number][] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length < 3) return sorted;
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: [number, number][]) => {
    const out: [number, number][] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** The colours that follow the page (ui/scene3d's box tones), and those of the levels. */
interface Tones extends BoxTones {
  /** The sea by depth (it darkens gently) where it meets the coast, the open sea, and the coast */
  sea: [number, Rgba][];
  seaTones: SeaTones;
  coast: Rgba;
  /** The sides of the relief */
  skirt: Rgba;
  /** The level under the pointer in the profile of the levels */
  levelLit: Rgba;
  levelEdge: Rgba;
  /** The real cells: those of the domain shown, and stronger those of the domains nested in it */
  cells: Rgba;
  cellsNested: Rgba;
  /** Each level is drawn by its outline (no sheet veiling the relief from above) */
  sheetEdge: Rgba;
  curtainLine: Rgba;
  curtainFoot: Rgba;
  /** The band of light at the foot of the curtain, fading on both sides */
  curtainGlow: Rgba;
}
const DARK: Tones = {
  ...BOX_TONES.dark,
  sea: [
    [0, [0.21, 0.37, 0.43, 1]],
    [-30, [0.16, 0.3, 0.37, 1]],
    [-150, [0.12, 0.23, 0.31, 1]],
    [-1000, [0.08, 0.16, 0.23, 1]],
  ],
  seaTones: {
    shallow: [0.21, 0.37, 0.43],
    deep: [0.085, 0.17, 0.245],
    sky: [0.36, 0.45, 0.5],
    foam: [0.3, 0.46, 0.51],
  },
  coast: [0.86, 0.9, 0.88, 0.39],
  skirt: [0.12, 0.135, 0.15, 1],
  levelLit: [0.36, 0.78, 0.55, 0.32],
  levelEdge: [0.55, 0.92, 0.7, 0.9],
  cells: [0.86, 0.92, 0.9, 0.3],
  cellsNested: [0.45, 0.88, 0.62, 0.6],
  sheetEdge: [0.7, 0.93, 0.82, 0.5],
  curtainLine: [0.92, 0.98, 0.95, 0.9],
  curtainFoot: [0.86, 1, 0.92, 0.95],
  curtainGlow: [0.78, 1, 0.88, 0.42],
};
const LIGHT_PAGE: Tones = {
  ...BOX_TONES.light,
  sea: [
    [0, [0.8, 0.89, 0.91, 1]],
    [-30, [0.72, 0.84, 0.88, 1]],
    [-150, [0.62, 0.77, 0.84, 1]],
    [-1000, [0.5, 0.67, 0.77, 1]],
  ],
  seaTones: {
    shallow: [0.8, 0.89, 0.91],
    deep: [0.52, 0.69, 0.79],
    sky: [0.97, 0.985, 0.99],
    foam: [0.88, 0.94, 0.95],
  },
  coast: [0.16, 0.3, 0.28, 0.42],
  skirt: [0.72, 0.75, 0.76, 1],
  levelLit: [0.1, 0.55, 0.3, 0.28],
  levelEdge: [0.05, 0.42, 0.22, 0.95],
  cells: [0.1, 0.12, 0.11, 0.42],
  cellsNested: [0.06, 0.45, 0.25, 0.7],
  sheetEdge: [0.08, 0.48, 0.27, 0.7],
  curtainLine: [0.08, 0.2, 0.14, 0.7],
  curtainFoot: [0.06, 0.4, 0.22, 0.95],
  curtainGlow: [0.08, 0.5, 0.3, 0.26],
};
// Exaggerations offered: round values only, ×100 at most (beyond, the view says nothing more);
// ×10 at first, where the turbines keep their shape
const EXAGGERATIONS = [1, 2, 3, 5, 10, 15, 20, 30, 50, 75, 100];
/** Heights the view can stop at besides the top of the model, metres */
const HEIGHTS = [
  { value: "300", label: "300 m" },
  { value: "1000", label: "1 km" },
  { value: "3000", label: "3 km" },
  { value: "10000", label: "10 km" },
];
const DEFAULT_EXAGGERATION = 10;

function ramp(stops: [number, Rgba][], value: number): Rgba {
  const descending = stops[0][0] > stops[stops.length - 1][0];
  const ordered = descending ? [...stops].reverse() : stops;
  if (value <= ordered[0][0]) return ordered[0][1];
  for (let i = 1; i < ordered.length; i++) {
    if (value <= ordered[i][0])
      return mixTints(
        ordered[i - 1][1],
        ordered[i][1],
        (value - ordered[i - 1][0]) / (ordered[i][0] - ordered[i - 1][0]),
      );
  }
  return ordered[ordered.length - 1][1];
}

/** The domain shown and the domains nested in it (at any depth). */
function cellDomains(data: SceneData): SceneData["domains"] {
  const inside = (d: SceneData["domains"][number]): boolean =>
    d.number === data.domain || (d.parent > 0 && inside(data.domains[d.parent - 1]));
  return data.domains.filter(inside);
}

/** One line in how many, so that a domain shows at most MOST_CELL_LINES lines a side. */
function cellsEvery(d: SceneData["domains"][number]): number {
  return Math.max(1, Math.ceil(Math.max(d.cells_x, d.cells_y) / MOST_CELL_LINES));
}

function decode(text: string): Float32Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

/** A model field (cell centres) on the display grid, bilinear: as the server's `upsample`. */
function upsample(
  model: Float32Array,
  nx: number,
  ny: number,
  factor: number,
  out = new Float32Array(nx * ny * factor * factor),
): Float32Array {
  const nxd = nx * factor;
  for (let jd = 0; jd < ny * factor; jd++) {
    const y = Math.min(Math.max((jd + 0.5) / factor - 0.5, 0), ny - 1);
    const j0 = Math.floor(y);
    const j1 = Math.min(j0 + 1, ny - 1);
    const fy = y - j0;
    for (let id = 0; id < nxd; id++) {
      const x = Math.min(Math.max((id + 0.5) / factor - 0.5, 0), nx - 1);
      const i0 = Math.floor(x);
      const i1 = Math.min(i0 + 1, nx - 1);
      const fx = x - i0;
      const top = model[j0 * nx + i0] * (1 - fx) + model[j0 * nx + i1] * fx;
      const bottom = model[j1 * nx + i0] * (1 - fx) + model[j1 * nx + i1] * fx;
      out[jd * nxd + id] = top * (1 - fy) + bottom * fy;
    }
  }
  return out;
}

/** Everything the meshes need, computed once per scene. */
interface Prepared {
  data: SceneData;
  nxd: number;
  nyd: number;
  xd: number[];
  yd: number[];
  ground: Float32Array;
  land: Float32Array;
  modelGround: Float32Array;
  levels: Map<number, Float32Array>;
}

function prepare(data: SceneData): Prepared {
  const own = data.domains[data.domain - 1];
  const { nx: nxd, ny: nyd, factor } = data.display;
  const xd = Array.from({ length: nxd }, (_, i) => own.west + ((i + 0.5) * (own.east - own.west)) / nxd);
  const yd = Array.from({ length: nyd }, (_, j) => own.south + ((j + 0.5) * (own.north - own.south)) / nyd);
  const ground = decode(data.display.terrain_m);
  const land = ground.map((h) => Math.max(h, 0));
  const modelGround = upsample(decode(data.terrain_m), data.nx, data.ny, factor);
  return { data, nxd, nyd, xd, yd, ground, land, modelGround, levels: new Map() };
}

/** Heights (m) of full level k on the display grid, laid on the visible terrain by B(eta). */
function levelOnDisplay(p: Prepared, heights: Float32Array, k: number): Float32Array {
  const found = p.levels.get(k);
  if (found) return found;
  const { nx, ny } = p.data;
  const b = p.data.b_full[k] ?? 0;
  const out = upsample(heights.subarray(k * nx * ny, (k + 1) * nx * ny), nx, ny, p.data.display.factor);
  for (let i = 0; i < out.length; i++) out[i] += b * (p.land[i] - p.modelGround[i]);
  p.levels.set(k, out);
  return out;
}

interface Options {
  layers: Set<Layer>;
  cells: Cells;
  ceiling: number;
  shadeScale: number;
  tones: Tones;
}

interface Built {
  meshes: Mesh[];
  // Walls in the order west, east, south, north: only the two far ones are drawn
  walls: Mesh[];
  box: { west: number; east: number; south: number; north: number; floor: number; top: number };
}

/** Where the curtain stands: the axis it runs along, and its place across the domain (0 to 100). */
interface Curtain {
  axis: "x" | "y";
  share: number;
}

/** The curtain's meshes, and for the pointer: its axis, where it stands across (km), and the layer
    at a place along it (km) and a height (m), with its lower level and its two heights there. */
interface Cut {
  meshes: Mesh[];
  curtain: {
    axis: "x" | "y";
    at: number;
    read: (along: number, metres: number) => { level: number; low: number; high: number } | null;
  } | null;
}

/** Heights swept by the rotors of the turbine models in use, metres. */
function rotorSpans(data: SceneData): (readonly [number, number])[] {
  return [...new Set(data.turbines.filter((t) => t.hub_m && t.rotor_m).map((t) => `${t.hub_m}:${t.rotor_m}`))].map(
    (key) => {
      const [hub, rotor] = key.split(":").map(Number);
      return [hub - rotor / 2, hub + rotor / 2] as const;
    },
  );
}

/** The levels drawn: those above the ground and under the height shown. */
function shownLevels(data: SceneData, ceiling: number): number[] {
  return data.sea_level_heights_m
    .map((h, k) => ({ h, k }))
    .filter(({ h, k }) => k > 0 && h <= ceiling)
    .map(({ k }) => k);
}

/** Every mesh of the scene, in km (heights unscaled: the renderer applies the exaggeration). */
function build(p: Prepared, heights: Float32Array, o: Options): Built {
  const { data, nxd, nyd, xd, yd, ground, land } = p;
  const own = data.domains[data.domain - 1];
  const top = o.ceiling / 1000;
  const floor = -0.05 * top;
  const z = (metres: number) => Math.min(metres, o.ceiling) / 1000;
  const meshes: Mesh[] = [];
  const shown = shownLevels(data, o.ceiling);
  const hasDepth = data.display.source === "tiles";

  if (o.layers.has("terrain")) {
    // The land lit on the graphics card by the low sun of the north-west, with a fine grain; the
    // open sea by its own program (its depth, the sky and the sun on it); without depths, a sea of
    // 40 m everywhere
    const dx = (own.east - own.west) / nxd;
    const dy = (own.north - own.south) / nyd;
    const heightAt = (i: number, j: number) =>
      z(land[Math.min(Math.max(j, 0), nyd - 1) * nxd + Math.min(Math.max(i, 0), nxd - 1)]);
    const below = (k: number) => (hasDepth ? Math.max(0, -ground[k]) : 40);
    const normals: [number, number, number][] = new Array(nxd * nyd);
    for (let j = 0; j < nyd; j++) {
      for (let i = 0; i < nxd; i++) {
        const gx = ((heightAt(i + 1, j) - heightAt(i - 1, j)) * o.shadeScale) / (2 * dx);
        const gy = ((heightAt(i, j + 1) - heightAt(i, j - 1)) * o.shadeScale) / (2 * dy);
        normals[j * nxd + i] = [-gx, -gy, 1];
      }
    }
    const colour = (k: number): Rgba => {
      if (ground[k] <= 0) return ramp(o.tones.sea, -below(k));
      const c = ramp(LAND, ground[k]);
      return [c[0] * 1.06, c[1] * 1.06, c[2] * 1.04, 1];
    };
    const terrain = new MeshBuilder("triangles", false, 0, {
      ambient: 0.5,
      grain: 330 / Math.max(own.east - own.west, own.north - own.south),
      fixed: true,
    });
    const sea: number[] = [],
      depths: number[] = [];
    for (let j = 0; j < nyd - 1; j++) {
      for (let i = 0; i < nxd - 1; i++) {
        const corners = [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j + 1],
        ].map(([ci, cj]) => cj * nxd + ci);
        const open = corners.every((k) => ground[k] <= 0);
        for (const index of [0, 1, 2, 0, 2, 3]) {
          const k = corners[index],
            x = xd[k % nxd],
            y = yd[Math.floor(k / nxd)];
          if (open) {
            sea.push(x, y, 0);
            depths.push(below(k));
          } else terrain.vertex(x, y, z(land[k]), colour(k), normals[k]);
        }
      }
    }
    meshes.push(terrain.build(), {
      positions: new Float32Array(sea),
      mode: "triangles",
      sea: { depths: new Float32Array(depths), tones: o.tones.seaTones },
    });
    // The sides of the terrain, down to the floor of the box: lit by their side, darker downward
    const sides = new MeshBuilder("triangles", false, 0, { ambient: 0.62 });
    const high: Rgba = [o.tones.skirt[0] * 1.5, o.tones.skirt[1] * 1.5, o.tones.skirt[2] * 1.5, 1];
    const low: Rgba = [o.tones.skirt[0] * 0.7, o.tones.skirt[1] * 0.7, o.tones.skirt[2] * 0.7, 1];
    const side = (points: [number, number][], normal: [number, number, number]) => {
      for (let n = 0; n < points.length - 1; n++) {
        const [i0, j0] = points[n];
        const [i1, j1] = points[n + 1];
        const a: [number, number, number] = [xd[i0], yd[j0], z(land[j0 * nxd + i0])];
        const b: [number, number, number] = [xd[i1], yd[j1], z(land[j1 * nxd + i1])];
        const quad: [[number, number, number], Rgba][] = [
          [a, high],
          [b, high],
          [[b[0], b[1], floor], low],
          [[a[0], a[1], floor], low],
        ];
        for (const index of [0, 1, 2, 0, 2, 3]) sides.vertex(...quad[index][0], quad[index][1], normal);
      }
    };
    side(
      Array.from({ length: nxd }, (_, i) => [i, 0]),
      [0, -1, 0],
    );
    side(
      Array.from({ length: nxd }, (_, i) => [i, nyd - 1]),
      [0, 1, 0],
    );
    side(
      Array.from({ length: nyd }, (_, j) => [0, j]),
      [-1, 0, 0],
    );
    side(
      Array.from({ length: nyd }, (_, j) => [nxd - 1, j]),
      [1, 0, 0],
    );
    meshes.push(sides.build());

    // The coast: where the ground crosses 0 m, between the points of the grid
    const coast = new MeshBuilder("lines");
    const lift = top * 0.002;
    for (let j = 0; j < nyd - 1; j++) {
      for (let i = 0; i < nxd - 1; i++) {
        const corners: [number, number][] = [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j + 1],
        ];
        const crossings: [number, number][] = [];
        for (let e = 0; e < 4; e++) {
          const [ia, ja] = corners[e];
          const [ib, jb] = corners[(e + 1) % 4];
          const ga = ground[ja * nxd + ia];
          const gb = ground[jb * nxd + ib];
          if (ga > 0 !== gb > 0) {
            const f = ga / (ga - gb);
            crossings.push([xd[ia] + (xd[ib] - xd[ia]) * f, yd[ja] + (yd[jb] - yd[ja]) * f]);
          }
        }
        for (let c = 0; c + 1 < crossings.length; c += 2)
          coast.line([...crossings[c], lift], [...crossings[c + 1], lift], o.tones.coast);
      }
    }
    meshes.push(coast.build());
  }

  // The levels, by their outline (the real cells are the layer "cells")
  if (o.layers.has("sheets")) {
    const step = Math.max(1, Math.round(Math.max(nxd, nyd) / 60));
    const columns = Array.from({ length: Math.ceil(nxd / step) }, (_, n) => Math.min(n * step, nxd - 1));
    const rows = Array.from({ length: Math.ceil(nyd / step) }, (_, n) => Math.min(n * step, nyd - 1));
    if (columns[columns.length - 1] !== nxd - 1) columns.push(nxd - 1);
    if (rows[rows.length - 1] !== nyd - 1) rows.push(nyd - 1);
    const outline = new MeshBuilder("lines");
    for (const k of shown) {
      const h = levelOnDisplay(p, heights, k);
      const edge = (points: [number, number][]) => {
        for (let n = 0; n < points.length - 1; n++) {
          const [i0, j0] = points[n];
          const [i1, j1] = points[n + 1];
          if (h[j0 * nxd + i0] > o.ceiling || h[j1 * nxd + i1] > o.ceiling) continue;
          outline.line([xd[i0], yd[j0], z(h[j0 * nxd + i0])], [xd[i1], yd[j1], z(h[j1 * nxd + i1])], o.tones.sheetEdge);
        }
      };
      edge(columns.map((i) => [i, 0]));
      edge(columns.map((i) => [i, nyd - 1]));
      edge(rows.map((j) => [0, j]));
      edge(rows.map((j) => [nxd - 1, j]));
    }
    meshes.push(outline.build());
  }

  // The real cells of the domain shown and of the domains nested in it, each domain with its own
  // spacing (one line in `every` when they are too many to read): on the ground, or on every
  // level shown, following it over the relief (never both)
  if (o.cells !== "none") {
    const lines = new MeshBuilder("lines");
    const lift = top * 0.004;
    const width = own.east - own.west;
    const depth = own.north - own.south;
    const surfaces = o.cells === "ground" ? [land] : shown.map((k) => levelOnDisplay(p, heights, k));
    const fade = o.cells === "ground" ? 1 : 0.55;
    const step = width / nxd;
    for (const surface of surfaces) {
      const heightAt = (x: number, y: number) => {
        const i = Math.min(nxd - 1, Math.max(0, Math.floor(((x - own.west) / width) * nxd)));
        const j = Math.min(nyd - 1, Math.max(0, Math.floor(((y - own.south) / depth) * nyd)));
        return surface[j * nxd + i];
      };
      for (const d of cellDomains(data)) {
        const every = cellsEvery(d);
        const [r, g, b, a] = d.number === data.domain ? o.tones.cells : o.tones.cellsNested;
        const colour: Rgba = [r, g, b, a * fade];
        const along = (x0: number, y0: number, x1: number, y1: number) => {
          const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
          for (let k = 0; k < n; k++) {
            const [ax, ay] = [x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n];
            const [bx, by] = [x0 + ((x1 - x0) * (k + 1)) / n, y0 + ((y1 - y0) * (k + 1)) / n];
            const [ha, hb] = [heightAt(ax, ay), heightAt(bx, by)];
            if (ha > o.ceiling || hb > o.ceiling) continue;
            lines.line([ax, ay, z(ha) + lift], [bx, by, z(hb) + lift], colour);
          }
        };
        for (let i = 0; i <= d.cells_x; i += every) along(d.west + i * d.dx_km, d.south, d.west + i * d.dx_km, d.north);
        for (let j = 0; j <= d.cells_y; j += every) along(d.west, d.south + j * d.dx_km, d.east, d.south + j * d.dx_km);
        if (d.cells_x % every) along(d.east, d.south, d.east, d.north);
        if (d.cells_y % every) along(d.west, d.north, d.east, d.north);
      }
    }
    meshes.push(lines.build());
  }

  // The air of each farm: a column over its turbines, from the sea to the top of the blades
  if (o.layers.has("air")) {
    const fill = new MeshBuilder("triangles", true, 5_000);
    const edges = new MeshBuilder("lines");
    for (const farm of data.farms) {
      const own = data.turbines.filter((t) => t.farm === farm.id);
      const hull = convexHull(own.map((t) => [t.x, t.y]));
      const tip = Math.max(0, ...own.map((t) => (t.hub_m ?? 0) + (t.rotor_m ?? 0) / 2));
      if (hull.length < 3 || !tip) continue;
      const h = z(tip);
      hull.forEach(([x0, y0], n) => {
        const [x1, y1] = hull[(n + 1) % hull.length];
        const quad: [number, number, number][] = [
          [x0, y0, 0],
          [x1, y1, 0],
          [x1, y1, h],
          [x0, y0, h],
        ];
        for (const v of [0, 1, 2, 0, 2, 3]) fill.vertex(...quad[v], COLUMN);
        edges.line([x0, y0, h], [x1, y1, h], COLUMN_EDGE);
        edges.line([x0, y0, 0], [x0, y0, h], COLUMN_EDGE);
      });
    }
    meshes.push(fill.build(), edges.build());
  }

  // The box: its floor outlined, in the décor, and four walls of glass with a line at each round height
  const marginX = (own.east - own.west) * 0.04;
  const marginY = (own.north - own.south) * 0.04;
  const box = {
    west: own.west - marginX,
    east: own.east + marginX,
    south: own.south - marginY,
    north: own.north + marginY,
    floor,
    top,
  };
  const framed = boxMeshes(box, o.tones, niceStep(o.ceiling, 4) / 1000);
  return { meshes: [...framed.meshes, ...meshes], walls: framed.walls, box };
}

/** The curtain: the layers as bands along one line of the grid, moved by hand in the view. Built
    apart from the rest of the scene: moving it rebuilds nothing else. */
function curtainOf(p: Prepared, heights: Float32Array, o: Options, where: Curtain): Cut {
  const { nxd, nyd, xd, yd, land } = p;
  const z = (metres: number) => Math.min(metres, o.ceiling) / 1000;
  const rotors = rotorSpans(p.data);
  const shown = shownLevels(p.data, o.ceiling);
  if (!o.layers.has("curtain") || !shown.length) return { meshes: [], curtain: null };
  const along = where.axis === "x" ? nxd : nyd;
  const fixed = Math.round((((where.axis === "x" ? nyd : nxd) - 1) * where.share) / 100);
  const index = (n: number) => (where.axis === "x" ? fixed * nxd + n : n * nxd + fixed);
  const at = (n: number): [number, number] => (where.axis === "x" ? [xd[n], yd[fixed]] : [xd[fixed], yd[n]]);
  const bands = new MeshBuilder("triangles", true, 10_000);
  const lines = new MeshBuilder("lines");
  const last = shown[shown.length - 1];
  const level = (k: number) => (k === 0 ? land : levelOnDisplay(p, heights, k));
  const places = where.axis === "x" ? xd : yd;
  const curtain: Cut["curtain"] = {
    axis: where.axis,
    at: where.axis === "x" ? yd[fixed] : xd[fixed],
    read: (place, metres) => {
      const n = index(clamp(Math.round((place - places[0]) / (places[1] - places[0])), 0, along - 1));
      if (place < places[0] - (places[1] - places[0]) || place > places[along - 1] + (places[1] - places[0]))
        return null;
      for (let k = 0; k < last; k++) {
        const low = level(k)[n],
          high = level(k + 1)[n];
        if (metres >= low && metres < high && high <= o.ceiling) return { level: k, low, high };
      }
      return null;
    },
  };
  for (let k = 0; k < last; k++) {
    const below = level(k);
    const above = level(k + 1);
    for (let n = 0; n < along - 1; n++) {
      if (Math.max(above[index(n)], above[index(n + 1)]) > o.ceiling) continue;
      const quad: [number, number, number][] = [
        [...at(n), z(below[index(n)])],
        [...at(n + 1), z(below[index(n + 1)])],
        [...at(n + 1), z(above[index(n + 1)])],
        [...at(n), z(above[index(n)])],
      ];
      // The middle of the layer above the ground: in a rotor or not, as in the vertical levels
      const middle =
        (below[index(n)] + below[index(n + 1)] + above[index(n)] + above[index(n + 1)]) / 4 -
        (land[index(n)] + land[index(n + 1)]) / 2;
      // From green near the sea to blue aloft, every other layer lighter; orange in the rotors
      const tint = mixTints(GRADIENT_LOW, GRADIENT_HIGH, Math.min(1, k / Math.max(1, last - 1)));
      let colour: Rgba = k % 2 ? tint : [tint[0], tint[1], tint[2], tint[3] * 0.55];
      if (o.layers.has("rotor") && rotors.some(([a, b]) => middle >= a && middle <= b))
        colour = k % 2 ? ROTOR_A : ROTOR_B;
      for (const v of [0, 1, 2, 0, 2, 3]) bands.vertex(...quad[v], colour);
    }
  }
  for (let k = 1; k <= last; k++) {
    const h = level(k);
    for (let n = 0; n < along - 1; n++) {
      if (Math.max(h[index(n)], h[index(n + 1)]) > o.ceiling) continue;
      lines.line([...at(n), z(h[index(n)])], [...at(n + 1), z(h[index(n + 1)])], o.tones.curtainLine);
    }
  }
  // At its foot, a band of light across the ground: the cut reads as a scan through the domain
  const glow = new MeshBuilder("triangles", true, 9_000);
  const glowing = o.tones.curtainGlow;
  const faded: Rgba = [glowing[0], glowing[1], glowing[2], 0];
  const across = where.axis === "x" ? nyd : nxd;
  const reach = Math.max(1, Math.round(across / 60));
  const foot = (n: number, step: number): [number, number, number] => {
    const c = Math.min(across - 1, Math.max(0, fixed + step));
    return where.axis === "x"
      ? [xd[n], yd[c], z(land[c * nxd + n]) + 0.002]
      : [xd[c], yd[n], z(land[n * nxd + c]) + 0.002];
  };
  for (let n = 0; n < along - 1; n++) {
    lines.line(foot(n, 0), foot(n + 1, 0), o.tones.curtainFoot);
    for (const step of [-reach, reach]) {
      const quad = [foot(n, 0), foot(n + 1, 0), foot(n + 1, step), foot(n, step)];
      const tone = [glowing, glowing, faded, faded];
      for (const v of [0, 1, 2, 0, 2, 3]) glow.vertex(...quad[v], tone[v]);
    }
  }
  return { meshes: [bands.build(), lines.build(), glow.build()], curtain };
}

/** Median distance from a turbine to its nearest neighbour (km); 0 for a single turbine. */
function typicalSpacing(points: { x: number; y: number }[]): number {
  const every = Math.ceil(points.length / 2000);
  const nearest: number[] = [];
  points.forEach((a, n) => {
    if (n % every) return;
    let best = Infinity;
    for (const b of points) {
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > 1e-6 && d < best) best = d;
    }
    if (Number.isFinite(best)) nearest.push(best);
  });
  nearest.sort((a, b) => a - b);
  return nearest.length ? nearest[Math.floor(nearest.length / 2)] : 0;
}

/**
 * Turbines: the model of the other pages (turbines/turbineModel), all facing one way; one geometry
 * repeated. Hub height and rotor diameter are exact; widths follow the vertical stretch unless
 * neighbours would overlap (rotor radius at most 0.42 × the usual spacing, beyond about ×15). A
 * line along the tower and each blade keeps them visible from afar.
 */
function turbineMeshes(p: Prepared, o: Options, scale: number): Mesh[] {
  const { data, nxd, nyd, land } = p;
  const own = data.domains[data.domain - 1];
  const turbines = data.turbines.filter((t) => t.hub_m != null);
  if (!turbines.length) return [];
  const spacing = typicalSpacing(turbines);
  const sites = turbines.map((t): Site => {
    const radius = (t.rotor_m ?? 0) / 2;
    const i = Math.min(nxd - 1, Math.max(0, Math.floor(((t.x - own.west) / (own.east - own.west)) * nxd)));
    const j = Math.min(nyd - 1, Math.max(0, Math.floor(((t.y - own.south) / (own.north - own.south)) * nyd)));
    const stretch = spacing > 0 && radius > 0 ? Math.min(scale, (0.42 * spacing * 1000) / radius) : scale;
    return {
      x: t.x,
      y: t.y,
      base: land[j * nxd + i] / 1000,
      hub: t.hub_m!,
      rotor: t.rotor_m ?? 0,
      across: stretch / 1000,
    };
  });
  return sceneTurbines(sites, { up: 1 / 1000, ceiling: o.ceiling / 1000, tones: o.tones });
}

type ReliefMode = "geography" | "tiles";

function useScene(draft: Case, domain: number, mode: ReliefMode, relief: string) {
  // One path for the relief, searched by the server (empty: the engine's geography, else the
  // tiles); or the public tiles first, the geography when they cannot be had
  const request = useMemo(
    () => ({
      case: draft,
      domain,
      relief: mode === "geography" ? relief.trim() || null : null,
      tiles_first: mode === "tiles",
    }),
    [draft, domain, mode, relief],
  );
  const [body] = useDebouncedValue(request, 500);
  return useQuery({
    queryKey: [
      "method-scene",
      body.domain,
      body.relief,
      body.tiles_first,
      body.case.grid,
      body.case.dynamics,
      body.case.namelist_input,
      body.case.farms,
      body.case.turbine_types,
    ],
    queryFn: () => post<SceneData>("/api/method/scene", body),
    retry: false,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
  });
}

/** The area of the turbines (km), of one farm or of all, or null when there are none. */
function farmArea(
  data: SceneData,
  farm?: string | null,
): { west: number; east: number; south: number; north: number } | null {
  const sites = data.turbines.filter((t) => t.hub_m != null && (!farm || t.farm === farm));
  if (!sites.length) return null;
  const xs = sites.map((t) => t.x);
  const ys = sites.map((t) => t.y);
  return { west: Math.min(...xs), east: Math.max(...xs), south: Math.min(...ys), north: Math.max(...ys) };
}

/** Cells a side of a lit level above the ground: such a level is smooth, a coarse sheet draws it
    the same and is built at once as the pointer goes from level to level */
const LIT_CELLS = 48;

/** The level ``k`` (0: the ground, which follows every point of the relief) as a light sheet over
    the domain, with its outline. */
function levelSheet(p: Prepared, heights: Float32Array, k: number, ceiling: number, tones: Tones): Mesh[] {
  const { nxd, nyd, xd, yd, land } = p;
  const h = k === 0 ? land : levelOnDisplay(p, heights, k);
  let lowest = Infinity;
  for (let n = 0; n < h.length; n++) lowest = Math.min(lowest, h[n]);
  if (!(lowest <= ceiling)) return [];
  const z = (metres: number) => Math.min(metres, ceiling) / 1000;
  const sheet = new MeshBuilder("triangles", true, 20_000);
  const outline = new MeshBuilder("lines");
  const at = (i: number, j: number): [number, number, number] => [xd[i], yd[j], z(h[j * nxd + i])];
  // The points drawn along a side: every one for the ground, one in a few above it, the last always
  const step = k === 0 ? 1 : Math.max(1, Math.ceil(Math.max(nxd, nyd) / LIT_CELLS));
  const drawn = (count: number) => [
    ...Array.from({ length: Math.ceil((count - 1) / step) }, (_, n) => n * step),
    count - 1,
  ];
  const is = drawn(nxd),
    js = drawn(nyd);
  for (let b = 0; b < js.length - 1; b++) {
    for (let a = 0; a < is.length - 1; a++) {
      const quad = [at(is[a], js[b]), at(is[a + 1], js[b]), at(is[a + 1], js[b + 1]), at(is[a], js[b + 1])];
      for (const v of [0, 1, 2, 0, 2, 3]) sheet.vertex(...quad[v], tones.levelLit);
    }
  }
  for (let a = 0; a < is.length - 1; a++) {
    outline.line(at(is[a], 0), at(is[a + 1], 0), tones.levelEdge);
    outline.line(at(is[a], nyd - 1), at(is[a + 1], nyd - 1), tones.levelEdge);
  }
  for (let b = 0; b < js.length - 1; b++) {
    outline.line(at(0, js[b]), at(0, js[b + 1]), tones.levelEdge);
    outline.line(at(nxd - 1, js[b]), at(nxd - 1, js[b + 1]), tones.levelEdge);
  }
  return [sheet.build(), outline.build()];
}

/** View of one farm, from the south-west and a little above: its area (3 km at least) and the
    column above it in the frame; without a farm chosen, the whole box. */
function framing(box: Built["box"], scale: number, data: SceneData, aspect: number, farm?: string | null): Camera {
  const area = farm == null ? null : farmArea(data, farm);
  if (!area) return wholeBox(box, scale, aspect);
  const span = Math.max(1.2 * Math.max(area.east - area.west, area.north - area.south), 3);
  const x = (area.west + area.east) / 2;
  const y = (area.south + area.north) / 2;
  return fitCamera(
    -0.62,
    0.26,
    corners(x - span / 2, x + span / 2, y - span / 2, y + span / 2, box.floor * scale, box.top * scale),
    aspect,
  );
}

/** The whole box, seen from the south-west and above, its top at the top of the frame: also the
    farthest the wheel zooms out (a little beyond). */
function wholeBox(box: Built["box"], scale: number, aspect: number): Camera {
  return fitCamera(
    -0.62,
    0.44,
    corners(box.west, box.east, box.south, box.north, box.floor * scale, box.top * scale),
    aspect,
  );
}

/** The eight corners of a box (km, heights already exaggerated). */
function corners(
  west: number,
  east: number,
  south: number,
  north: number,
  low: number,
  high: number,
): [number, number, number][] {
  return [west, east].flatMap((x) =>
    [south, north].flatMap((y) => [low, high].map((z): [number, number, number] => [x, y, z])),
  );
}

/** Where the label of each farm points: the middle of its turbines, above the highest rotor (km, m). */
function farmAnchors(data: SceneData): { id: string; name: string; x: number; y: number; top_m: number }[] {
  return data.farms.flatMap((farm) => {
    const sites = data.turbines.filter((t) => t.farm === farm.id);
    if (!sites.length) return [];
    const x = sites.reduce((sum, t) => sum + t.x, 0) / sites.length;
    const y = sites.reduce((sum, t) => sum + t.y, 0) / sites.length;
    const top_m = Math.max(...sites.map((t) => (t.hub_m ?? 0) + (t.rotor_m ?? 0) / 2));
    return [{ id: farm.id, name: farm.name, x, y, top_m }];
  });
}

/** The part of the height shown, from the ground, where a press takes the curtain. */
const CURTAIN_FOOT_SHARE = 0.3;

/** The farm to frame, and a counter so that choosing it again frames it again. */
interface Focus {
  farm: string | null;
  n: number;
}

function Canvas({
  data,
  options,
  curtain,
  scale,
  focus,
  orbit,
  onFarm,
  onCurtain,
}: {
  data: SceneData;
  options: Options;
  curtain: Curtain;
  scale: number;
  focus: Focus;
  orbit: boolean;
  onFarm: (farm: string) => void;
  onCurtain: (share: number) => void;
}) {
  const f = useFormat();
  const parts = useSceneParts();
  const { canvas, overlay, tags: farmLabels, reading, compass } = parts;
  const anchors = useMemo(() => farmAnchors(data), [data]);
  const onFarmRef = useRef(onFarm);
  onFarmRef.current = onFarm;
  const onCurtainRef = useRef(onCurtain);
  onCurtainRef.current = onCurtain;
  const renderer = useRef<SceneRenderer | null>(null);
  const prepared = useMemo(() => prepare(data), [data]);
  const heights = useMemo(() => decode(data.heights_m), [data.heights_m]);
  const built = useMemo(() => build(prepared, heights, options), [prepared, heights, options]);
  const curtained = useMemo(
    () => curtainOf(prepared, heights, options, curtain),
    [prepared, heights, options, curtain],
  );
  // The turbines' widths follow the exaggeration: rebuilt with it (the rest is not)
  const turbines = useMemo(
    () => (options.layers.has("turbines") ? turbineMeshes(prepared, options, scale) : []),
    [prepared, options, scale],
  );
  const [error, setError] = useState<unknown>(null);
  const framed = useRef("");
  // The farm framed last, kept when the height shown or the exaggeration changes
  const framedFarm = useRef(focus.farm);
  framedFarm.current = focus.farm;
  // Width over height of the frame, for the camera to fit the column in it
  const aspect = () => {
    const element = canvas.current;
    return element && element.clientHeight > 0 ? element.clientWidth / element.clientHeight : 2;
  };
  const hovered = useSyncExternalStore(levelHover.subscribe, levelHover.get);
  // The level lit: built once per level for this scene and height shown
  const sheets = useMemo(() => new Map<number, Mesh[]>(), [prepared, heights, options.ceiling, options.tones]);
  const lit = useMemo(() => {
    if (hovered === null) return [];
    if (!sheets.has(hovered))
      sheets.set(hovered, levelSheet(prepared, heights, hovered, options.ceiling, options.tones));
    return sheets.get(hovered)!;
  }, [prepared, heights, hovered, options.ceiling, options.tones, sheets]);

  // A farm chosen (in the list or on its label): the camera glides to it; none: all the farms
  useEffect(() => {
    if (focus.n > 0) renderer.current?.animateTo(framing(built.box, scale, data, aspect(), focus.farm));
    // Only when a farm is chosen
  }, [focus]);

  // Turning only while the scene can be seen
  useEffect(() => {
    const element = canvas.current;
    if (!orbit || !element) {
      renderer.current?.orbit(false);
      return;
    }
    const stop = watchVisible(element, (shown) => renderer.current?.orbit(shown));
    return () => {
      stop();
      renderer.current?.orbit(false);
    };
  }, [orbit]);

  // One label per farm: its name above it, on a thin line down to it; a click frames the farm
  useEffect(() => {
    farmLabels.current?.replaceChildren(
      ...anchors.map((anchor) => sceneTag(anchor.name, () => onFarmRef.current(anchor.id))),
    );
  }, [anchors]);

  useEffect(() => {
    if (!canvas.current) return;
    try {
      // At opening the box turns a slow quarter turn into place (animateTo skips it for people
      // who ask to reduce animations)
      const end = framing(built.box, scale, data, aspect());
      const view = new SceneRenderer(canvas.current, { ...end, azimuth: end.azimuth + Math.PI / 2 });
      renderer.current = view;
      view.animateTo(end, 2400);
    } catch (problem) {
      setError(problem);
    }
    return () => {
      renderer.current?.destroy();
      renderer.current = null;
    };
    // One renderer for the life of the view
  }, []);

  useEffect(() => {
    const view = renderer.current;
    const box = overlay.current;
    if (!view || !box) return;
    view.zScale = scale;
    view.background = options.tones.background;
    view.decor = decorOf(built.box, options.tones);
    const fit = framing(built.box, scale, data, aspect(), framedFarm.current);
    view.maxDistance = Math.max(wholeBox(built.box, scale, aspect()).distance, fit.distance) * 1.35;
    view.minDistance = 0.002 * view.maxDistance;
    view.camera.distance = Math.min(view.camera.distance, view.maxDistance);
    view.setMeshes([...built.meshes, ...curtained.meshes, ...turbines, ...lit]);
    // Another domain, height shown or exaggeration: the camera glides until the top of the column
    // is the top of the frame
    const key = `${data.domain}:${options.ceiling}:${scale}`;
    if (framed.current !== key) {
      if (framed.current) view.animateTo(fit);
      framed.current = key;
    }
    // Labels of the box: altitudes on the far vertical edge, distances along the two near edges
    const step = niceStep(Math.max(built.box.east - built.box.west, built.box.north - built.box.south), 6);
    const heightStep = niceStep(options.ceiling, 4);
    const digits = decimals(step);
    // The curtain under the pointer: the layer there is read beside the pointer and its level lit;
    // a press on its foot (the lowest part of the height shown) moves it across the domain, at the
    // height it was taken; higher up, a press turns the camera as anywhere else
    const cut = curtained.curtain;
    const meet = (x: number, y: number) => {
      if (!cut) return null;
      const { eye, way } = view.ray(x, y);
      const across = cut.axis === "x" ? 1 : 0;
      const far = Math.abs(way[across]) < 1e-9 ? -1 : (cut.at - eye[across]) / way[across];
      if (far <= 0) return null;
      const z = eye[2] + far * way[2];
      const metres = (z / view.zScale) * 1000;
      const layer = cut.read(eye[1 - across] + far * way[1 - across], metres);
      return layer && { ...layer, z, foot: metres <= CURTAIN_FOOT_SHARE * options.ceiling };
    };
    view.onPoint = (at) => {
      const layer = at && meet(at[0], at[1]);
      levelHover.set(layer ? layer.level : null);
      if (canvas.current) canvas.current.style.cursor = layer?.foot ? "move" : "grab";
      const label = reading.current;
      if (!label) return;
      label.style.display = layer ? "block" : "none";
      if (layer && at) {
        label.textContent = `${f.number(layer.low, 0)} – ${f.number(layer.high, 0)} m`;
        label.style.transform = `translate(${Math.round(at[0]) + 14}px, ${Math.round(at[1]) - 8}px)`;
      }
    };
    view.grab = (x, y) => {
      const taken = meet(x, y);
      if (!taken?.foot || !cut) return null;
      const across = cut.axis === "x" ? 1 : 0;
      const [from, to] = cut.axis === "x" ? [built.box.south, built.box.north] : [built.box.west, built.box.east];
      return (px, py) => {
        const { eye, way } = view.ray(px, py);
        const far = Math.abs(way[2]) < 1e-9 ? -1 : (taken.z - eye[2]) / way[2];
        if (far > 0)
          onCurtainRef.current(clamp(((eye[across] + far * way[across] - from) / (to - from)) * 100, 0, 100));
      };
    };
    view.onFrame = (matrix, width, height) => {
      // The top of the box (the height shown), then the round altitudes downwards; distances from
      // the south-west corner of the box, the last one with its unit
      const up = [{ z: options.ceiling / 1000, text: `${f.number(options.ceiling, 0)} m` }];
      for (let k = Math.ceil(options.ceiling / heightStep - 1.4); k > 0; k--)
        up.push({ z: (k * heightStep) / 1000, text: `${f.number(k * heightStep, decimals(heightStep))} m` });
      boxOverlay(
        box,
        view,
        matrix,
        width,
        height,
        built.box,
        built.walls,
        up,
        step,
        (km, last) => (last ? `${f.number(km, digits)} km` : f.number(km, digits)),
        compass.current,
      );
      // The farms' labels, with the turbines only
      const layer = farmLabels.current;
      if (layer)
        placeTags(
          layer,
          anchors.map((anchor) =>
            options.layers.has("turbines")
              ? project(matrix, [anchor.x, anchor.y, (anchor.top_m / 1000) * view.zScale], width, height)
              : null,
          ),
          width,
          height,
        );
    };
    view.request();
  }, [built, curtained, turbines, lit, scale, data.domain, options.ceiling, options.layers, options.tones, anchors, f]);

  if (error) return <ErrorState error={error} />;
  return <SceneFrame parts={parts} tones={options.tones} />;
}

export function SceneControls({ draft }: { draft: Case }) {
  const t = useT(messages);
  const f = useFormat();
  // The outermost domain first: the whole region
  const [domain, setDomain] = useState(1);
  const [relief, setRelief] = useState("");
  // Kept from one opening to the next
  const [mode, setMode] = useLocalStorage<ReliefMode>({
    key: "ows-scene-relief",
    defaultValue: "geography",
    getInitialValueInEffect: false,
  });
  // The curtain only on demand
  const [layers, setLayers] = useState<Layer[]>(["terrain", "sheets", "rotor", "turbines"]);
  const [cells, setCells] = useState<Cells>("none");
  const [focus, setFocus] = useState<Focus>({ farm: null, n: 0 });
  const [orbit, setOrbit] = useState(false);
  const [ceiling, setCeiling] = useState(HEIGHTS[1].value);
  const [exaggeration, setExaggeration] = useState<number | null>(null);
  const [curtainAxis, setCurtainAxis] = useState<"x" | "y">("x");
  const [curtainShare, setCurtainShare] = useState(50);
  const selectedDomain = Math.min(domain, Math.max(1, draft.grid.domains.length));
  const scene = useScene(draft, selectedDomain, mode, relief);
  const data = scene.data;
  const light = useComputedColorScheme("light") === "light";
  // At first the curtain stands just behind the farms, as seen from the south-west: the turbines
  // read against the levels (once per domain; the slider moves it after)
  const placed = useRef<number | null>(null);
  useEffect(() => {
    if (!data || placed.current === data.domain) return;
    placed.current = data.domain;
    const area = farmArea(data);
    const box = data.domains[data.domain - 1];
    if (!area) return;
    const margin = 0.15 * Math.max(area.east - area.west, area.north - area.south, 2);
    const share =
      curtainAxis === "x"
        ? (area.north + margin - box.south) / (box.north - box.south)
        : (area.east + margin - box.west) / (box.east - box.west);
    setCurtainShare(Math.round(Math.min(1, Math.max(0, share)) * 100));
    // Only when another domain's scene arrives
  }, [data]);
  const own = data?.domains[data.domain - 1];
  const width = own ? Math.max(own.east - own.west, own.north - own.south) : 100;
  // Heights offered: those under the top of the model, then the whole column, up to the top exactly
  const modelTop = data?.sea_level_heights_m.at(-1);
  const heights = HEIGHTS.filter((height) => modelTop === undefined || Number(height.value) < modelTop);
  const shown = heights.some((height) => height.value === ceiling) ? ceiling : "all";
  const ceilingMetres = shown === "all" ? (modelTop ?? 20000) : Number(shown);
  // The shading of the relief follows the exaggeration that would make the box about a sixth as
  // high as it is wide (the view itself starts at ×10)
  const wanted = (0.16 * width) / (ceilingMetres / 1000);
  const automatic = EXAGGERATIONS.reduce(
    (best, value) => (Math.abs(Math.log(value / wanted)) < Math.abs(Math.log(best / wanted)) ? value : best),
    EXAGGERATIONS[0],
  );
  const factor = exaggeration ?? DEFAULT_EXAGGERATION;
  const options = useMemo<Options>(
    () => ({
      layers: new Set(layers),
      cells,
      ceiling: ceilingMetres,
      shadeScale: automatic,
      tones: light ? LIGHT_PAGE : DARK,
    }),
    [layers, cells, ceilingMetres, automatic, light],
  );
  const curtain = useMemo<Curtain>(() => ({ axis: curtainAxis, share: curtainShare }), [curtainAxis, curtainShare]);
  const position = EXAGGERATIONS.indexOf(factor);

  return (
    <Stack gap="sm">
      <Group justify="space-between" align="center" gap="sm">
        <Group gap="sm">
          {draft.grid.domains.length > 1 && (
            <SegmentedControl
              aria-label={t("domain")}
              size="xs"
              value={String(selectedDomain)}
              onChange={(value) => {
                setDomain(Number(value));
                setExaggeration(null);
              }}
              data={draft.grid.domains.map((_, index) => ({ value: String(index + 1), label: domainName(index) }))}
            />
          )}
          {(data ? farmAnchors(data).length > 0 : draft.farms.length > 0) && (
            <Select
              aria-label={t("farm")}
              placeholder={t("farm")}
              size="xs"
              w={190}
              clearable
              searchable
              disabled={!data}
              data={data ? farmAnchors(data).map((anchor) => ({ value: anchor.id, label: anchor.name })) : []}
              value={focus.farm}
              onChange={(farm) => setFocus((now) => ({ farm, n: now.n + 1 }))}
              comboboxProps={{ withinPortal: true }}
            />
          )}
          <SegmentedControl
            aria-label={t("ceiling")}
            size="xs"
            value={shown}
            onChange={(value) => {
              setCeiling(value);
              setExaggeration(null);
            }}
            data={[...heights, { value: "all", label: t("all") }]}
          />
        </Group>
        <Group gap={8}>
          <ToolBar label={t("tools")}>
            {(
              [
                ["terrain", "sheets", "curtain", "rotor"],
                ["turbines", "air"],
              ] as Layer[][]
            ).map((group) => (
              <ToolGroup key={group[0]}>
                {group.map((layer) => (
                  <ToolToggle
                    key={layer}
                    icon={LAYER_ICONS[layer]}
                    label={t(`layers.${layer}`)}
                    hint={t(`hints.${layer}`)}
                    active={layers.includes(layer)}
                    onChange={(on) => setLayers((now) => (on ? [...now, layer] : now.filter((item) => item !== layer)))}
                  />
                ))}
              </ToolGroup>
            ))}
            <ToolGroup>
              <ToolToggle icon={IconRotate360} label={t("orbit")} active={orbit} onChange={setOrbit} />
            </ToolGroup>
            <ToolChoice
              label={t("cells")}
              value={cells}
              onChange={setCells}
              options={(["none", "ground", "levels"] as const).map((value) => ({
                value,
                icon: CELL_ICONS[value],
                label: t(`cellsModes.${value}`),
                hint:
                  value === "none" || !data
                    ? undefined
                    : cellDomains(data)
                        .map((d) =>
                          t("cellsInfo", {
                            d: domainName(d.number - 1),
                            dx: f.number(d.dx_km, d.dx_km < 10 ? 1 : 0),
                            every: cellsEvery(d) > 1 ? t("every", { k: cellsEvery(d) }) : "",
                          }),
                        )
                        .join(" · "),
              }))}
            />
          </ToolBar>
        </Group>
      </Group>
      {scene.error ? (
        <ErrorState error={scene.error} onRetry={() => void scene.refetch()} />
      ) : !data ? (
        <SceneWaits tones={options.tones} />
      ) : (
        <Canvas
          data={data}
          options={options}
          curtain={curtain}
          scale={factor}
          focus={focus}
          orbit={orbit}
          onFarm={(farm) => setFocus((now) => ({ farm, n: now.n + 1 }))}
          onCurtain={setCurtainShare}
        />
      )}
      {!scene.error && (
        <Group gap="lg" wrap="nowrap" align="center">
          <Tooltip label={t("curtain")} withArrow>
            <span className="ows-slider-icon">
              <IconChartArea size={17} stroke={1.6} />
            </span>
          </Tooltip>
          <SegmentedControl
            aria-label={t("curtain")}
            size="xs"
            value={curtainAxis}
            onChange={(value) => setCurtainAxis(value)}
            data={[
              { value: "x", label: t("westEast") },
              { value: "y", label: t("southNorth") },
            ]}
          />
          <Tooltip label={t("exaggeration")} withArrow>
            <span className="ows-slider-icon">
              <IconArrowAutofitHeight size={17} stroke={1.6} />
            </span>
          </Tooltip>
          <Text size="xs" fw={600} w={36} className="ows-num">{`×${factor}`}</Text>
          <Slider
            style={{ flex: 1 }}
            aria-label={t("exaggeration")}
            size="sm"
            min={0}
            max={EXAGGERATIONS.length - 1}
            step={1}
            value={position >= 0 ? position : 0}
            onChange={(v) => setExaggeration(EXAGGERATIONS[v])}
            label={null}
          />
        </Group>
      )}
      <Fold
        title={t("sources")}
        aside={
          data && (
            <Text size="sm" c={data.source === "flat" ? "red" : "dimmed"}>
              {t(`used.${data.source}`)}
            </Text>
          )
        }
      >
        <Stack gap="sm">
          <SegmentedControl
            value={mode}
            onChange={(value) => setMode(value)}
            style={{ alignSelf: "flex-start" }}
            data={(["geography", "tiles"] as const).map((value) => ({
              value,
              label:
                value === "tiles" ? (
                  <Tooltip label={t("tilesInfo")} multiline w={300} withArrow>
                    <span>{t(`reliefModes.${value}`)}</span>
                  </Tooltip>
                ) : (
                  t(`reliefModes.${value}`)
                ),
            }))}
          />
          {mode === "geography" && (
            <PathInput
              label={<FieldLabel label={t("relief")} info={t("reliefInfo")} />}
              kind="any"
              placeholder={t("reliefEmpty")}
              value={relief}
              onChange={setRelief}
            />
          )}
          {data && data.source !== "flat" && data.source !== "tiles" && (
            <Text size="sm" c="dimmed">
              {t("usedPath")}{" "}
              <Text span ff="monospace" size="sm" c="var(--mantine-color-text)" style={{ overflowWrap: "anywhere" }}>
                {data.source_detail}
              </Text>
            </Text>
          )}
          {data?.problems.map((problem) => (
            <Text key={problem} size="sm" c={data.source === "flat" ? "red" : "dimmed"}>
              {problem}
            </Text>
          ))}
        </Stack>
      </Fold>
    </Stack>
  );
}
