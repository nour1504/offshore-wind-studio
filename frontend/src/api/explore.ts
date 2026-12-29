import { useQuery } from "@tanstack/react-query";

import type { FoundSummary } from "../ui/FoundTree";
import { get, post, withQuery } from "./client";
import type { FeatureCollection } from "./types";

export interface SeriesRef {
  kind: string;
  variable: string;
  case_id?: string;
  run_id?: string;
  stage?: "main" | "control";
  domain?: number;
  reader?: string;
  dataset?: string;
  location?: string;
  lat?: number | null;
  lon?: number | null;
  height_m?: number | null;
  height_ref?: "agl" | "asl" | "surface";
  options?: Record<string, unknown>;
}
export interface SeriesData {
  meta: {
    key: string;
    variable: string;
    unit: string;
    method?: string;
    flags?: string[];
    height_m?: number | null;
    [key: string]: unknown;
  };
  times: string[];
  values: (number | null)[];
}
interface RunVariable {
  name: string;
  units: string;
  description: string;
  dims: string[];
  vertical: boolean;
  stagger: string;
}
interface RunVariables {
  run_id: string;
  domains: Record<string, RunVariable[]>;
  times: Record<string, string[]>;
  tslist: { prefix: string; name: string; domain: number; lat: number; lon: number }[];
}
/** A quantity computed from the run's files, and whether they allow it (backend core/extract/catalogue.py). */
interface Diagnostic {
  key: string;
  label: string;
  unit: string;
  needs_height: boolean;
  status: "direct" | "derivable" | "impossible";
  method: string;
}
interface ExploreMap {
  unit: string;
  method: string;
  time: string;
  colors: string[];
  coordinates: [number, number][];
  vmin: number;
  vmax: number;
}
const path = (c: string, r: string) => `/api/cases/${encodeURIComponent(c)}/runs/${encodeURIComponent(r || "latest")}`;
export const exploreApi = {
  geometry: (c: string, r: string) => get<FeatureCollection>(`${path(c, r)}/geometry`),
  previewImport: (c: string, body: { folder: string; control_folder: string | null; mode: "link" | "copy" }) =>
    post<{
      files: number;
      bytes: number;
      mode: string;
      warnings: string[];
      domains: Record<string, number[]>;
      folder: string;
      tree: FoundSummary;
    }>(`/api/cases/${c}/results/import/preview`, body),
  importOutputs: (c: string, body: { folder: string; control_folder: string | null; mode: "link" | "copy" }) =>
    post<{ job_id: string }>(`/api/cases/${c}/results/import`, body),
  variables: (c: string, r: string, stage = "main") => get<RunVariables>(`${path(c, r)}/variables`, { stage }),
  diagnostics: (c: string, r: string, domain: number, stage = "main") =>
    get<{ diagnostics: Diagnostic[] }>(`${path(c, r)}/diagnostics`, { domain, stage }),
  fiche: (name: string) => get<Record<string, unknown>>(`/api/variables/${encodeURIComponent(name)}`),
  series: (refs: SeriesRef[]) => post<{ series: SeriesData[] }>("/api/explore/series", { refs }),
  map: (
    c: string,
    r: string,
    query: { variable: string; domain: number; time: number; height?: number; stage: string; height_ref?: string },
  ) => get<ExploreMap>(`${path(c, r)}/map`, query),
  mapUrl: (
    c: string,
    r: string,
    query: {
      variable: string;
      domain: number;
      time: number;
      height?: number;
      stage: string;
      height_ref?: string;
      vmin?: number;
      vmax?: number;
    },
  ) => withQuery(`${path(c, r)}/map.png`, query),
};

/** Domains and farms as the run was set, drawn on the maps of Results and Explorer. */
export function useRunGeometry(caseId: string, run: string) {
  return useQuery({
    queryKey: ["run-geometry", caseId, run],
    queryFn: () => exploreApi.geometry(caseId, run),
    retry: false,
  });
}

export type AnalysisKind =
  | "rose"
  | "weibull"
  | "histogram"
  | "grouped"
  | "aggregate"
  | "stability"
  | "profile"
  | "shear"
  | "veer"
  | "compare"
  | "bulk-richardson";
export interface AnalysisResult {
  kind: string;
  method: string;
  notes: string[];
  inputs: Record<string, unknown>[];
  tables: string[];
  [key: string]: unknown;
}
/** One row of a result table (a sector, a class, a group…), as the server sends it. */
export type ResultRow = Record<string, unknown>;
/** The rows of a result table: the objects of a list, nothing else. */
export const records = (value: unknown): ResultRow[] =>
  Array.isArray(value) ? (value.filter((v) => v && typeof v === "object") as ResultRow[]) : [];
export const analysisApi = {
  run: (kind: AnalysisKind, body: unknown) => post<AnalysisResult>(`/api/analysis/${kind}`, body),
};
