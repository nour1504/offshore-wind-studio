/**
 * The runs of a project and what their outputs give: summary, fields, points, tslist series, energy. The keys of what a run
 * holds carry its id and the version of its results: a new run never shows what was read of an older one.
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { FRESH, get, withQuery } from "./client";
import type {
  FieldMeta,
  LatLon,
  ResultsSheet,
  ResultsSummary,
  RunStatus,
  TimeRecord,
  TsIndex,
  TsLocation,
} from "./types";

/** The runs of a project: its imported outputs (and older records of runs launched by the application). */
export const runsApi = {
  history: (caseId: string) => get<RunStatus[]>(`/api/cases/${caseId}/runs`),
};

export const runKeys = {
  every: ["runs"] as const,
  history: (caseId: string) => ["runs", caseId] as const,
};

/** A run being computed or waiting for its turn (its outputs cannot be deleted meanwhile). */
export const isActive = (state: string | undefined) => state === "running" || state === "queued";

export function useRunHistory(caseId: string | null) {
  return useQuery({
    queryKey: runKeys.history(caseId ?? ""),
    queryFn: () => runsApi.history(caseId!),
    enabled: Boolean(caseId),
    staleTime: FRESH,
    refetchInterval: (query) => (query.state.data?.some((r) => isActive(r.state)) ? 2000 : false),
  });
}

/** The start of a run, which names its folder ("20251014-093000"), as an ISO string in UTC. */
export function runIdTime(runId: string): string | null {
  const match = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(runId);
  return match ? `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}Z` : null;
}

// Every call takes an optional run id; without it the latest run with results is used
export const resultsApi = {
  summary: (caseId: string, run?: string | null) => get<ResultsSummary>(`/api/cases/${caseId}/results`, { run }),
  fieldMeta: (caseId: string, variable: string, domain: number, run?: string | null) =>
    get<FieldMeta>(`/api/cases/${caseId}/results/field`, { variable, domain, run }),
  sheet: (caseId: string, variable: string, domain: number, time: number, run?: string | null) =>
    get<ResultsSheet>(`/api/cases/${caseId}/results/sheet`, { variable, domain, time, run }),
  point: (caseId: string, domain: number, lat: number, lon: number, run?: string | null) =>
    get<TimeRecord[]>(`/api/cases/${caseId}/results/point`, { domain, lat, lon, run }),
  tslistIndex: (caseId: string, run?: string | null) => get<TsIndex>(`/api/cases/${caseId}/results/tslist`, { run }),
  tslistSeries: (
    caseId: string,
    prefix: string,
    domain: number,
    height: number,
    average_s: number,
    run?: string | null,
  ) => get<TimeRecord[]>(`/api/cases/${caseId}/results/tslist/${prefix}`, { domain, height, average_s, run }),
};

/** The picture of a field at a time. */
export const fieldPicture = (
  caseId: string,
  variable: string,
  domain: number,
  time: number | null,
  version: number,
  run?: string | null,
) => withQuery(`/api/cases/${caseId}/results/field.png`, { variable, domain, time, run, v: version });

export const resultKeys = {
  every: ["results"] as const,
  project: (caseId: string) => ["results", caseId] as const,
  summary: (caseId: string, run?: string | null) => ["results", caseId, run ?? "latest"] as const,
};

export function useResultsSummary(caseId: string, run: string | null | undefined, enabled: boolean) {
  return useQuery({
    queryKey: resultKeys.summary(caseId, run),
    queryFn: () => resultsApi.summary(caseId, run),
    enabled,
    staleTime: FRESH,
    retry: false,
  });
}

/** A field in a domain: its scale, its place, and its picture at each time. */
export function useFieldMeta<Field extends string>(
  caseId: string,
  runId: string,
  version: number,
  field: Field,
  domain: number,
) {
  return useQuery({
    queryKey: ["results-field", caseId, runId, version, field, domain],
    queryFn: async () => ({
      ...(await resultsApi.fieldMeta(caseId, field, domain, runId)),
      field,
      picture: (time: number) => fieldPicture(caseId, field, domain, time, version, runId),
    }),
    retry: false,
    staleTime: Infinity,
    // Another field or domain keeps the one shown until it is read
    placeholderData: keepPreviousData,
  });
}

