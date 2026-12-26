/**
 * React Query hooks of the results page, on top of resultsApi (src/api/results.ts).
 *
 * Every key holds the run id and the results version, so that a new run never shows cached
 * data of an older one.
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { ApiError } from "../../../api/client";
import { energyApi, type EnergyPeriod, type EnergySeries } from "../../../api/energy";
import { resultsApi, resultUrls } from "../../../api/results";
import type { ResultsSummary, TsLocation } from "../../../api/types";

export interface MapPoint {
  lat: number;
  lon: number;
}

/** A missing result (404) is a normal state of the page, shown as an explanation, not an error. */
export const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404;

/** A field in a domain: its scale, its place, and its picture at each time. */
export function useFieldMeta<Field extends string>(caseId: string, runId: string, version: number, field: Field, domain: number) {
  return useQuery({
    queryKey: ["results-field", caseId, runId, version, field, domain],
    queryFn: async () => ({
      ...(await resultsApi.fieldMeta(caseId, field, domain, runId)),
      field, picture: (time: number) => resultUrls.fieldPng(caseId, field, domain, time, version, runId),
    }),
    retry: false,
    staleTime: Infinity,
    // Another field or domain keeps the one shown until it is read
    placeholderData: keepPreviousData,
  });
}

export function usePointSeries(caseId: string, runId: string, version: number, domain: number, point: MapPoint | null) {
  return useQuery({
    queryKey: ["results-point", caseId, runId, version, domain, point?.lat, point?.lon],
    queryFn: () => resultsApi.point(caseId, domain, point!.lat, point!.lon, runId),
    enabled: point !== null,
    retry: false,
    staleTime: Infinity,
  });
}

export function useTsIndex(caseId: string, runId: string, version: number, wanted: boolean) {
  return useQuery({
    queryKey: ["results-tslist", caseId, runId, version],
    queryFn: () => resultsApi.tslistIndex(caseId, runId),
    // Not asked for when the run wrote no tslist output (the summary says so)
    enabled: wanted,
    retry: false,
    staleTime: Infinity,
  });
}

export function useTsSeries(
  caseId: string,
  runId: string,
  version: number,
  location: TsLocation | null,
  height: number,
  averageSeconds: number,
  // The section asks for its series only once it has been opened
  wanted = true,
) {
  return useQuery({
    queryKey: ["results-tslist-series", caseId, runId, version, location?.prefix, location?.domain, height, averageSeconds],
    queryFn: () => resultsApi.tslistSeries(caseId, location!.prefix, location!.domain, height, averageSeconds, runId),
    enabled: wanted && location !== null,
    retry: false,
    staleTime: Infinity,
    // Changing the height or the averaging keeps the previous curve until the new one arrives
    placeholderData: keepPreviousData,
  });
}

/** The power of the farms (MW) at the output times, or their energy (MWh) per period, with the
    reference without wakes: asked for only when the energy can be computed (the summary says why
    not), shared by every section that shows it. */
export function useFarmSeries(caseId: string, summary: ResultsSummary, period: EnergyPeriod) {
  return useQuery({
    queryKey: ["energy-series", caseId, summary.run_id, "auto", period],
    queryFn: async () => ({ ...(await energyApi.series(caseId, summary.run_id, "auto", period)), period }),
    enabled: !summary.energy_error,
    retry: false,
    staleTime: Infinity,
    // Another period keeps the chart shown until it is read
    placeholderData: keepPreviousData,
  });
}

/** One row per time: the total of all farms (`main`), and without wakes (`reference`) when the run
    has a control run. A farm without a value at a time is left out of the sum. */
export function farmTotals(data: EnergySeries): { time: string; main: number | null; reference?: number | null }[] {
  const total = (keys: string[], k: number) => {
    const values = keys.map((key) => data.series[key][k]).filter((v): v is number => typeof v === "number");
    return values.length ? values.reduce((a, b) => a + b, 0) : null;
  };
  const reference = Object.keys(data.series).filter((key) => key.endsWith("_without_wakes"));
  const farms = Object.keys(data.series).filter((key) => !key.endsWith("_without_wakes"));
  return data.times.map((time, k) => ({ time, main: total(farms, k), ...(reference.length ? { reference: total(reference, k) } : {}) }));
}
