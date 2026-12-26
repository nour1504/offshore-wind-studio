/** What a page asks of the map it shows. */
import type { FarmSymbol, FeatureCollection, GeoFeature } from "../../api/types";

/** A place, as longitude then latitude */
export type Place = [number, number];

export interface MapPoint { lat: number; lon: number; label?: string }

export interface MapOverlay { url: string; coordinates: Place[]; opacity: number }

/** The marks of a shape chosen on the map, at [lon, lat]: light bands (polygons with their hole),
    handles (the one that moves the shape drawn full), figures, and the outlines drawn while it
    follows the pointer. */
export interface HandView {
  outlines: Place[][];
  bands: Place[][][];
  handles: { id: string; at: Place; move?: boolean }[];
  labels: { at: Place; text: string; bad?: boolean; above?: boolean }[];
}
/** Shapes of the page chosen by a click and taken by hand on the map (the domains). */
export interface MapHand {
  /** The shape a click chooses at a point: the one whose outline is within reach (metres), else
      the innermost there, or null */
  pick(at: Place, reach?: number): string | null;
  /** The domain (its number) a shape is, lit under the pointer before a click chooses it */
  domainOf?(shape: string): number | null;
  /** The marks of the chosen shape, or null when it is gone */
  marks(shape: string): HandView | null;
  /** A press on a handle of the chosen shape: what follows the pointer until the release, which
      tells whether the page has changed */
  take(shape: string, handle: string, at: Place): { move(at: Place): HandView | null; release(): boolean } | null;
}

/** Where places are on the screen, for what the page draws over its map */
export interface MapView {
  /** Where these places are on the screen; null while the map is being made or when they are not
      all in view */
  points(places: Place[]): { x: number; y: number }[] | null;
  /** Runs once the map is made (at once if it is) */
  whenReady(run: () => void): void;
  /** Runs once the map stops moving (at once if it is still) */
  whenStill(run: () => void): void;
}

export interface MapContent {
  geometry: FeatureCollection | undefined;
  /** Farm ids in display order, for automatic colours and symbols. Explicit appearance wins. */
  farmOrder?: string[];
  /** How the turbines are drawn (from afar, every map shows one dot per farm): with the symbol and
      colour of their farm and its name ("marks"), smaller and without names over a result field
      ("small"), or as grey points ("points") under those being added */
  farms?: "marks" | "small" | "points";
  overlay?: MapOverlay | null;
  marker?: MapPoint | null;
  /** Selected turbines (farm id and number in the farm, from 1): ringed, the others dimmed */
  selected?: { farm: string; number: number; lat: number; lon: number }[];
  /** Extra points drawn on top (turbines about to be added, measurement points...) */
  points?: MapPoint[];
  /** The symbol and colour of the extra points: those of the farm they go to (a circle without it) */
  pointMark?: { symbol: FarmSymbol; color: string };
  /** The farm framed with the extra points whenever they change, until another framing is chosen */
  fitPoints?: { id: string; name: string } | null;
  /** The centre of the layout being prepared: a cross */
  cross?: { lat: number; lon: number } | null;
  /** Extra polygons (placement zone, imported layers) */
  polygons?: FeatureCollection;
  /** Grid of the farm domain: its lines (kind "line", rank 0/1/2) and the cells holding turbines
      (kind "cell", with "count" and "turbines") */
  cells?: FeatureCollection;
  /** Size of a grid cell (m): the map thins the grid out and writes the numbers by it */
  cellSize?: number;
  /** The farm whose cells light up (a farm just chosen), or one cell */
  litFarm?: string | null;
  litCell?: { i: number; j: number } | null;
  hand?: MapHand | null;
  /** What the map frames when it opens: the outer domain (default) or the turbines */
  fit?: "domains" | "turbines";
  /** What to frame: "all" turbines, "farm:<id>", "domain" (the outer domain), "domain:<n>" or
      "point:<lat>,<lon>". A new key frames again, even the same target (the map may have been
      moved since). */
  frame?: { target: string; key: number };
}

export interface MapActions {
  /** Clicking places a point (domain centre, new turbine, mast...) instead of selecting */
  picking?: boolean;
  onPick?: (lat: number, lon: number) => void;
  onMapClick?: (lat: number, lon: number) => void;
  onFarmClick?: (id: string) => void;
  /** A click on a turbine; `adding` when Ctrl or Shift was held (add to the selection) */
  onTurbineClick?: (properties: GeoFeature["properties"], adding: boolean) => void;
  onCellClick?: (properties: Record<string, unknown>) => void;
}