export function usePointSeries(caseId: string, runId: string, version: number, domain: number, point: LatLon | null) {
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
    queryKey: [
      "results-tslist-series",
      caseId,
      runId,
      version,
      location?.prefix,
      location?.domain,
      height,
      averageSeconds,
    ],
    queryFn: () => resultsApi.tslistSeries(caseId, location!.prefix, location!.domain, height, averageSeconds, runId),
    enabled: wanted && location !== null,
    retry: false,
    staleTime: Infinity,
    // Changing the height or the averaging keeps the previous curve until the new one arrives
    placeholderData: keepPreviousData,
  });
}

type EnergyMethod = "auto" | "wrf" | "curve";
/** The method the server used: the tslist outputs, or WRF's POWER of the history files */
type UsedMethod = "tslist" | "wrf" | "curve";
export interface EnergyRow {
  id?: string;
  name?: string;
  label?: string;
  farm?: string;
  type?: number;
  turbines?: number;
  energy_mwh: number;
  mean_power_mw: number | null;
  capacity_factor: number | null;
  covered_h: number;
  installed_mw?: number;
  reference_energy_mwh?: number | null;
  loss_mwh?: number;
  loss_pct?: number | null;
  domain?: number;
  i?: number;
  j?: number;
  farms?: string[];
  shared?: boolean;
}
interface EnergySummary {
  run_id: string;
  method: string;
  method_text: string;
  turbines_approximate: boolean;
  spin_up_end: string;
  covered_h: number;
  total: EnergyRow;
  farms: EnergyRow[];
  turbines: EnergyRow[];
  cells: EnergyRow[];
  notes: string[];
  aep_mwh: number | null;
  aep_note: string;
}
interface EnergySeries {
  run_id: string;
  unit: string;
  times: string[];
  series: Record<string, (number | null)[]>;
  method?: string;
  notes?: string[];
  turbines_approximate?: boolean;
}
export type EnergyPeriod = "raw" | "hour" | "day" | "month";
interface EnergySector {
  sector: number;
  centre_deg: number;
  count: number;
  energy_mwh: number;
  reference_mwh: number | null;
  loss_pct: number | null;
}
export interface EnergySectors {
  run_id: string;
  method: UsedMethod;
  method_text: string;
  turbines_approximate: boolean;
  direction: string;
  sectors: EnergySector[];
  energy_mwh: number;
  reference_mwh: number | null;
  unclassified_mwh: number;
}
interface PowerCurveRow {
  speed_ms: number;
  power_mw: number;
  cp: number | null;
}
export interface PowerCurve {
  run_id: string;
  method: UsedMethod;
  method_text: string;
  wind: string;
  air_density: number;
  rotor_diameter_m: number;
  hub_height_m: number;
  rated_mw: number;
  bin_width_ms: number;
  points: { time: string; speed_ms: number; power_mw: number }[];
  bins: (PowerCurveRow & { centre_ms: number; count: number })[];
  table: PowerCurveRow[];
}
export const energyApi = {
  summary: (c: string, run: string, method: EnergyMethod) =>
    get<EnergySummary>(`/api/cases/${c}/energy`, { run, method }),
  series: (
    c: string,
    run: string,
    method: EnergyMethod,
    period: EnergyPeriod,
    turbine?: string,
    cell?: string,
    farm?: string,
  ) => get<EnergySeries>(`/api/cases/${c}/energy/series`, { run, method, period, turbine, cell, farm }),
  sectors: (c: string, run: string, sectors: number, turbine: string) =>
    get<EnergySectors>(`/api/cases/${c}/energy/sectors`, { run, sectors, turbine }),
  curve: (c: string, run: string, turbine: string) => get<PowerCurve>(`/api/cases/${c}/energy/curve`, { run, turbine }),
};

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
  return data.times.map((time, k) => ({
    time,
    main: total(farms, k),
    ...(reference.length ? { reference: total(reference, k) } : {}),
  }));
}
