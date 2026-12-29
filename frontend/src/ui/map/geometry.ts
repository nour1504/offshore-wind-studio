/** What a project's geometry gives the maps: its domains, its turbines, their places and names. */
import type { FeatureCollection, GeoFeature } from "../../api/types";
import type { MapPoint, Place } from "./page";

// The backend samples each outline edge with this many points: index 3 × N is the upper-left corner
const POINTS_PER_EDGE = 24;

export const collection = (features: GeoFeature[]): FeatureCollection => ({ type: "FeatureCollection", features });
export const placeOf = (feature: GeoFeature) => (feature.geometry as { coordinates: Place }).coordinates;
/** The outline of a domain */
export const outlineOf = (domain: GeoFeature) => (domain.geometry as { coordinates: Place[][] }).coordinates[0];

/** The features of a kind */
const ofKind = (kind: string) => {
  const known = new WeakMap<FeatureCollection, FeatureCollection>();
  return (geometry: FeatureCollection) => {
    let found = known.get(geometry);
    if (!found) known.set(geometry, (found = collection(geometry.features.filter((f) => f.properties.kind === kind))));
    return found;
  };
};
export const domainsOf = ofKind("domain");
export const turbinesOf = ofKind("turbine");

/** The domains drawn (their numbers) and how each one is called */
export const domainsShown = (geometry: FeatureCollection) =>
  domainsOf(geometry)
    .features.flatMap((f) => (typeof f.properties.number === "number" ? [f.properties.number] : []))
    .sort((a, b) => a - b);
export const domainCode = (n: number) => `d${String(n).padStart(2, "0")}`;

/** The name and grid spacing of each domain, at its corner, with the decimal mark of the language
 * ("d02 · 1,5 km", "d04 · 333 m"). */
export function domainLabels(geometry: FeatureCollection, lang: string): FeatureCollection {
  const km = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
  const metres = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 });
  return collection(
    domainsOf(geometry).features.map((d) => {
      const ring = outlineOf(d);
      const dx = d.properties.dx ?? 0;
      return {
        type: "Feature",
        geometry: { type: "Point", coordinates: ring[3 * POINTS_PER_EDGE] ?? ring[0] },
        properties: {
          kind: "domain",
          number: d.properties.number,
          label: `${domainCode(d.properties.number!)} · ${dx >= 1000 ? `${km.format(dx / 1000)} km` : `${metres.format(dx)} m`}`,
        },
      };
    }),
  );
}

export function pointCollection(points: MapPoint[], ids?: number[]): FeatureCollection {
  return collection(
    points.map((p, n) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [p.lon, p.lat] },
      properties: { kind: "probe", label: p.label, ...(ids ? { uid: ids[n] } : {}) },
    })),
  );
}
