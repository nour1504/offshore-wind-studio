/** The map of a page: draws its content over the base map, follows its changes and the pointer. */
import type { FeatureCollection, GeoFeature } from "../../api/types";
import { watchVisible } from "../../motion";
import { isDark, onScheme } from "../../theme";
import { ADDED, crossImage, farmDisplay, markerImage, planFarms } from "./farms";
import { collection, domainLabels, domainsOf, outlineOf, placeOf, pointCollection, turbinesOf } from "./geometry";
import { createHand } from "./hand";
import { EMPTY, fitGrid, litCells, turbineOpacity, turbineSize } from "./layers";
import { mapTokens } from "./look";
import { createMeasure } from "./measure";
import { createOverlay } from "./overlay";
import type { MapActions, MapContent, Place } from "./page";
import { followPointer } from "./pointer";
import type { MapStage } from "./stage";
import { marksSeen, type StandingSize } from "./standing";
import { createTags } from "./tags";
import { createWaves } from "./waves";

/** What the page asks for now */
export interface ScenePage extends MapContent, MapActions {
  lang: string;
  words: { hub: string; rotor: string };
  measuring: boolean;
  /** The size in 3D of a turbine whose type has no table */
  standard: StandingSize;
  /** What the map is centred on, as its choice shows it */
  centred: string;
}

const turbineKey = (feature: GeoFeature) => {
  const [lng, lat] = placeOf(feature);
  return `t:${feature.properties.farm}:${feature.properties.number}@${lng.toFixed(5)},${lat.toFixed(5)}`;
};

