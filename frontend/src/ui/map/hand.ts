/**
 * Shapes of the page chosen by a click, then taken by hand (MapHand). A press that stays in place,
 * even with a shaky hand, is a click: it chooses the shape there and never moves anything. A press
 * on a handle of the chosen shape makes the shape follow the pointer once it has left the place of
 * the press; anywhere else the map moves as usual. Escape lets the shape go.
 */
import type { MapMouseEvent } from "maplibre-gl";

import type { GeoFeature } from "../../api/types";
import { collection } from "./geometry";
import { HOVERED, hoveredDomain } from "./layers";
import type { HandView, MapHand, Place } from "./page";
import type { MapStage } from "./stage";

/** How far the pointer may move between press and release for it to be a click, pixels */
const CLICK_REACH = 6;
/** The cursor over each handle: the one that moves the shape, those of its corners */
const CURSORS: Record<string, string> = { move: "move", sw: "nesw-resize", ne: "nesw-resize" };

const feature = (kind: string, geometry: object, more: object = {}) =>
  ({ type: "Feature", properties: { kind, ...more }, geometry }) as GeoFeature;
const marks = ({ bands, outlines, handles, labels }: HandView) =>
  collection([
    ...bands.map((rings) => feature("band", { type: "Polygon", coordinates: rings })),
    ...outlines.map((ring) => feature("outline", { type: "LineString", coordinates: ring })),
    ...handles.map(({ id, at, move }) =>
      feature("handle", { type: "Point", coordinates: at }, { id, move: Boolean(move) }),
    ),
    ...labels.map(({ at, text, bad, above }) =>
      feature("label", { type: "Point", coordinates: at }, { text, bad: Boolean(bad), above: Boolean(above) }),
    ),
  ]);

/** `free`: a click chooses a shape (nothing is being placed or measured); `cursor` shows one, or
    that of the page (""). */
export function createHand(
  stage: MapStage,
  hand: () => MapHand | null,
  free: () => boolean,
  cursor: (shape: string) => void,
) {
  const { map } = stage;
  let chosen: string | null = null;
  // The marks the shape had while it followed the pointer, kept until the page's geometry has
  // caught up; else those of the page
  let held: HandView | null = null;
  let hovered: number | null = null;

  const placeAt = (e: MapMouseEvent): Place => [e.lngLat.lng, e.lngLat.lat];
  /** The shape at a point: its outline counts from eight pixels away */
  const pick = (at: Place) =>
    hand()?.pick(at, (8 * 40075016.686 * Math.cos((at[1] * Math.PI) / 180)) / (512 * 2 ** map.getZoom())) ?? null;
  /** Lights the domain of a shape under the pointer, or none */
  const hover = (shape: string | null) => {
    const number = shape === null ? null : (hand()?.domainOf?.(shape) ?? null);
    if (number === hovered || !stage.ready) return;
    hovered = number;
    for (const layer of HOVERED) stage.filter(layer, hoveredDomain(number));
  };
  const show = () => {
    const shapes = hand(),
      seen = shapes && chosen !== null ? (held ?? shapes.marks(chosen)) : null;
    if (shapes && !seen) chosen = null;
    stage.give("hand", seen ? marks(seen) : collection([]));
  };
  const take = (shape: string | null) => {
    chosen = shape;
    held = null;
    show();
  };
  /** Chooses the shape at a point, or none */
  const choose = (at: Place) => {
    const shape = pick(at);
    hover(null);
    if (shape !== chosen) take(shape);
  };

  let grip: ReturnType<MapHand["take"]> = null;
  let press: { x: number; y: number; moved: boolean } | null = null;
  let shown = "";
  const handleAt = ({ point: { x, y } }: MapMouseEvent): string | null => {
    if (!hand() || chosen === null || !free() || !stage.ready) return null;
    const found = map.queryRenderedFeatures(
      [
        [x - 8, y - 8],
        [x + 8, y + 8],
      ],
      { layers: ["hand-handle"] },
    )[0];
    return found ? String(found.properties.id) : null;
  };
  stage.on("mousedown", (e) => {
    if (e.originalEvent.button !== 0) return;
    press = { x: e.point.x, y: e.point.y, moved: false };
    const handle = handleAt(e);
    grip = handle && chosen !== null ? (hand()?.take(chosen, handle, placeAt(e)) ?? null) : null;
    if (grip) e.preventDefault();
  });
  stage.on("mousemove", (e) => {
    if (press && !press.moved && Math.hypot(e.point.x - press.x, e.point.y - press.y) > CLICK_REACH) press.moved = true;
    if (grip) {
      if (!press?.moved) return;
      held = grip.move(placeAt(e)) ?? held;
      return show();
    }
    const handle = handleAt(e);
    // The shape a click would choose here, other than the one chosen: a hand, and its light
    const under = !handle && !press?.moved && free() ? pick(placeAt(e)) : null;
    const over = under === chosen ? null : under;
    hover(over);
    const next = handle ? (CURSORS[handle] ?? "nwse-resize") : over !== null ? "pointer" : "";
    if (next !== shown) cursor((shown = next));
  });
  // The release on the map: a click chooses the shape there, or none (a handle keeps its shape)
  stage.on("mouseup", (e) => {
    if (press && !press.moved && free() && !handleAt(e)) choose(placeAt(e));
  });
  stage.on("mouseout", () => hover(null));
  const drop = () => {
    // Nothing changed: the marks of the page again, not those left by the pointer
    if (grip && !grip.release()) {
      held = null;
      show();
    }
    grip = press = null;
  };
  const letGo = (event: KeyboardEvent) => {
    if (event.key === "Escape" && chosen !== null) take(null);
  };
  window.addEventListener("mouseup", drop);
  window.addEventListener("keydown", letGo);
  stage.atEnd(() => {
    window.removeEventListener("mouseup", drop);
    window.removeEventListener("keydown", letGo);
    hover(null);
  });

  return {
    choose,
    show,
    /** The page's geometry has changed: its marks again */
    refresh() {
      held = null;
      show();
    },
    /** The layers are new: none is lit */
    forget() {
      hovered = null;
    },
  };
}
