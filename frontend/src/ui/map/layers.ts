/**
 * What every map draws of a project over the base map: its sources, empty until a page fills them,
 * and its layers, from the domains up to the marker. Their colours come with the theme (look.ts).
 */
import type {
  ExpressionSpecification,
  LayerSpecification,
  SourceSpecification,
  StyleSpecification,
} from "@maplibre/maplibre-gl-style-spec";
import type { Map as MapLibreMap } from "maplibre-gl";

import type { FeatureCollection } from "../../api/types";
import interFile from "../../assets/fonts/InterVariable.woff2?url";
import { type Basemap, placeNames, withRelief } from "./basemap";
import { DOMAIN_COLOR, type MapBase, MIXED, themePaint } from "./look";
import { MARKS_GONE } from "./standing";

// The project's labels in the application's typeface, drawn from the bundled file (online or not)
const LABEL_FONT = ["Inter Regular"];
const LABEL_FACES = { "Inter Regular": [{ url: new URL(interFile, window.location.href).href }] };

/** The lines of the domains: full for the outer one, then dashed, then dotted (in widths of the line) */
const DOMAIN_DASHES = [
  [1, 0],
  [3.2, 2.2],
  [1, 1.6],
  [4, 1.6, 1, 1.6],
];
export const dashOf = (number: number) => DOMAIN_DASHES[Math.min(number, DOMAIN_DASHES.length) - 1];
const DOMAIN_DASH: ExpressionSpecification = [
  "match",
  ["get", "number"],
  1,
  ["literal", DOMAIN_DASHES[0]],
  2,
  ["literal", DOMAIN_DASHES[1]],
  3,
  ["literal", DOMAIN_DASHES[2]],
  ["literal", DOMAIN_DASHES[3]],
];

// Feature states of a turbine or a point: how far it has come in ("in") and the light passing
// under it ("w"), set by a wave (waves.ts); how much its flat mark is seen ("seen", scene.ts)
const state = (name: string, otherwise: number): ExpressionSpecification => [
  "coalesce",
  ["feature-state", name],
  otherwise,
];
const COMING = state("in", 1);
const SEEN = state("seen", 1);

/** The turbines' marks: paler for a disabled farm and, while turbines are selected (keys
    "farm:number"), for the others */
export const turbineOpacity = (selected: string[] = []): ExpressionSpecification => {
  const pale: ExpressionSpecification = ["case", ["==", ["get", "enabled"], false], 0.42, 1];
  const others: ExpressionSpecification = [
    "!",
    ["in", ["concat", ["get", "farm"], ":", ["to-string", ["get", "number"]]], ["literal", selected]],
  ];
  return ["*", SEEN, COMING, selected.length ? ["case", others, 0.22, pale] : pale];
};
/** The size of a turbine's mark: from about 5 px seen from afar to 12 px on its own farm */
export const turbineSize = (k: number): ExpressionSpecification => [
  "interpolate",
  ["linear"],
  ["zoom"],
  6,
  0.2 * k,
  9,
  0.28 * k,
  11,
  0.42 * k,
  12,
  0.5 * k,
  16,
  0.65 * k,
];

const IDENTIFIED = ["turbines", "points"];
export const SOURCES = [
  "domains",
  "labels",
  "turbines",
  "marker",
  "selected",
  "points",
  "cross",
  "polygons",
  "cells",
  "measure",
  "lasso",
  "hand",
] as const;
export type ProjectSource = (typeof SOURCES)[number];
export const EMPTY: FeatureCollection = { type: "FeatureCollection", features: [] };
const sources = (): Record<string, SourceSpecification> =>
  Object.fromEntries(
    SOURCES.map((id) => [
      id,
      { type: "geojson", data: EMPTY as never, ...(IDENTIFIED.includes(id) ? { promoteId: "uid" } : {}) },
    ]),
  );

