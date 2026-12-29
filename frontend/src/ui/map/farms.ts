/** Display-only farm markers. This module never changes the input geometry or turbine count. */
import type { Farm, FarmSymbol, FeatureCollection, GeoFeature } from "../../api/types";
import { placeOf } from "./geometry";
import type { Place } from "./page";

export const FARM_COLORS = ["#21845a", "#438ac1", "#b68b36", "#9870bb", "#d47751", "#55a6a4", "#8a9c49", "#bb6e96"];
export const FARM_SYMBOLS: FarmSymbol[] = ["cross", "circle", "diamond", "triangle", "square", "plus"];
export const SYMBOL_PATHS: Record<FarmSymbol, string> = {
  circle: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18Z",
  cross: "m5 2 7 7 7-7 3 3-7 7 7 7-3 3-7-7-7 7-3-3 7-7-7-7Z",
  plus: "M9 2h6v7h7v6h-7v7H9v-7H2V9h7Z",
  square: "M3 3h18v18H3Z",
  diamond: "M12 1 23 12 12 23 1 12Z",
  triangle: "M12 2 23 22H1Z",
};

export function farmAppearance(farm: Pick<Farm, "appearance">, index: number) {
  return {
    color: farm.appearance?.color ?? FARM_COLORS[index % FARM_COLORS.length],
    symbol:
      !farm.appearance?.symbol || farm.appearance.symbol === "auto"
        ? FARM_SYMBOLS[index % FARM_SYMBOLS.length]
        : farm.appearance.symbol,
  };
}

type Point = { x: number; y: number };
/** Two whole numbers as one, for the cells of `crowded` */
const cellKey = (x: number, y: number) => x * 67108864 + y;

/** Screen-space collisions, in linear time for a regular farm: true when more than an eighth of
    the points have a neighbour closer than `gap` pixels. Two neighbouring farms remain separate. */
function crowded(points: Point[], gap: number): boolean {
  if (points.length < 3) return false;
  const cells = new Map<number, number[]>();
  const touching = new Set<number>();
  for (const [index, point] of points.entries()) {
    const x = Math.floor(point.x / gap),
      y = Math.floor(point.y / gap);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        for (const other of cells.get(cellKey(x + dx, y + dy)) ?? []) {
          if (Math.hypot(point.x - points[other].x, point.y - points[other].y) < gap) {
            touching.add(index);
            touching.add(other);
          }
        }
      }
    const cell = cells.get(cellKey(x, y));
    if (cell) cell.push(index);
    else cells.set(cellKey(x, y), [index]);
    if (touching.size > points.length * 0.12) return true;
  }
  return false;
}

/** The farms of a geometry, in the order of the page, with their mark. */
export function farmsShown(data: FeatureCollection, order: string[]) {
  const farms = new Map<string, GeoFeature[]>();
  for (const feature of data.features) {
    if (feature.properties.kind !== "turbine" || !feature.properties.farm) continue;
    const id = feature.properties.farm;
    const list = farms.get(id) ?? [];
    list.push(feature);
    farms.set(id, list);
  }
  const rank = (id: string) => (order.indexOf(id) < 0 ? order.length : order.indexOf(id));
  return [...farms]
    .map(([id, features], at) => {
      const { farm_name, farm_color, farm_symbol, enabled } = features[0].properties;
      const look = farmAppearance(
        { appearance: { color: farm_color ?? null, symbol: farm_symbol ?? "auto" } },
        order.indexOf(id) >= 0 ? order.indexOf(id) : at,
      );
      return { id, name: String(farm_name ?? id), features, enabled: enabled !== false, ...look };
    })
    .sort((a, b) => rank(a.id) - rank(b.id));
}

/** The dot or the name of a farm on the map */
export interface FarmTag {
  id: string;
  name: string;
  count: number;
  color: string;
  symbol: FarmSymbol;
  top: Place;
  center: Place;
  enabled: boolean;
}
/** A farm ready for the map: what does not depend on the zoom */
interface PlannedFarm {
  tag: FarmTag;
  features: GeoFeature[];
  places: Place[];
  north: Place;
  gap: number;
}
/** Turbines about to be added to a farm, on the map without being part of the geometry yet */
interface AddedTurbines {
  points: Place[];
  color: string;
  name: string;
}
export const ADDED = "+added";

/** The turbines of a farm are drawn once it spans this many pixels, or once they stand apart enough. */
const TURBINE_EXTENT = 80;
const TURBINE_GAP = 6;
/** A farm is named once it spans this many pixels on screen, or once a kilometre spans that many. */
const NAME_EXTENT = 60;
const NAME_SCALE = 8;
const KM_DEG = 1 / 111.2;

