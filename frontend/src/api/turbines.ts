/**
 * Turbine models: the catalogue of published reference turbines and the WRF table
 * (wind-turbine-N.tbl) written by the server for a turbine type.
 */
import { useDebouncedValue } from "@mantine/hooks";
import { useQuery } from "@tanstack/react-query";

import { caseKeys, casesApi } from "./cases";
import type { CatalogEntry, TurbineType } from "./types";

/** Catalogue entry holding the table WRF ships in its run directory for type 1 */
const BUILT_IN_CATALOG_ID = "wrf-generic-2mw";

/** Published reference turbines (IEA, DTU, NREL…), with source and licence; never changes. */
export const turbineCatalog = { queryKey: caseKeys.catalog, queryFn: casesApi.turbineCatalog, staleTime: Infinity };
export const useTurbineCatalog = () => useQuery(turbineCatalog);

/** The built-in WRF table of type 1, as described by the catalogue. */
export const builtInTurbine = (catalog: CatalogEntry[] | undefined) => catalog?.find((e) => e.id === BUILT_IN_CATALOG_ID);
export function useBuiltInTurbine() {
  const catalog = useTurbineCatalog();
  return { ...catalog, data: builtInTurbine(catalog.data) };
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
    queryFn: () => casesApi.wrfTurbineTable(debounced!),
    enabled: Boolean(turbine && debounced),
    staleTime: Infinity,
  });
  return { ...query, data: awaitingDraft ? undefined : query.data, isLoading: awaitingDraft || query.isLoading };
}
