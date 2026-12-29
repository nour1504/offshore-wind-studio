/**
 * The colours of the maps: the base map in the theme of the application or in colours, and the marks
 * of the project over it. Scientific raster fields are never filtered or recoloured.
 */
import type { ExpressionSpecification, LayerSpecification } from "@maplibre/maplibre-gl-style-spec";

import { isDark } from "../../theme";

export type MapBase = "auto" | "real";
const BASE_KEY = "ows.map.base";

export function savedBase(): MapBase {
  try {
    const value = window.localStorage.getItem(BASE_KEY);
    if (value === "real") return value;
  } catch {
    // Storage blocked: the theme decides
  }
  return "auto";
}
export function saveBase(base: MapBase): void {
  try {
    window.localStorage.setItem(BASE_KEY, base);
  } catch {
    /* not remembered */
  }
}

// Land from green lowlands to brown mountains and white peaks. Nothing below sea level: the
// elevation model cannot tell the sea from land below it (Dutch polders), which keep the base
// map's own colours, and the sea stays neutral until the base map's water is drawn.
export const LAND_COLORS: ExpressionSpecification = [
  "interpolate",
  ["linear"],
  ["elevation"],
  -0.5,
  "rgba(143,191,115,0)",
  0,
  "#8fbf73",
  150,
  "#b2cf84",
  500,
  "#ddd395",
  1000,
  "#cfa979",
  2000,
  "#a8825f",
  3500,
  "#f4f4f4",
];
// Sea floor: the deeper, the darker the blue over the water; shallow seas stay as they are
export const DEPTH_COLORS: ExpressionSpecification = [
  "interpolate",
  ["linear"],
  ["elevation"],
  -6000,
  "rgba(8,42,92,0.62)",
  -2000,
  "rgba(16,60,118,0.48)",
  -500,
  "rgba(28,82,146,0.34)",
  -100,
  "rgba(40,100,165,0.18)",
  -30,
  "rgba(40,100,165,0)",
  0,
  "rgba(40,100,165,0)",
];
const WATER_COLOR = "#a6cbe6";
// --ows-danger of the light theme: the map keeps its light colours in both themes
const MIXED_CELL = "#c6382e";
// A cell mixing turbine types is refused (core/case/checks.py): red, whatever the theme
export const MIXED: ExpressionSpecification = ["==", ["get", "mixed"], true];
// Only green and greys: outer domain dark green, nests lighter, then greys
export const DOMAIN_COLORS = ["#0e4d2c", "#1f7f48", "#3aad66", "#495057", "#868e96"];
export const DOMAIN_COLOR: ExpressionSpecification = [
  "match",
  ["get", "number"],
  1,
  DOMAIN_COLORS[0],
  2,
  DOMAIN_COLORS[1],
  3,
  DOMAIN_COLORS[2],
  4,
  DOMAIN_COLORS[3],
  DOMAIN_COLORS[4],
];

function readTokens(natural: boolean) {
  const tokens = getComputedStyle(document.documentElement);
  const read = (name: string) => tokens.getPropertyValue(`--ows-map-${name}`).trim() || "#888888";
  const mark = (name: string) => read(natural ? `natural-${name}` : name);
  return {
    water: read("water"),
    land: read("land"),
    line: read("line"),
    text: read("text"),
    halo: read("halo"),
    accent: mark("accent"),
    mark: mark("mark"),
    ink: mark("ink"),
    relief: [0, 1, 2, 3].map((k) => read(`relief-${k}`)),
    deep: read("deep"),
    shelf: read("shelf"),
    shade: read("shade"),
    ripple: read("ripple"),
    quiet: read("quiet"),
    domain: tokens.getPropertyValue("--ows-map-domain").trim(),
  };
}
const known = new Map<string, ReturnType<typeof readTokens>>();
/** The colours of the maps in the theme shown (styles.css, --ows-map-*), read once per theme (a
    zoom asks for them at every image); on the coloured base map the marks keep dark greens, read
    on land and sea alike. */
export function mapTokens(natural = false) {
  const key = `${isDark()} ${natural}`;
  let tokens = known.get(key);
  if (!tokens) known.set(key, (tokens = readTokens(natural)));
  return tokens;
}

/** A colour (or another paint property) of a layer. */
type Paint = [layer: string, property: string, value: unknown];

