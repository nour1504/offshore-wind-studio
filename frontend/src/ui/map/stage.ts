/**
 * The maps, kept from page to page: making one (its context, its style, its programs) takes long. A
 * page takes a map made before and gives it back when it closes. Two are kept at most: a window can
 * show one over the page's.
 */
import {
  type GeoJSONSource,
  Map as MapLibreMap,
  type MapEventType,
  NavigationControl,
  ScaleControl,
  setWorkerUrl,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

import type { FeatureCollection } from "../../api/types";
import { prefersReducedMotion, stillFor, whenIdle, whenResting } from "../../motion";
import { isDark, onScheme } from "../../theme";
import { type Basemap, keepCopy, placeNames, readStyle, reportProblem } from "./basemap";
import { MapCamera, MAX_PITCH } from "./camera";
import { mapStyle, OVER_STANDING, type ProjectSource, SOURCES } from "./layers";
import { type MapBase, savedBase, themePaint } from "./look";
import { programsAhead } from "./programs";
import { standingTurbines } from "./standing";

// MapLibre 6 loads its worker from a separate module that the bundler has to emit
setWorkerUrl(workerUrl);

const KEPT_AT_MOST = 2;
/** The style of the maps is made here: MapLibre does not check it again */
const AS_IS = { validate: false };

type Corner = "top-left" | "top-right" | "bottom-left";

/** What MapLibre makes itself, named in the language of the page */
const MADE: [string, { en: string; fr: string }][] = [
  [".maplibregl-canvas", { en: "Map", fr: "Carte" }],
  [".maplibregl-ctrl-zoom-in", { en: "Zoom in", fr: "Zoomer" }],
  [".maplibregl-ctrl-zoom-out", { en: "Zoom out", fr: "Dézoomer" }],
  [".maplibregl-ctrl-attrib-button", { en: "Map credits", fr: "Crédits de la carte" }],
];

/** For a map out of sight, ms: the time left to the page between two images, and what the page gives
    at a time to its layers */
const PACE = 40,
  SLICE = 6;

/** A map that leaves the page its time while it is not on one (made ready in advance, or given back
    with tiles still coming in): it is then drawn only while the page rests. */
class PatientMap extends MapLibreMap {
  private waiting = false;
  /** While its layers come in: nothing to draw yet */
  laying = false;
  get shown() {
    return Boolean(this.getContainer().closest(".ows-map"));
  }
  override triggerRepaint() {
    if (this.shown) {
      // A fold opens or closes, a page comes, the page scrolls: it shows the image it has, meanwhile
      const still = this.isMoving() ? 0 : stillFor();
      if (!still) return super.triggerRepaint();
      if (this.waiting) return;
      this.waiting = true;
      return void window.setTimeout(() => {
        this.waiting = false;
        this.triggerRepaint();
      }, still);
    }
    if (this.waiting || this.laying) return;
    this.waiting = true;
    whenResting(
      performance.now(),
      () => {
        this.waiting = false;
        if (!this.laying) super.triggerRepaint();
      },
      PACE,
    );
  }
}

export class MapStage {
  /** What the page places in itself: the map with its controls */
  readonly root = document.createElement("div");
  readonly map: PatientMap;
  readonly camera: MapCamera;
  /** The turbines in 3D; their blades turn while `turning` */
  readonly standing = standingTurbines("turbines-3d", () => this.turning && !prefersReducedMotion());
  turning = false;
  /** Boxes filled by the page: its tools, its choices, its legend, what is done there, and the note on the base map */
  readonly tools: HTMLDivElement;
  readonly lead: HTMLDivElement;
  readonly key: HTMLDivElement;
  readonly foot: HTMLDivElement;
  readonly note: HTMLDivElement;
  basemap: Basemap = "online";
  /** True once the style is in: the sources and layers of the project can be filled */
  ready = false;
  /** Whether the map has all the programs it draws with */
  readonly whole: () => boolean;

  /** The page's: what it listens to, what stops when it gives the map back */
  private endings: (() => void)[] = [];
  private styled: (() => void) | null = null;
  private base: MapBase = savedBase();
  private lang: string;
  /** How the layers are painted and named now */
  private dressed = { theme: "", lang: "" };
  private layers: ReturnType<typeof mapStyle>["layers"] = [];
  /** The layers the map does not have yet, and what stops the wait for the next ones */
  private coming: typeof this.layers = [];
  private stopLaying = () => {};
  /** What the sources, the images and some settings hold, to leave alone what has not changed */
  private held = new Map<string, readonly unknown[]>();
  private uids = new Map<string, number>();
  private lastUid = 0;
  private size = "";
  private broken = false;
  private tiles = { loaded: 0, failed: 0 };

  constructor(lang: string) {
    this.lang = lang;
    const map = (this.map = new PatientMap({
      container: this.root,
      attributionControl: { compact: true },
      trackResize: false,
      validateStyle: false,
      // Left drag moves the map; right drag turns it and tilts it, calmly (a third of MapLibre's
      // speeds, by the movement wherever the pointer is). Close to the farms the map stands up by
      // itself, in step with the zoom; the tilt given by hand is kept on top of it
      pitchWithRotate: true,
      rotateSpeed: 0.27,
      pitchSpeed: -0.17,
      aroundCenter: false,
      maxPitch: MAX_PITCH,
      // Smooth edges for the turbines in 3D
      canvasContextAttributes: { antialias: true },
      // Only looks at the addresses (never changes them), to keep a copy of what was loaded
      transformRequest: (url) => {
        if (this.basemap === "online") keepCopy(url);
        return { url };
      },
    }));
    this.whole = programsAhead(map, () => map.shown);
    this.camera = new MapCamera(map);
    // The icon bar in the top right, the zoom under it; the page's choices in the top left
    this.tools = this.box("ows-map-tools", "top-right");
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    // A gentler wheel (half of MapLibre's steps) and touchpad
    map.scrollZoom.setWheelZoomRate(1 / 900);
    map.scrollZoom.setZoomRate(1 / 200);
    map.addControl(new ScaleControl({ unit: "metric" }), "bottom-right");
    this.key = this.box("ows-map-key", "bottom-left");
    this.foot = this.box("ows-map-foot", "bottom-left");
    this.lead = this.box("ows-map-lead", "top-left");
    this.note = this.box("ows-map-note", "top-left");
    this.name();

    new ResizeObserver(() => {
      if (!this.fit()) return;
      if (map.shown) map.redraw();
      else map.triggerRepaint();
    }).observe(this.root);
    // The credits open over the bottom of the map when the first ones arrive with the data: they
    // stay folded behind their "i"
    const fold = () => {
      if (!this.foldCredits()) return;
      map.off("styledata", fold);
      map.off("sourcedata", fold);
    };
    map.on("styledata", fold);
    map.on("sourcedata", fold);
    map.on("webglcontextlost", () => {
      this.broken = true;
      const at = idle.indexOf(this);
      if (at >= 0) idle.splice(at, 1);
    });
    // As soon as the style is in (the tiles come later)
    map.on("style.load", () => {
      this.coming = map.laying ? [...this.layers] : [];
      this.lay();
    });
    map.on("data", (event) => {
      if (
        event.dataType === "source" &&
        "tile" in event &&
        event.tile &&
        "sourceId" in event &&
        event.sourceId === "openmaptiles"
      )
        this.tiles.loaded += 1;
    });
    // If every tile of the online base map fails, the map would stay blank
    map.on("error", (event) => {
      const source = (event as { sourceId?: string }).sourceId;
      if (this.basemap !== "online" || (source !== "openmaptiles" && source !== "elevation")) return;
      const message = String(event.error?.message ?? event.error ?? "unknown error");
      reportProblem(`${source} tiles: ${message}`);
      if (source === "openmaptiles" && ++this.tiles.failed >= 4 && this.tiles.loaded === 0)
        this.fallBack(`every tile failed (${message})`);
    });
    void this.load();
  }

  /** The base map: online first; the copy kept on disk when the style cannot be had or when every
      tile fails; a plain background when there is no copy either */
  private async load() {
    const { basemap, map } = this;
    try {
      const style = mapStyle(await readStyle(basemap), basemap, this.lang, this.base);
      this.layers = style.layers;
      this.dressed = { theme: this.theme(), lang: this.lang };
      this.held.clear();
      this.stopLaying();
      map.laying = !map.shown;
      this.coming = [];
      map.setStyle(map.laying ? { ...style, layers: [] } : style, { diff: false, ...AS_IS });
    } catch (cause) {
      this.fallBack(String(cause));
    }
  }
  /** The layers of the style, a few at a time while the map is out of sight; then the map is ready */
  private lay = () => {
    const { map, coming } = this,
      end = performance.now() + SLICE;
    this.stopLaying();
    while (coming.length && (map.shown || performance.now() < end))
      map.style.addLayer(coming.shift()!, undefined, AS_IS);
    if (coming.length) {
      this.stopLaying = whenResting(performance.now(), this.lay, 0);
      return;
    }
    map.laying = false;
    map.addLayer(this.standing, OVER_STANDING);
    this.ready = true;
    this.dress();
    this.styled?.();
  };
  /** The next way of showing the base map, the cause written in the application's log */
  private fallBack(cause: string) {
    if (this.basemap === "none") return;
    reportProblem(
      this.basemap === "online"
        ? `online base map not shown, the copy kept on disk is used: ${cause}`
        : `no copy of the base map, plain background: ${cause}`,
    );
    this.basemap = this.basemap === "online" ? "kept" : "none";
    this.ready = false;
    this.styled?.();
    void this.load();
  }

  private box(name: string, corner: Corner): HTMLDivElement {
    const element = document.createElement("div");
    element.className = `maplibregl-ctrl ${name}`;
    this.map.addControl({ onAdd: () => element, onRemove: () => element.remove() }, corner);
    return element;
  }
  private foldCredits(): boolean {
    const credits = this.root.querySelector(".maplibregl-ctrl-attrib");
    if (!credits?.classList.contains("maplibregl-compact")) return false;
    credits.classList.remove("maplibregl-compact-show");
    return true;
  }
  /** Takes the size of the page's box; false when it already has it */
  private fit(): boolean {
    const { clientWidth, clientHeight } = this.root,
      size = `${clientWidth} ${clientHeight}`;
    if (!clientWidth || !clientHeight || size === this.size) return false;
    this.size = size;
    this.map.resize();
    return true;
  }

  /** The page shows the map. `styled` runs when its style is in (at once if it is), and each time
      the base map gives way to another one, before (`ready` is false) and after. */
  enter(container: HTMLElement, lang: string, styled: () => void) {
    container.append(this.root);
    this.fit();
    this.camera.reset();
    this.dress(savedBase(), lang);
    this.styled = styled;
    if (this.coming.length) return this.lay();
    if (!this.ready) return;
    styled();
    // Drawn before it is seen: the image of the page before is still on it
    this.map.redraw();
  }
  /** The page gives the map back: what it had asked for stops */
  leave() {
    this.styled = null;
    this.endings
      .splice(0)
      .reverse()
      .forEach((end) => end());
    this.turning = false;
    this.map.stop();
    this.map.getCanvas().style.cursor = "";
    this.foldCredits();
    this.root.remove();
    if (this.broken || this.basemap !== "online" || idle.length >= KEPT_AT_MOST)
      whenIdle(() => {
        this.stopLaying();
        this.map.remove();
      });
    else idle.push(this);
  }
  /** Runs when the page gives the map back */
  atEnd(end: () => void) {
    this.endings.push(end);
  }
  /** Listens to the map for the time of the page */
  on<T extends keyof MapEventType>(type: T, run: (event: MapEventType[T]) => void) {
    const { unsubscribe } = this.map.on(type, run);
    this.atEnd(unsubscribe);
  }

  private theme = () => `${isDark()} ${this.base}`;
  private name() {
    for (const [made, names] of MADE) {
      const element = this.root.querySelector(made),
        name = names[this.lang === "fr" ? "fr" : "en"];
      element?.setAttribute("aria-label", name);
      if (element?.matches("button, summary")) element.setAttribute("title", name);
    }
  }
  /** Paints the map in the theme shown, or in colours, and names the places in the language */
  dress(base = this.base, lang = this.lang) {
    this.base = base;
    if (lang !== this.lang) {
      this.lang = lang;
      this.name();
    }
    if (!this.ready) return;
    const theme = this.theme();
    if (theme !== this.dressed.theme)
      for (const [layer, property, value] of themePaint(this.layers, base)) this.paint(layer, property, value);
    if (lang !== this.dressed.lang)
      for (const [layer, text] of placeNames(this.layers, lang)) this.layout(layer, "text-field", text);
    this.dressed = { theme, lang };
  }
  paint(layer: string, property: string, value: unknown) {
    this.map.setPaintProperty(layer, property as never, value as never, AS_IS);
  }
  layout(layer: string, property: string, value: unknown) {
    this.map.setLayoutProperty(layer, property as never, value as never, AS_IS);
  }
  filter(layer: string, filter: unknown) {
    this.map.setFilter(layer, filter as never, AS_IS);
  }

  /** True when `key` is not what was last given under this name */
  changed(name: string, key: readonly unknown[]): boolean {
    const before = this.held.get(name);
    if (before?.length === key.length && before.every((part, n) => part === key[n])) return false;
    this.held.set(name, key);
    return true;
  }
  /** Gives a source its data, if its `key` is not that of what it holds (by default, its content):
      MapLibre's worker cuts and draws again all it is given. True when it was given. */
  give(
    source: ProjectSource,
    data: FeatureCollection | (() => FeatureCollection),
    key: readonly unknown[] = [JSON.stringify(data)],
  ): boolean {
    if (!this.ready || !this.changed(source, key)) return false;
    void (this.map.getSource(source) as GeoJSONSource).setData(typeof data === "function" ? data() : data);
    return true;
  }
  shows = (geometry: FeatureCollection | undefined) => this.held.get("domains")?.[0] === geometry;
  /** True once the map holds what the page gave it, and nothing more of the page before */
  settled = () => this.ready && SOURCES.every((source) => this.map.isSourceLoaded(source));
  /** Draws an image of the marks, if its `key` is not that of the one there */
  image(id: string, key: string, draw: () => ImageData) {
    if (!this.changed(`image ${id}`, [key])) return;
    if (this.map.hasImage(id)) this.map.updateImage(id, draw());
    else this.map.addImage(id, draw(), { pixelRatio: 2 });
  }

  /** The number of a turbine or of a point, the same for as long as it is there (waves.ts) */
  uid(key: string): number {
    let id = this.uids.get(key);
    if (id === undefined) this.uids.set(key, (id = ++this.lastUid));
    return id;
  }
  /** Forgets the numbers of the turbines that are gone, once there are many */
  tidy(turbines: Set<string>) {
    if (this.uids.size <= 2 * turbines.size + 500) return;
    for (const key of this.uids.keys()) if (key.startsWith("t:") && !turbines.has(key)) this.uids.delete(key);
  }
}

/** The maps no page shows, the last one given back first to be taken */
const idle: MapStage[] = [];
// They follow the theme too, so that none changes colour as a page shows it
onScheme(() => idle.forEach((stage) => whenIdle(() => stage.dress())));
/** The map being made ready in advance (prepare.ts): what gives it back at once */
let preparing: (() => void) | null = null;
export function setPreparing(end: (() => void) | null) {
  preparing = end;
}

export const mapKept = () => idle.length > 0 || preparing !== null;
/** True when the map a page would take holds this geometry already */
export const mapHolds = (geometry: FeatureCollection) => idle.at(-1)?.shows(geometry) ?? false;
export function takeMap(lang: string): MapStage {
  preparing?.();
  return idle.pop() ?? new MapStage(lang);
}