const kind = (name: string): ExpressionSpecification => ["==", ["get", "kind"], name];
const NONE: ExpressionSpecification = ["==", ["get", "number"], -1];
/** The layers of the domain lit under the pointer, and what picks it (null: none) */
export const HOVERED = ["domain-hover-fill", "domain-hover-line"];
export const hoveredDomain = (number: number | null): ExpressionSpecification => [
  "==",
  ["get", "number"],
  number ?? -1,
];

/** The turbines in 3D (standing.ts) go under this layer. */
export const OVER_STANDING = "turbine-dots";

const LAYERS: LayerSpecification[] = [
  { id: "domain-fill", type: "fill", source: "domains", paint: { "fill-opacity": 0.05 } },
  { id: "domain-casing", type: "line", source: "domains", paint: { "line-width": 5, "line-opacity": 0.7 } },
  { id: "domain-line", type: "line", source: "domains", paint: { "line-width": 2.5, "line-dasharray": DOMAIN_DASH } },
  // The domain a click would choose, lit under the pointer
  {
    id: HOVERED[0],
    type: "fill",
    source: "domains",
    filter: NONE,
    paint: { "fill-color": DOMAIN_COLOR, "fill-opacity": 0.1 },
  },
  {
    id: HOVERED[1],
    type: "line",
    source: "domains",
    filter: NONE,
    paint: { "line-color": DOMAIN_COLOR, "line-width": 4 },
  },
  {
    id: "domain-label",
    type: "symbol",
    source: "labels",
    layout: {
      "text-font": LABEL_FONT,
      "text-field": ["get", "label"],
      "text-size": 12,
      "text-anchor": "top-left",
      "text-offset": [0.4, 0.4],
    },
    paint: { "text-halo-width": 1.5 },
  },
  // What is taken by hand (the domains): the band along their edges, the outline that follows the
  // pointer, the corner handles and the figures
  { id: "hand-band", type: "fill", source: "hand", filter: kind("band"), paint: { "fill-opacity": 0.12 } },
  {
    id: "hand-line",
    type: "line",
    source: "hand",
    filter: kind("outline"),
    paint: { "line-width": 2, "line-dasharray": [2, 1.5] },
  },
  {
    id: "hand-handle",
    type: "circle",
    source: "hand",
    filter: kind("handle"),
    paint: { "circle-radius": ["case", ["get", "move"], 7, 5], "circle-stroke-width": 2 },
  },
  {
    id: "hand-label",
    type: "symbol",
    source: "hand",
    filter: kind("label"),
    layout: {
      "text-font": LABEL_FONT,
      "text-field": ["get", "text"],
      "text-size": 12,
      "text-max-width": 40,
      "text-allow-overlap": true,
      "text-ignore-placement": true,
      "text-anchor": ["case", ["get", "above"], "bottom", "center"],
      "text-offset": ["case", ["get", "above"], ["literal", [0, -1.3]], ["literal", [0, 0]]],
    },
    paint: { "text-halo-width": 1.5 },
  },
  // The grid of the farm domain (one source): fine lines thinned out when zoomed out (fitGrid), the
  // cells holding turbines filled by their number, the number written once a cell is large enough
  {
    id: "cell-line",
    type: "line",
    source: "cells",
    filter: kind("line"),
    paint: { "line-width": 0.6, "line-opacity": 0.3 },
  },
  {
    id: "cell-fill",
    type: "fill",
    source: "cells",
    filter: kind("cell"),
    paint: {
      "fill-opacity": [
        "case",
        MIXED,
        0.45,
        ["interpolate", ["linear"], ["get", "count"], 1, 0.08, 4, 0.14, 12, 0.22, 40, 0.32],
      ],
    },
  },
  {
    id: "cell-edge",
    type: "line",
    source: "cells",
    filter: kind("cell"),
    paint: { "line-width": ["case", MIXED, 2, 1], "line-opacity": ["case", MIXED, 1, 0.55] },
  },
  {
    id: "cell-lit",
    type: "fill",
    source: "cells",
    filter: kind("none"),
    paint: { "fill-opacity": 0, "fill-opacity-transition": { duration: 450, delay: 0 } },
  },
  {
    id: "cell-count",
    type: "symbol",
    source: "cells",
    minzoom: 10,
    filter: kind("cell"),
    layout: {
      "text-font": LABEL_FONT,
      "text-field": ["to-string", ["get", "count"]],
      "text-size": 12,
      "text-allow-overlap": false,
    },
    paint: { "text-opacity": 0.85 },
  },
  // The distance being measured: a dashed line and its points
  {
    id: "measure-line",
    type: "line",
    source: "measure",
    filter: ["==", ["geometry-type"], "LineString"],
    paint: { "line-width": 2, "line-dasharray": [3, 2] },
  },
  {
    id: "measure-point",
    type: "circle",
    source: "measure",
    filter: ["==", ["geometry-type"], "Point"],
    paint: { "circle-radius": 4, "circle-stroke-width": 2 },
  },
  { id: "lasso-fill", type: "fill", source: "lasso", paint: { "fill-opacity": 0.12 } },
  { id: "lasso-line", type: "line", source: "lasso", paint: { "line-width": 1.5, "line-dasharray": [2, 2] } },
  { id: "polygon-fill", type: "fill", source: "polygons", paint: { "fill-opacity": 0.14 } },
  { id: "polygon-line", type: "line", source: "polygons", paint: { "line-width": 1.5, "line-dasharray": [2, 1] } },
  // The wave of light under the turbines: from the one clicked, or under those coming in
  {
    id: "turbine-wave",
    type: "circle",
    source: "turbines",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 10, 14, 20],
      "circle-opacity": ["*", 0.5, state("w", 0)],
      "circle-blur": 0.75,
    },
  },
  // Selected turbines: a soft glow under each symbol; the symbols stay on top, readable, and the
  // others are dimmed
  {
    id: "selected",
    type: "circle",
    source: "selected",
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 4, 11, 6, 13, 9, 15, 13],
      "circle-opacity": 0.45,
      "circle-blur": 0.6,
    },
  },
  {
    id: "turbines",
    type: "symbol",
    source: "turbines",
    layout: {
      "icon-image": ["get", "icon"],
      "icon-size": turbineSize(1),
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
    },
    paint: { "icon-opacity": turbineOpacity() },
  },
  // The turbines already there, under those being added: small grey points
  {
    id: OVER_STANDING,
    type: "circle",
    source: "turbines",
    layout: { visibility: "none" },
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 1.6, 9, 2, 12, 3.4],
      "circle-opacity": ["interpolate", ["linear"], ["zoom"], MARKS_GONE[0], 0.8, MARKS_GONE[1], 0],
    },
  },
  // Only where the farm leaves room for them; overlapping names are left out by MapLibre
  {
    id: "turbine-labels",
    type: "symbol",
    source: "turbines",
    filter: ["==", ["get", "showLabel"], true],
    layout: {
      "text-font": LABEL_FONT,
      "text-field": ["get", "label"],
      "text-size": 12,
      "text-anchor": "left",
      "text-offset": [0.7, 0],
    },
    paint: { "text-halo-width": 1.2, "text-opacity": ["*", SEEN, COMING] },
  },
  // Coming in, a point swells a little past its size before settling
  {
    id: "points",
    type: "circle",
    source: "points",
    paint: {
      "circle-radius": ["*", 3.5, ["interpolate", ["linear"], COMING, 0, 0, 0.6, 1.35, 1, 1]],
      "circle-opacity": ["interpolate", ["linear"], COMING, 0, 0, 0.3, 1],
      "circle-stroke-opacity": ["interpolate", ["linear"], COMING, 0, 0, 0.3, 1],
      "circle-stroke-color": "#0e4d2c",
      "circle-stroke-width": 1,
    },
  },
  {
    id: "point-marks",
    type: "symbol",
    source: "points",
    layout: {
      visibility: "none",
      "icon-image": "point-mark",
      "icon-size": turbineSize(1.15),
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
    },
    paint: { "icon-opacity": COMING },
  },
  {
    id: "cross",
    type: "symbol",
    source: "cross",
    layout: { "icon-image": "cross-mark", "icon-allow-overlap": true, "icon-ignore-placement": true },
  },
  {
    id: "point-labels",
    type: "symbol",
    source: "points",
    filter: ["has", "label"],
    layout: {
      "text-font": LABEL_FONT,
      "text-field": ["get", "label"],
      "text-size": 12,
      "text-anchor": "left",
      "text-offset": [0.9, 0],
      "text-optional": true,
    },
    paint: { "text-halo-width": 1.4, "text-opacity": ["interpolate", ["linear"], COMING, 0.4, 0, 1, 1] },
  },
  {
    id: "marker",
    type: "circle",
    source: "marker",
    paint: { "circle-radius": 6, "circle-stroke-color": "#fff", "circle-stroke-width": 2 },
  },
];

