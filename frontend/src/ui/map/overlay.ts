/** The result picture over a map: two layers taking turns, the next picture fading in as the one
    shown fades out. */
import type { Coordinates, ImageSource, Subscription } from "maplibre-gl";

import { prefersReducedMotion } from "../../motion";
import type { MapOverlay } from "./page";
import type { MapStage } from "./stage";

const LAYERS = ["result", "result-b"] as const;
type Layer = (typeof LAYERS)[number];

export function createOverlay(stage: MapStage) {
  const { map } = stage;
  let front: Layer = "result",
    shown: string | null = null;
  /** The next picture on its way */
  let coming: Subscription | null = null;
  const source = (id: Layer) => map.getSource(id) as ImageSource | undefined;
  const fade = (id: Layer, opacity: number) => stage.paint(id, "raster-opacity", opacity);

  const add = (id: Layer, { url, coordinates }: MapOverlay, opacity: number) => {
    map.addSource(id, { type: "image", url, coordinates: coordinates as Coordinates });
    // One pixel per grid cell: nearest resampling shows the model's actual cells
    map.addLayer(
      {
        id,
        type: "raster",
        source: id,
        paint: {
          "raster-opacity": opacity,
          "raster-opacity-transition": { duration: 280, delay: 0 },
          "raster-resampling": "nearest",
        },
      },
      "domain-fill",
    );
  };
  const clear = () => {
    coming?.unsubscribe();
    for (const id of LAYERS) {
      if (map.getLayer(id)) map.removeLayer(id);
      if (source(id)) map.removeSource(id);
    }
    shown = null;
  };
  stage.atEnd(() => {
    if (stage.ready) clear();
  });

  return {
    show(picture: MapOverlay | null | undefined) {
      if (!picture) return clear();
      const { url, opacity } = picture,
        coordinates = picture.coordinates as Coordinates;
      // After a change of base map the layers are gone: start again with one
      if (!source(front)) front = source("result-b") ? "result-b" : "result";
      const now = source(front),
        before = shown;
      shown = url;
      if (!now) return add(front, picture, opacity);
      if (before === url) return fade(front, opacity);
      if (prefersReducedMotion()) {
        now.updateImage({ url, coordinates });
        return fade(front, opacity);
      }
      // The next picture loads in the other layer, then the two cross-fade (only the latest one)
      const back = front === "result" ? "result-b" : "result";
      coming?.unsubscribe();
      const loading = (coming = map.on("sourcedata", (event) => {
        if (event.sourceId !== back || !event.isSourceLoaded) return;
        loading.unsubscribe();
        if (!map.getLayer(back)) return;
        fade(back, opacity);
        if (map.getLayer(front)) fade(front, 0);
        front = back;
      }));
      const next = source(back);
      if (next) next.updateImage({ url, coordinates });
      else add(back, picture, 0);
    },
  };
}