export function openScene(stage: MapStage, page: () => ScenePage) {
  const { map, camera } = stage;
  const waves = createWaves(stage),
    overlay = createOverlay(stage),
    measure = createMeasure(stage);
  /** Shows a cursor, or that of the page ("") */
  const cursor = (shape: string) => {
    map.getCanvas().style.cursor = shape || (page().picking ? "crosshair" : "");
  };
  const hand = createHand(
    stage,
    () => page().hand ?? null,
    () => !page().picking && !page().measuring,
    cursor,
  );
  const showTags = createTags(stage, (farm) => {
    const { picking, hand: shapes, onFarmClick, fitPoints } = page();
    if (picking) return;
    if (shapes) hand.choose(farm.center);
    else if (onFarmClick) onFarmClick(farm.id);
    else frame(`farm:${farm.id === ADDED ? fitPoints?.id : farm.id}`, true);
  });

  // True once the page has framed what it shows: the map then stays where it is
  let framed = false;
  /** The farms of the geometry, ready for the map */
  let farms: ReturnType<typeof planFarms> = [],
    planned: readonly unknown[] = [];
  /** The turbines and the points there before: those that arrive come in by a wave */
  let known: { geometry: FeatureCollection; keys: Set<string> } | null = null;
  let listed: string[] | null = null;
  let farmsFrame = 0,
    litFrame = 0;

  /** Frames a target ("all" turbines, "farm:<id>", "domain" for the outer domain, "domain:<n>" or
      one point), close enough to see each turbine but with their surroundings; false when there
      is nothing to frame. */
  function frame(target: string, animate: boolean): boolean {
    const { geometry, fitPoints, points = [] } = page();
    if (target.startsWith("point:")) {
      const [lat, lon] = target.slice(6).split(",").map(Number);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
      camera.approach([lon, lat], animate);
      return true;
    }
    if (!geometry) return false;
    if (target.startsWith("domain")) {
      const domains = domainsOf(geometry).features,
        number = target === "domain" ? 1 : Number(target.slice(7));
      const domain = domains.find((d) => d.properties.number === number) ?? (number === 1 ? domains[0] : undefined);
      if (domain) camera.frame(outlineOf(domain), 40, animate);
      return Boolean(domain);
    }
    const farm = target.startsWith("farm:") ? target.slice(5) : null,
      all = turbinesOf(geometry).features;
    const own = farm ? all.filter((f) => f.properties.farm === farm) : [];
    // The turbines about to be added count as those of their farm
    const extra = fitPoints && (!farm || farm === fitPoints.id) ? points : [];
    const places = [
      ...(own.length || (extra.length && farm) ? own : all).map(placeOf),
      ...extra.map(({ lon, lat }): Place => [lon, lat]),
    ];
    if (places.length) camera.frame(places, 70, animate, 12);
    return places.length > 0;
  }

  const turbinesShown = () =>
    farms.flatMap(({ features }) =>
      features.map((feature) => ({
        id: stage.uid(turbineKey(feature)),
        key: turbineKey(feature),
        at: placeOf(feature),
      })),
    );
  /** Turbines of the farms that were not there before (none the first time: the map sweeps in) */
  const arrivals = (geometry: FeatureCollection): Set<string> => {
    if (known?.geometry === geometry) return new Set();
    const before = known,
      keys = new Set(turbinesOf(geometry).features.map(turbineKey));
    known = { geometry, keys };
    return new Set(before ? [...keys].filter((key) => !before.keys.has(key)) : []);
  };

  /** The farms at the zoom of the map */
  const showFarms = () => {
    const {
      geometry,
      farmOrder = [],
      farms: style = "marks",
      pointMark,
      points = [],
      fitPoints,
      selected = [],
      standard,
    } = page();
    stage.standing.show(geometry ?? null, isDark(), standard);
    // While turbines are selected, the others step back
    const chosen = selected.map((p) => `${p.farm}:${p.number}`);
    if (stage.changed("turbine opacity", chosen)) stage.paint("turbines", "icon-opacity", turbineOpacity(chosen));
    const plan = [geometry, farmOrder.join("|")];
    if (plan.some((part, n) => part !== planned[n])) farms = geometry ? planFarms(geometry, farmOrder) : [];
    planned = plan;
    const added =
      pointMark && fitPoints && points.length
        ? { points: points.map(({ lon, lat }): Place => [lon, lat]), color: pointMark.color, name: fitPoints.name }
        : null;
    const { named, tags, ...seen } = farmDisplay(farms, (place) => map.project(place), added),
      far = Boolean(geometry) && seen.far;
    if (stage.changed("farms shown", [far, style, Boolean(pointMark)])) {
      const show = (layer: string, on: boolean) => stage.layout(layer, "visibility", on ? "visible" : "none");
      show("turbines", !far && style !== "points");
      show("turbine-wave", !far && style === "marks");
      show("turbine-labels", !far && style === "marks");
      show("turbine-dots", !far && style === "points");
      show("selected", !far);
      show("point-marks", !far && Boolean(pointMark));
      stage.layout("turbines", "icon-size", turbineSize(style === "small" ? 0.72 : 1));
    }
    const fresh = geometry ? arrivals(geometry) : new Set<string>();
    if (style === "points") stage.give("turbines", () => (geometry ? turbinesOf(geometry) : EMPTY), [geometry, style]);
    else showTurbines(named, fresh);
    // Close up, names only where they are asked for: none over a result field or under turbines being added
    showTags(far || style === "marks" ? tags : [], far, style === "points", points);
  };

  /** Every turbine with the mark of its farm, and its own name in the farms `named`; those that are
      `fresh` come in by a wave from their middle, a light passing under them */
  const showTurbines = (named: string[], fresh: Set<string>) => {
    const { halo } = mapTokens(),
      seen = marksSeen(map.getZoom());
    const icon = ({ id, symbol }: (typeof farms)[number]["tag"]) => `farm-${id}-${symbol}`;
    for (const { tag } of farms)
      stage.image(icon(tag), tag.color + halo, () => markerImage(tag.symbol, tag.color, halo));
    const given = stage.give(
      "turbines",
      () =>
        collection(
          farms.flatMap(({ tag, features }) =>
            features.map((feature) => ({
              ...feature,
              properties: {
                ...feature.properties,
                color: tag.color,
                symbol: tag.symbol,
                showLabel: named.includes(tag.id),
                icon: icon(tag),
                uid: stage.uid(turbineKey(feature)),
              },
            })),
          ),
        ),
      [...planned, halo, ...named],
    );
    // Close up, the marks and their names give way to the turbines standing in 3D
    if (stage.changed("turbines seen", [seen]) || given)
      for (const { id } of turbinesShown()) map.setFeatureState({ source: "turbines", id }, { seen });
    if (!given) return;
    const turbines = turbinesShown();
    stage.tidy(new Set(turbines.map(({ key }) => key)));
    waves.comeIn(
      "turbines",
      turbines.filter(({ key }) => fresh.has(key)),
      (k) => ({ in: 1 - (1 - k) ** 3, w: Math.sin(Math.PI * k) * 0.9 }),
    );
  };

  const showGeometry = () => {
    const { geometry, lang, fit, frame: asked } = page();
    stage.give("domains", () => (geometry ? domainsOf(geometry) : EMPTY), [geometry]);
    stage.give("labels", () => (geometry ? domainLabels(geometry, lang) : EMPTY), [geometry, lang]);
    const first = asked?.target ?? (fit === "turbines" ? "all" : "domain");
    if (geometry) framed ||= frame(first, false) || frame("domain", false);
    showFarms();
  };

  /** The mark of the points about to be added, and the cross, in the colours of the theme */
  const showMarks = () => {
    const { pointMark: mark } = page(),
      { text, halo } = mapTokens();
    stage.layout("points", "visibility", mark ? "none" : "visible");
    if (mark)
      stage.image("point-mark", `${mark.symbol} ${mark.color} ${halo}`, () =>
        markerImage(mark.symbol, mark.color, halo),
      );
    stage.image("cross-mark", `${text} ${halo}`, () => crossImage(text, halo));
  };

  const showExtras = () => {
    const {
      marker,
      points = [],
      polygons,
      cells,
      cellSize,
      litFarm,
      litCell,
      selected = [],
      cross,
      fitPoints,
      centred,
    } = page();
    if (cells) stage.give("cells", cells, cells.features);
    else stage.give("cells", EMPTY);
    if (cells && cellSize && stage.changed("grid", [cells, cellSize])) fitGrid(map, cells, cellSize);
    // The cells of the farm just chosen, or the cell chosen, light up, fading in
    stage.filter("cell-lit", litCells(litFarm, litCell));
    stage.paint("cell-lit", "fill-opacity", 0);
    cancelAnimationFrame(litFrame);
    if (litFarm || litCell)
      litFrame = requestAnimationFrame(() => {
        if (stage.ready) stage.paint("cell-lit", "fill-opacity", 0.38);
      });
    stage.give("marker", pointCollection(marker ? [marker] : []));
    stage.give("selected", pointCollection(selected));
    const before = listed,
      now = points.map((point) => `p:${point.lon.toFixed(6)},${point.lat.toFixed(6)}`);
    listed = now;
    stage.give(
      "points",
      pointCollection(
        points,
        now.map((key) => stage.uid(key)),
      ),
    );
    if (polygons) stage.give("polygons", polygons, [polygons]);
    else stage.give("polygons", EMPTY);
    stage.give("cross", pointCollection(cross ? [cross] : []));
    hand.show();
    showMarks();
    showFarms();
    // The farm and what is being added to it stay in view
    if (
      fitPoints &&
      centred === `farm:${fitPoints.id}` &&
      before?.join() !== now.join() &&
      frame(centred, framed && Boolean(before))
    )
      framed = true;
    // Points added (one placed, a list pasted, a new layout) come in by a wave from the middle of the map
    if (!before || before.length === now.length) return;
    const there = new Set(before);
    waves.comeIn(
      "points",
      points.flatMap(({ lon, lat }, n) =>
        there.has(now[n]) ? [] : [{ id: stage.uid(now[n]), at: [lon, lat] as Place }],
      ),
      (k) => ({ in: k }),
      map.project(map.getCenter()),
    );
  };

  followPointer(stage, {
    page,
    cursor,
    measuring: () => page().measuring,
    placed: waves.ripple,
    chosen: (at) => {
      waves.ripple(at);
      waves.spread(at, turbinesShown());
    },
    measured: (at) => measure.add(at, page().lang),
  });
  const follow = () => {
    farmsFrame ||= requestAnimationFrame(() => {
      farmsFrame = 0;
      if (stage.ready) showFarms();
    });
  };
  stage.on("zoom", follow);
  stage.on("moveend", follow);
  stage.on("resize", follow);
  const endScheme = onScheme(() => {
    stage.dress();
    if (stage.ready) {
      showFarms();
      showMarks();
    }
  });
  // The blades turn only while the map is seen and nothing is open over it
  const unwatch = watchVisible(map.getContainer(), (seen) => {
    stage.turning = seen;
    if (seen) map.triggerRepaint();
  });
  stage.atEnd(() => {
    endScheme();
    unwatch();
    cancelAnimationFrame(farmsFrame);
    cancelAnimationFrame(litFrame);
    // The next page does not start with what only this one shows
    for (const source of ["marker", "selected", "points", "cross", "polygons", "cells", "hand"] as const)
      stage.give(source, EMPTY);
  });

  /** What the page calls when it changes: nothing before the style is in, `open` shows it all then */
  const once = (show: () => void) => () => {
    if (stage.ready) show();
  };
  return {
    open() {
      hand.forget();
      showGeometry();
      overlay.show(page().overlay);
      showExtras();
    },
    showGeometry: once(showGeometry),
    showExtras: once(showExtras),
    showOverlay: once(() => overlay.show(page().overlay)),
    showHand: once(hand.show),
    refreshHand: once(hand.refresh),
    showCursor: () => cursor(""),
    frame(target: string) {
      if (stage.ready) frame(target, true);
    },
    stopMeasure: measure.clear,
  };
}
export type Scene = ReturnType<typeof openScene>;
