/**
 * The base map: OpenFreeMap "Positron" and a relief, loaded by the window from their public servers.
 * The application keeps a copy of what was loaded (api/routes_map.py), used when the network is not
 * there; without a copy, a plain background.
 */
import type { LayerSpecification, StyleSpecification } from "@maplibre/maplibre-gl-style-spec";

import { DEPTH_COLORS, LAND_COLORS } from "./look";

/** Where the base map comes from: its servers, the copy kept on disk, or none. */
export type Basemap = "online" | "kept" | "none";

const UPSTREAM = "https://tiles.openfreemap.org/";
// The Terrarium elevation tiles (AWS open data)
const ELEVATION_TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const ELEVATION_SERVER = ELEVATION_TILES.split("{z}")[0];
const KEPT = `${window.location.origin}/api/map`;
const PLAIN: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: "background", type: "background", paint: { "background-color": "#dfe9ef" } }],
};

/** Sends to the application, a few at a time, the base map addresses the window loads, so that
    it keeps a copy of them in the background. Never in the way: a failure only goes unkept. */
const toKeep = new Set<string>();
const keptAlready = new Set<string>();
let keepTimer = 0;
export function keepCopy(url: string) {
  if (keptAlready.has(url) || !(url.startsWith(UPSTREAM) || url.startsWith(ELEVATION_SERVER))) return;
  keptAlready.add(url);
  toKeep.add(url);
  if (!keepTimer) keepTimer = window.setTimeout(sendToKeep, 1500);
}
function sendToKeep() {
  window.clearTimeout(keepTimer);
  keepTimer = 0;
  const urls = [...toKeep].slice(0, 1000);
  if (!urls.length) return;
  urls.forEach((u) => toKeep.delete(u));
  const body = new Blob([JSON.stringify({ urls })], { type: "application/json" });
  // A beacon still leaves when the window closes
  if (!navigator.sendBeacon?.("/api/map/keep", body))
    void fetch("/api/map/keep", { method: "POST", body }).catch(() => undefined);
  if (toKeep.size) keepTimer = window.setTimeout(sendToKeep, 1500);
}
window.addEventListener("pagehide", sendToKeep);

/** Writes a problem of the base map in the application's log (once per cause, whatever the tile). */
const reported = new Set<string>();
export function reportProblem(message: string) {
  const cause = message.replace(/https?:\/\/\S+/g, "").replace(/\d+/g, "#");
  if (reported.has(cause) || reported.size > 50) return;
  reported.add(cause);
  void fetch("/api/map/problem", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: message.slice(0, 2000) }),
  }).catch(() => undefined);
}

async function read(url: string): Promise<StyleSpecification> {
  const answer = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
  return (await answer.json()) as StyleSpecification;
}

// The online style, read once for every map of the window
let online: Promise<StyleSpecification> | null = null;
/** The style of the base map, as its server gives it. */
export function readStyle(basemap: Basemap): Promise<StyleSpecification> {
  if (basemap === "none") return Promise.resolve(PLAIN);
  if (basemap === "kept") return read(`${KEPT}/style.json`);
  if (!online) {
    const address = `${UPSTREAM}styles/positron`;
    keepCopy(address);
    online = read(address);
    online.catch(() => {
      online = null;
    });
  }
  return online;
}

const sourceLayer = (layer: LayerSpecification) => (layer as { "source-layer"?: string })["source-layer"];

/** The base map calmed down (fainter roads, no shops nor road shields), with the relief of the
    elevation tiles instead of the style's own shaded picture. */
export function withRelief(style: StyleSpecification, basemap: Basemap): StyleSpecification {
  if (basemap === "none") return style;
  const hidden = (layer: LayerSpecification) =>
    layer.type === "raster" ||
    layer.id === "building-3d" ||
    sourceLayer(layer) === "poi" ||
    /^(highway-shield|road_shield|road_one_way)/.test(layer.id);
  const layers = style.layers.map((layer) => {
    const own = structuredClone(layer);
    if (hidden(own)) own.layout = { ...own.layout, visibility: "none" } as never;
    else if (own.type === "line" && sourceLayer(own) === "transportation")
      own.paint = { ...own.paint, "line-opacity": 0.5 };
    else if (own.id === "building" && own.type === "fill") own.paint = { ...own.paint, "fill-opacity": 0.45 };
    return own;
  });
  /** Under the first layer that matches, or on top */
  const insert = (added: LayerSpecification, under: (layer: LayerSpecification, at: number) => boolean) => {
    const at = layers.findIndex(under);
    layers.splice(at < 0 ? layers.length : at, 0, added);
  };
  const water = layers.findIndex((layer) => layer.id === "water");
  const river = layers.some((layer) => layer.id.startsWith("waterway"));
  insert(
    { id: "relief-depth", type: "color-relief", source: "depth", paint: { "color-relief-color": DEPTH_COLORS } },
    (_, at) => water >= 0 && at === water + 1,
  );
  insert(
    {
      id: "relief-land",
      type: "color-relief",
      source: "elevation",
      paint: { "color-relief-color": LAND_COLORS, "color-relief-opacity": 0.5 },
    },
    (layer) => (river ? layer.id.startsWith("waterway") : layer.id === "water"),
  );
  insert(
    {
      id: "relief-shade",
      type: "hillshade",
      source: "elevation",
      paint: {
        "hillshade-exaggeration": 0.3,
        "hillshade-shadow-color": "#1d2b22",
        "hillshade-highlight-color": "#ffffff",
      },
    },
    (layer) => sourceLayer(layer) === "transportation",
  );
  const elevation = {
    type: "raster-dem" as const,
    tiles: [basemap === "kept" ? `${KEPT}/elevation/{z}/{x}/{y}.png` : ELEVATION_TILES],
    tileSize: 256,
    maxzoom: 15,
    encoding: "terrarium" as const,
    attribution: "Relief: Mapzen Terrain Tiles (AWS Open Data)",
  };
  // Closer than this, some of its tiles have the land only: a sea of no depth, with a straight edge
  return { ...style, sources: { ...style.sources, elevation, depth: { ...elevation, maxzoom: 10 } }, layers };
}

/** The place names of the base map in the language of the interface, else the local name: the
    text of each layer that writes one. */
export function placeNames(layers: LayerSpecification[], lang: string): [layer: string, text: unknown][] {
  return layers.flatMap((layer) => {
    if (layer.type !== "symbol" || !sourceLayer(layer)) return [];
    const field = layer.layout?.["text-field"];
    return field !== undefined && JSON.stringify(field).includes("name")
      ? [[layer.id, ["coalesce", ["get", `name:${lang}`], ["get", "name:latin"], ["get", "name"]]] as [string, unknown]]
      : [];
  });
}
