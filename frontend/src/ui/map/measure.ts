/** The distance measured on a map, click after click. */
import { Marker } from "maplibre-gl";

import type { GeoFeature } from "../../api/types";
import { collection } from "./geometry";
import { EMPTY } from "./layers";
import type { Place } from "./page";
import type { MapStage } from "./stage";

/** Great-circle distance between two points, km. */
function distanceKm([lon1, lat1]: Place, [lon2, lat2]: Place): number {
  const r = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * r) / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function createMeasure(stage: MapStage) {
  let places: Place[] = [],
    label: Marker | null = null;
  const show = (lang: string) => {
    const feature = (geometry: object) => ({ type: "Feature", properties: {}, geometry }) as GeoFeature;
    stage.give(
      "measure",
      collection([
        ...places.map((coordinates) => feature({ type: "Point", coordinates })),
        ...(places.length > 1 ? [feature({ type: "LineString", coordinates: places })] : []),
      ]),
    );
    label?.remove();
    label = null;
    if (places.length < 2) return;
    const km = places.slice(1).reduce((sum, place, n) => sum + distanceKm(places[n], place), 0);
    // MapLibre places the marker with a transform: the look goes on an inner element
    const element = document.createElement("div"),
      text = document.createElement("span");
    text.className = "ows-measure-label";
    text.textContent = `${new Intl.NumberFormat(lang, { maximumFractionDigits: km < 10 ? 2 : 1 }).format(km)} km`;
    element.append(text);
    label = new Marker({ element, anchor: "bottom", offset: [0, -8] }).setLngLat(places.at(-1)!).addTo(stage.map);
  };
  const clear = () => {
    places = [];
    label?.remove();
    label = null;
    stage.give("measure", EMPTY);
  };
  stage.atEnd(clear);
  return {
    add(place: Place, lang: string) {
      places = [...places, place];
      show(lang);
    },
    clear,
  };
}