/** The whole style of a map, made in one go: the base map with its relief, the project's layers, the
    place names in the language and the colours of the theme. */
export function mapStyle(base: StyleSpecification, basemap: Basemap, lang: string, look: MapBase): StyleSpecification {
  const style = withRelief(base, basemap);
  const layers = [...style.layers, ...structuredClone(LAYERS)];
  const byId = new Map(layers.map((layer) => [layer.id, layer as { layout?: object; paint?: object }]));
  for (const [id, text] of placeNames(layers, lang))
    byId.get(id)!.layout = { ...byId.get(id)!.layout, "text-field": text };
  for (const [id, property, value] of themePaint(layers, look))
    byId.get(id)!.paint = { ...byId.get(id)!.paint, [property]: value };
  return { ...style, "font-faces": LABEL_FACES, sources: { ...style.sources, ...sources() }, layers };
}

/** Fits the grid of the farm domain to the zoom: every line once a cell spans 7 pixels, every
    fifth line 2.3 zoom levels before, every tenth 3.3 before; the numbers from 34 pixels. */
export function fitGrid(m: MapLibreMap, grid: FeatureCollection, size: number) {
  const first = grid.features.find((f) => f.geometry.type === "LineString");
  const latitude = first ? (first.geometry as { coordinates: [number, number][] }).coordinates[0][1] : 0;
  const metresPerPixel0 = 156543.03392 * Math.cos((latitude * Math.PI) / 180);
  const zoomFor = (pixels: number) => Math.log2((pixels * metresPerPixel0) / size);
  const all = zoomFor(7);
  const opacity = (rank0: number, rank1: number, rank2: number): ExpressionSpecification => [
    "match",
    ["get", "rank"],
    0,
    rank0,
    1,
    rank1,
    rank2,
  ];
  m.setPaintProperty("cell-line", "line-opacity", [
    "interpolate",
    ["linear"],
    ["zoom"],
    all - 3.6,
    opacity(0, 0, 0),
    all - 3.3,
    opacity(0.32, 0, 0),
    all - 2.6,
    opacity(0.32, 0, 0),
    all - 2.3,
    opacity(0.32, 0.24, 0),
    all - 0.3,
    opacity(0.34, 0.26, 0),
    all,
    opacity(0.36, 0.28, 0.18),
  ]);
  m.setLayerZoomRange("cell-count", Math.max(0, zoomFor(34)), 24);
}

/** Lights up the cells of a farm, or one cell (a mixed cell stays red). */
export const litCells = (
  farm: string | null | undefined,
  cell: { i: number; j: number } | null | undefined,
): ExpressionSpecification => [
  "all",
  kind("cell"),
  ["!", MIXED],
  cell
    ? ["all", ["==", ["get", "i"], cell.i], ["==", ["get", "j"], cell.j]]
    : ["in", `, ${farm ?? "\u0000"},`, ["concat", ", ", ["get", "farms"], ","]],
];
