/** The lasso of a map: while on, a drag draws an outline instead of moving the map. */
import type { MapMouseEvent } from "maplibre-gl";

import type { GeoFeature } from "../../api/types";
import { collection } from "./geometry";
import { EMPTY } from "./layers";
import type { Place } from "./page";
import type { MapStage } from "./stage";

/** Puts the lasso in the hand: `drawn` gets each outline once the mouse is released. Gives a
    function that puts it down. */
export function holdLasso(stage: MapStage, drawn: (outline: Place[], adding: boolean) => void): () => void {
  const { map } = stage;
  let outline: Place[] | null = null,
    adding = false;
  const show = () => {
    const data =
      outline && outline.length > 2
        ? collection([
            {
              type: "Feature",
              properties: {},
              geometry: { type: "Polygon", coordinates: [[...outline, outline[0]]] },
            } as unknown as GeoFeature,
          ])
        : EMPTY;
    stage.give("lasso", data, [data]);
  };
  map.dragPan.disable();
  const held = [
    map.on("mousedown", (e: MapMouseEvent) => {
      outline = [[e.lngLat.lng, e.lngLat.lat]];
      adding = e.originalEvent.ctrlKey || e.originalEvent.shiftKey || e.originalEvent.metaKey;
    }),
    map.on("mousemove", (e: MapMouseEvent) => {
      if (!outline) return;
      outline.push([e.lngLat.lng, e.lngLat.lat]);
      show();
    }),
    map.on("mouseup", () => {
      if (outline && outline.length > 2) drawn(outline, adding);
      outline = null;
      show();
    }),
  ];
  const stop = () => {
    if (!held.length) return;
    held.splice(0).forEach(({ unsubscribe }) => unsubscribe());
    map.dragPan.enable();
    outline = null;
    show();
  };
  stage.atEnd(stop);
  return stop;
}