/** What the theme (or the coloured base map) paints in these layers. */
export function themePaint(layers: LayerSpecification[], base: MapBase): Paint[] {
  // In colours: a map as on paper, green land and blue sea, whatever the theme
  const real = base === "real";
  const theme = mapTokens(real);
  const water = real ? WATER_COLOR : theme.water;
  const land = real ? "#e4eed6" : theme.land;
  const text = real ? "#33402f" : theme.text;
  const halo = real ? "#ffffff" : theme.halo;
  const { accent } = theme;
  // Domains: a colour each, dark greens then greys, read on the sea and on the land alike; on the
  // dark map, all in its mark (--ows-map-domain) with their names in the text colour
  const single = real ? "" : theme.domain;
  const domain = single || DOMAIN_COLOR;
  // What follows the hand and its figures: in the text colour on the dark map, where the mark of
  // the domains is too dark to read; in the colour of the domains elsewhere
  const hand = !real && isDark() ? text : DOMAIN_COLORS[0];
  const taken = single || DOMAIN_COLORS[1];
  const mixed = (colour: string) => ["case", MIXED, MIXED_CELL, colour];

  const geography = layers.flatMap((layer): Paint[] => {
    if (layer.type === "background") return [[layer.id, "background-color", water]];
    // The project's layers have no source layer
    const source = (layer as { "source-layer"?: string })["source-layer"];
    if (!source) return [];
    const wet = /water/.test(source);
    if (layer.type === "fill") return [[layer.id, "fill-color", wet ? water : land]];
    if (layer.type === "line") return [[layer.id, "line-color", real ? (wet ? "#7fb1d8" : "#c7bfa8") : theme.line]];
    if (layer.type === "symbol")
      return [
        [layer.id, "text-color", text],
        [layer.id, "text-halo-color", halo],
      ];
    return [];
  });
  const marks: Paint[] = [
    [
      "relief-land",
      "color-relief-color",
      real
        ? LAND_COLORS
        : [
            "interpolate",
            ["linear"],
            ["elevation"],
            -0.5,
            "rgba(0,0,0,0)",
            0,
            theme.relief[0],
            500,
            theme.relief[1],
            2000,
            theme.relief[2],
            3500,
            theme.relief[3],
          ],
    ],
    ["relief-land", "color-relief-opacity", real ? 0.9 : 0.5],
    [
      "relief-depth",
      "color-relief-color",
      real
        ? DEPTH_COLORS
        : ["interpolate", ["linear"], ["elevation"], -6000, theme.deep, -500, theme.shelf, 0, "rgba(0,0,0,0)"],
    ],
    // In colours: the shading of the relief stands out
    ["relief-shade", "hillshade-shadow-color", real ? "#1d2b22" : theme.shade],
    ["relief-shade", "hillshade-exaggeration", real ? 0.6 : 0.3],
    ["domain-fill", "fill-color", domain],
    ["domain-line", "line-color", domain],
    ["domain-casing", "line-color", halo],
    ["domain-label", "text-color", single ? text : domain],
    ["domain-label", "text-halo-color", halo],
    // The handle that moves the shape is full, those that resize it are rings
    ["hand-band", "fill-color", taken],
    ["hand-line", "line-color", hand],
    ["hand-handle", "circle-stroke-color", taken],
    ["hand-handle", "circle-color", ["case", ["get", "move"], taken, halo]],
    ["hand-label", "text-color", ["case", ["get", "bad"], MIXED_CELL, hand]],
    ["hand-label", "text-halo-color", halo],
    // The grid of the farm domain in the accent of the theme, a cell mixing turbine types in red
    ["cell-line", "line-color", accent],
    ["cell-fill", "fill-color", mixed(accent)],
    ["cell-edge", "line-color", mixed(accent)],
    ["cell-count", "text-color", theme.ink],
    // What is being selected (cells lit, lasso, polygons): filled with the mark, outlined in the accent
    ["cell-lit", "fill-color", theme.mark],
    ["lasso-fill", "fill-color", theme.mark],
    ["lasso-line", "line-color", accent],
    ["polygon-fill", "fill-color", theme.mark],
    ["polygon-line", "line-color", accent],
    ["measure-line", "line-color", accent],
    ["measure-point", "circle-stroke-color", accent],
    ["measure-point", "circle-color", halo],
    ["marker", "circle-color", accent],
    ["points", "circle-color", accent],
    ["turbine-dots", "circle-color", theme.quiet],
    ["selected", "circle-color", theme.mark],
    ["turbine-wave", "circle-color", theme.ripple],
    ...["turbine-labels", "point-labels"].flatMap((id): Paint[] => [
      [id, "text-color", text],
      [id, "text-halo-color", halo],
    ]),
  ];
  const there = new Set(layers.map((layer) => layer.id));
  return [...geography, ...marks.filter(([id]) => there.has(id))];
}
