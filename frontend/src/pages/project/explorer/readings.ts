/** What the outputs of a run can be read for: its places (the turbines, the tslist points) and the variables of a domain. */
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { exploreApi } from "../../../api/explore";
import type { Case, Farm } from "../../../api/types";

/** Mirrors core.tslist.turbine_labels. Preserve unique labels and qualify collisions,
 * reserving unique original labels before generating any farm/label suffixes. */
function turbineLabels(farms: readonly Farm[]): Map<string, string> {
  const entries = farms.flatMap((farm) =>
    farm.turbines.map((turbine, index) => ({
      key: `${farm.id}:${index + 1}`,
      farm: farm.id,
      label: turbine.id || `${farm.id}-${index + 1}`,
    })),
  );
  const counts = new Map<string, number>();
  for (const { label } of entries) counts.set(label, (counts.get(label) ?? 0) + 1);
  const used = new Set(entries.filter(({ label }) => counts.get(label) === 1).map(({ label }) => label));
  const labels = new Map<string, string>();
  for (const entry of entries) {
    if (counts.get(entry.label) === 1) {
      labels.set(entry.key, entry.label);
      continue;
    }
    const base = `${entry.farm}/${entry.label}`;
    let candidate = base;
    let suffix = 2;
    while (used.has(candidate)) candidate = `${base}#${suffix++}`;
    used.add(candidate);
    labels.set(entry.key, candidate);
  }
  return labels;
}

export interface Place {
  /** The label of the turbine or the prefix of the tslist point, as the server knows it */
  value: string;
  label: string;
  /** A turbine: its farm and its rank ("fecamp:12"), and its type */
  turbine?: string;
  type?: number;
}

/** The turbines, each shown with its farm. */
export function turbinePlaces(farms: readonly Farm[]): Place[] {
  const labels = turbineLabels(farms);
  return farms.flatMap((farm) =>
    farm.turbines.map(({ id, type }, i) => {
      const turbine = `${farm.id}:${i + 1}`;
      return { value: labels.get(turbine)!, label: `${farm.name} · ${id || i + 1}`, turbine, type };
    }),
  );
}

/** The turbines, then the tslist points added to them. */
export function usePlaces({ farms, time_series }: Case): Place[] {
  return useMemo(
    () => [
      ...turbinePlaces(farms),
      ...(time_series?.points ?? []).map(({ prefix, name }) => ({ value: prefix, label: name })),
    ],
    [farms, time_series],
  );
}

/** The variables written in a domain and the quantities they give, about the one chosen; what is shown stays until the next answer. */
export function useVariables(caseId: string, run: string, domain: number, stage: "main" | "control", chosen: string) {
  const read = { retry: false, staleTime: Infinity, placeholderData: keepPreviousData };
  const variables = useQuery({
    queryKey: ["variables", caseId, run, stage],
    queryFn: () => exploreApi.variables(caseId, run, stage),
    ...read,
  });
  const diagnostics = useQuery({
    queryKey: ["diagnostics", caseId, run, domain, stage],
    queryFn: () => exploreApi.diagnostics(caseId, run, domain, stage),
    ...read,
  });
  const derived = (diagnostics.data?.diagnostics ?? []).filter((d) => d.status !== "impossible");
  const raw = (variables.data?.domains[String(domain)] ?? []).filter((v) => !derived.some((d) => d.key === v.name));
  const diagnostic = derived.find((d) => d.key === chosen);
  const written = variables.data?.domains[String(domain)]?.find((v) => v.name === chosen);
  return {
    variables,
    diagnostics,
    derived,
    raw,
    diagnostic,
    written,
    needsHeight: diagnostic ? Boolean(diagnostic.needs_height) : Boolean(written?.vertical),
    times: variables.data?.times[String(domain)] ?? [],
  };
}
