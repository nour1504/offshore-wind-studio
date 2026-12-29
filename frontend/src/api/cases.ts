import { useDebouncedValue } from "@mantine/hooks";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { del, FRESH, get, post, put } from "./client";
import type {
  Case,
  CaseSummary,
  FarmPlan,
  FeatureCollection,
  ImportedProject,
  Issue,
  NamelistSchema,
  StructuredNamelists,
} from "./types";

export const casesApi = {
  list: () => get<CaseSummary[]>("/api/cases"),
  get: (id: string) => get<Case>(`/api/cases/${id}`),
  farmPlans: (id: string) => get<FarmPlan[]>(`/api/cases/${id}/farm-plans`),
  /** A new project to fill in step by step: no farm, the standard windows */
  blank: () => get<Case>("/api/blank-case"),
  create: (c: Case) => post<{ id: string }>("/api/cases", c),
  save: (id: string, c: Case) => put<Case>(`/api/cases/${id}`, c),
  remove: (id: string) => del(`/api/cases/${id}`),
  /** A project exported by the application (.zip), or a case.yaml */
  import: (file: File) => post<ImportedProject>("/api/cases/import", file, { filename: file.name }),
  checks: (c: Case) => post<Issue[]>("/api/checks", c),
  geometry: (c: Case) => post<FeatureCollection>("/api/geometry", c),
  namelists: (c: Case) => post<Record<string, string>>("/api/namelists", c),
  structuredNamelists: (c: Case) => post<StructuredNamelists>("/api/namelists/structured", c),
  namelistSchema: () => get<NamelistSchema>("/api/namelist/schema"),
  offshorePreset: (c: Case) => post<Pick<Case, "physics" | "dynamics">>("/api/presets/offshore-wind", c),
};

export const caseKeys = {
  list: ["cases"] as const,
  /** Every opened project, whatever its id */
  every: ["case"] as const,
  one: (id: string) => ["case", id] as const,
  plans: (id: string) => ["case", id, "farm-plans"] as const,
  schema: ["namelist-schema"] as const,
  structured: (c: Case) => ["structured-namelists", c] as const,
};

/** The projects; `enabled` false keeps what is already known without asking the server. */
export function useCases(enabled = true) {
  return useQuery({ queryKey: caseKeys.list, queryFn: casesApi.list, enabled, staleTime: FRESH });
}

export function useCase(id: string | null) {
  return useQuery({
    queryKey: caseKeys.one(id ?? ""),
    queryFn: () => casesApi.get(id!),
    enabled: Boolean(id),
    staleTime: FRESH,
  });
}

export function useSaveCase(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (c: Case) => casesApi.save(id, c),
    onSuccess: (saved) => {
      client.setQueryData(caseKeys.one(id), saved);
      void client.invalidateQueries({ queryKey: caseKeys.list });
    },
  });
}

export function useCreateCase() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: casesApi.create,
    onSuccess: () => void client.invalidateQueries({ queryKey: caseKeys.list }),
  });
}

export function useDeleteCase() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: casesApi.remove,
    // Its name can be taken again: nothing known of it is kept
    onSuccess: (_, id) => {
      client.removeQueries({ predicate: (query) => query.queryKey.indexOf(id) > 0 });
      void client.invalidateQueries({ queryKey: caseKeys.list });
    },
  });
}

/** The same checks after a change are the same list: nothing that shows them is drawn again. */
const same = (issues: Issue[]) => issues;

/** Checks of the case being edited (saved or not), refreshed as it changes. */
export function useChecks(c: Case | undefined) {
  return useQuery({
    queryKey: ["checks", c],
    queryFn: () => casesApi.checks(c!),
    select: same,
    enabled: Boolean(c),
    placeholderData: (previous) => previous,
  });
}

export const geometryOf = (c: Case | undefined) => ({
  queryKey: ["geometry", c?.grid, c?.farms, c?.turbine_types, c?.farm_scheme, c?.time_series],
  queryFn: () => casesApi.geometry(c!),
});
export function useGeometry(c: Case | undefined) {
  return useQuery({
    ...geometryOf(c),
    enabled: Boolean(c),
    placeholderData: (previous) => previous,
  });
}

export function useNamelistSchema() {
  return useQuery({ queryKey: caseKeys.schema, queryFn: casesApi.namelistSchema, staleTime: Infinity });
}

/** The namelists of the draft, option by option and as the files WRF reads. */
export function useNamelistPreviews(draft: Case) {
  const [debounced] = useDebouncedValue(draft, 350);
  const structured = useQuery({
    queryKey: caseKeys.structured(debounced),
    queryFn: () => casesApi.structuredNamelists(debounced),
    retry: false,
    staleTime: FRESH,
  });
  const texts = useQuery({
    queryKey: ["namelist-texts", debounced],
    queryFn: () => casesApi.namelists(debounced),
    retry: false,
  });
  // While the draft waits to be read, what is shown or downloaded never comes from the previous period
  const pending = draft !== debounced && JSON.stringify(draft) !== JSON.stringify(debounced);
  const current = <T, Q extends { data: T; isLoading: boolean }>(query: Q) => ({
    ...query,
    data: pending ? undefined : query.data,
    isLoading: pending || query.isLoading,
  });
  return { structured: current(structured), texts: current(texts) };
}

export function useOffshorePreset() {
  return useMutation({ mutationFn: casesApi.offshorePreset });
}

export function useNamelistImport() {
  return useMutation({
    mutationFn: (body: { case: Case; input: string; wps: string }) =>
      post<{ case: Case; warnings: string[] }>("/api/geo/namelist-import", body),
  });
}

/** The tslist file of the draft, as generated for the run (locations at the turbines or their
    cells, then the extra locations); no text when the case writes no time series. */
export function useTslistPreview(draft: Case) {
  const [debounced] = useDebouncedValue(draft, 400);
  return useQuery({
    // Only these parts of the case change the locations
    queryKey: ["outputs-tslist", debounced.time_series, debounced.farms, debounced.grid, debounced.farm_scheme],
    queryFn: async () => (await casesApi.namelists(debounced)).tslist ?? "",
    enabled: debounced.time_series !== null,
    placeholderData: keepPreviousData,
    retry: false,
  });
}
