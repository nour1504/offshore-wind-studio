/**
 * What every section of the results page receives, and the words and helpers they share.
 *
 * Sections are independent: each one loads its own data from the run it is given, so that
 * other modules (energy, explorer, analyses) can add their own sections to the page.
 */
import type { ResultsSummary } from "../../../api/types";
import { defineMessages } from "../../../i18n";

export interface ResultsSectionProps {
  caseId: string;
  /** The run shown, as returned by the summary (never "latest") */
  runId: string;
  summary: ResultsSummary;
}

/** The map of a run, flat or in relief: at least 500 px, more in a tall window */
export const MAP_HEIGHT = "max(500px, calc(100dvh - 700px))";

export const sharedMessages = defineMessages({
  en: {
    withFarm: "With turbines",
    withoutFarm: "Without turbines",
    withWakes: "With wakes",
    withoutWakes: "Without wakes",
    mapTime: "Map time",
    meanWith: "Mean with the farms:",
    meanWithout: "without:",
    change: "change:",
    meanOnly: "Mean:",
    meanWithWakes: "Mean with wakes:",
    meanWithoutWakes: "without wakes:",
  },
  fr: {
    withFarm: "Avec éoliennes",
    withoutFarm: "Sans éoliennes",
    withWakes: "Avec sillages",
    withoutWakes: "Sans sillages",
    mapTime: "Heure de la carte",
    meanWith: "Moyenne avec les parcs :",
    meanWithout: "sans :",
    change: "écart :",
    meanOnly: "Moyenne :",
    meanWithWakes: "Moyenne avec sillages :",
    meanWithoutWakes: "sans sillages :",
  },
});

/** Mean of the finite values of one column, or null when there is none. */
export function meanOf(rows: readonly object[], key: string): number | null {
  let sum = 0;
  let count = 0;
  for (const row of rows) {
    const value = (row as Record<string, unknown>)[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      sum += value;
      count += 1;
    }
  }
  return count ? sum / count : null;
}

/** Mean over the rows where both columns have a value, so that the two means are comparable. */
export function pairedMeans(rows: readonly object[], a: string, b: string): { a: number; b: number } | null {
  let sumA = 0;
  let sumB = 0;
  let count = 0;
  for (const row of rows) {
    const r = row as Record<string, unknown>;
    const va = r[a];
    const vb = r[b];
    if (typeof va === "number" && typeof vb === "number" && Number.isFinite(va) && Number.isFinite(vb)) {
      sumA += va;
      sumB += vb;
      count += 1;
    }
  }
  return count ? { a: sumA / count, b: sumB / count } : null;
}
