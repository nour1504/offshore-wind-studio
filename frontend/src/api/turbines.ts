/**
 * Turbines: the catalogue of published models, WRF's own, the table the server writes for a type, and the positions
 * of a farm (coordinates typed or pasted, files, layouts).
 */
import { useDebouncedValue } from "@mantine/hooks";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { get, post } from "./client";
import type {
  CatalogEntry,
  CoordinateOptions,
  FeatureCollection,
  LatLon,
  ParsedCoordinates,
  Turbine,
  TurbineType,
} from "./types";

/** Published reference turbines (IEA, DTU, NREL…), with source and licence; never changes. */
export const turbineCatalog = {
  queryKey: ["turbine-catalog"],
  queryFn: () => get<CatalogEntry[]>("/api/turbines/catalog"),
  staleTime: Infinity,
};
export const useTurbineCatalog = () => useQuery(turbineCatalog);

/** WRF type number that works without a definition: the table shipped with WRF, which the catalogue describes. */
export const WRF_GENERIC_TYPE = 1;
const builtIn = (catalog: CatalogEntry[] | undefined) => catalog?.find((entry) => entry.id === "wrf-generic-2mw");

export function useBuiltInTurbine() {
  const catalog = useTurbineCatalog();
  return { ...catalog, data: builtIn(catalog.data) };
}

/** Used until the catalogue has loaded, and if it cannot be read: values of wind-turbine-1.tbl. */
const GENERIC_FALLBACK: Pick<TurbineType, "name" | "rated_power_mw" | "rotor_diameter_m" | "hub_height_m"> = {
  name: "WRF generic 2 MW",
  rated_power_mw: 2,
  rotor_diameter_m: 85,
  hub_height_m: 75,
};
export type GenericTurbine = typeof GENERIC_FALLBACK;

/** WRF's generic turbine (type 1 when the project does not define it), from its table. */
export function genericTurbine(catalog: CatalogEntry[] | undefined): GenericTurbine {
  const turbine = builtIn(catalog)?.turbine;
  if (!turbine) return GENERIC_FALLBACK;
  const { name, rated_power_mw, rotor_diameter_m, hub_height_m } = turbine;
  return { name, rated_power_mw, rotor_diameter_m, hub_height_m };
}
export function useWrfGenericTurbine(): GenericTurbine {
  const catalog = useTurbineCatalog().data;
  return useMemo(() => genericTurbine(catalog), [catalog]);
}

/**
 * The text of wind-turbine-N.tbl for a turbine type, as the server writes it for a run.
 * Requests wait for typing to pause; pass null to skip (curve not valid yet, panel closed).
 */
export function useWrfTable(turbine: TurbineType | null) {
  const [debounced] = useDebouncedValue(turbine, 400);
  const awaitingDraft = JSON.stringify(turbine) !== JSON.stringify(debounced);
  const query = useQuery({
    queryKey: ["wrf-turbine-table", debounced],
    queryFn: () => post<string>("/api/turbines/wrf-table", debounced),
    enabled: Boolean(turbine && debounced),
    staleTime: Infinity,
  });
  return { ...query, data: awaitingDraft ? undefined : query.data, isLoading: awaitingDraft || query.isLoading };
}

interface ParseRequest {
  text: string;
  options: CoordinateOptions;
  /** Centre of the domain: chooses between latitude/longitude and longitude/latitude */
  near?: LatLon;
}

/** Reads pasted coordinates (degrees, UTM or any EPSG) on the server. */
export function useParseCoordinates() {
  return useMutation({
    mutationFn: ({ text, options, near }: ParseRequest) =>
      post<ParsedCoordinates>("/api/coordinates/parse", { text, ...options, near_lat: near?.lat, near_lon: near?.lon }),
  });
}

export interface ImportedPolygon {
  id: string;
  name: string;
  rings: [number, number][][];
}

interface GeoImport {
  /** A table of positions comes back as its text, for `useParseCoordinates` */
  text?: string;
  points: Turbine[];
  polygons: ImportedPolygon[];
  warnings: string[];
}

export function useGeoImport() {
  return useMutation({
    mutationFn: (body: { path: string; crs: string | null }) => post<GeoImport>("/api/geo/import", body),
  });
}

export interface GeoLayoutRequest {
  polygon: [number, number][];
  holes: [number, number][][];
  spacing_m: number;
  rotation_deg: number;
  turbine_type: number;
  spacing_across_m?: number;
  stagger?: number;
  setback_m?: number;
}

interface GeoLayout {
  points: Turbine[];
  count: number;
  collection: FeatureCollection;
  spacing_m: number;
  spacing_across_m: number;
  area_km2: number;
  rotation_deg: number;
  projection: string;
  warnings: string[];
}

export function useGeoLayout() {
  return useMutation({ mutationFn: (body: GeoLayoutRequest) => post<GeoLayout>("/api/geo/layout", body) });
}