const extentOf = (values: number[]): [number, number] =>
  values.reduce(([low, high], v) => [Math.min(low, v), Math.max(high, v)], [Infinity, -Infinity]);
const spanOf = (points: Point[]) => {
  const [west, east] = extentOf(points.map((p) => p.x)),
    [top, bottom] = extentOf(points.map((p) => p.y));
  return Math.max(east - west, bottom - top);
};
const northOf = ([lon, lat]: Place): Place => [lon, lat + KM_DEG];

/** Makes the farms of a geometry ready for the map. */
export function planFarms(data: FeatureCollection, order: string[]): PlannedFarm[] {
  return farmsShown(data, order).map(({ id, name, features, enabled, color, symbol }) => {
    const places = features.map(placeOf);
    // Longitudes unwrapped around the first turbine, so that a farm across the date line stays local
    const origin = places[0][0];
    const [west, east] = extentOf(places.map(([lon]) => origin + (((((lon - origin) % 360) + 540) % 360) - 180)));
    const [south, north] = extentOf(places.map(([, lat]) => lat));
    const middle = (west + east) / 2;
    // Names need room: about the width of the longest one, between neighbouring turbines
    const longest = Math.max(...features.map((feature) => String(feature.properties.label ?? "").length));
    return {
      features,
      places,
      north: northOf(places[0]),
      gap: Math.min(140, Math.max(36, longest * 6 + 14)),
      tag: {
        id,
        name,
        count: features.length,
        color,
        symbol,
        center: [middle, (south + north) / 2],
        top: [middle, north],
        enabled,
      },
    };
  });
}

/** What every map shows of the farms at its zoom. Seen from afar (`far`), a farm is one dot at its
    middle. Closer, every turbine with the mark of its farm (its own name once there is room for it:
    the farms `named`) and the farms large enough on screen to carry theirs. All the farms alike, as
    soon as one of them can be read, so that none is left as a dot beside another drawn in full. */
export function farmDisplay(
  farms: PlannedFarm[],
  project: (place: Place) => Point,
  added: AddedTurbines | null = null,
) {
  const named: string[] = [],
    tags: FarmTag[] = [],
    dots: FarmTag[] = [];
  // Farms of one or two turbines never pile up: they follow the others, else the scale of the map
  const drawn: Point[][] = [];
  let scale = 0;
  /** The pixels of a kilometre around a place */
  const kilometre = (at: Point, north: Place) => {
    const above = project(north),
      km = Math.hypot(above.x - at.x, above.y - at.y);
    scale = Math.max(scale, km);
    return km;
  };
  for (const { tag, places, north, gap } of farms) {
    const points = places.map(project);
    const km = kilometre(points[0], north);
    drawn.push(points);
    if (!crowded(points, gap)) named.push(tag.id);
    dots.push(tag);
    if (spanOf(points) >= NAME_EXTENT || km >= NAME_SCALE) tags.push(tag);
  }
  if (added?.points.length) {
    const points = added.points.map(project);
    const [west, east] = extentOf(added.points.map(([lon]) => lon)),
      [south, north] = extentOf(added.points.map(([, lat]) => lat));
    const center: Place = [(west + east) / 2, (south + north) / 2];
    drawn.push(points);
    kilometre(points[0], northOf(added.points[0]));
    dots.push({
      id: ADDED,
      name: added.name,
      count: points.length,
      color: added.color,
      symbol: "circle",
      center,
      top: center,
      enabled: true,
    });
  }
  const large = drawn.filter((points) => points.length > 2);
  const near = large.length
    ? large.some((points) => spanOf(points) >= TURBINE_EXTENT || !crowded(points, TURBINE_GAP))
    : scale >= NAME_SCALE;
  return { named, tags: near ? tags : dots, far: !near };
}

/** Code-native symbol atlas; no remote font or bitmap asset needed. */
export function markerImage(symbol: FarmSymbol, color: string, halo: string): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(8, 8);
  ctx.scale(2, 2);
  const path = new Path2D(SYMBOL_PATHS[symbol]);
  ctx.lineJoin = "round";
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = halo;
  ctx.stroke(path);
  ctx.fillStyle = color;
  ctx.fill(path);
  return ctx.getImageData(0, 0, 64, 64);
}

/** A cross in a ring: the centre of a layout being prepared. */
export function crossImage(color: string, halo: string): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 48;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(24, 24);
  ctx.scale(2, 2);
  ctx.lineCap = "round";
  const path = new Path2D("M-9 0H9M0-9V9M-5 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0");
  ctx.lineWidth = 3.6;
  ctx.strokeStyle = halo;
  ctx.stroke(path);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = color;
  ctx.stroke(path);
  return ctx.getImageData(0, 0, 48, 48);
}
