import { Stack } from "@mantine/core";

import { useLoadedDraft } from "../../app/CaseDraft";
import { sectionMessages } from "../../app/sections";
import { useT } from "../../i18n";
import { Page } from "../../ui/Page";
import { BreakdownPanel } from "./results/BreakdownPanel";
import { Kpis } from "./results/Kpis";
import { LocationsSection } from "./results/LocationsSection";
import { MapPanel } from "./results/MapPanel";
import { PowerPanel } from "./results/PowerPanel";
import { ResultContext } from "./results/ResultContext";
import { intervalOf, SourceLine } from "./results/SourceLine";
import type { PageAbout } from "../../ui/Page";

/** The help of the page, opened from its emblem: plain text, then what it writes. */
const ABOUT: PageAbout = {
  fr: {
    text: "L'énergie produite par chaque parc, la carte et les points suivis, une fois le calcul importé. Cette page lit les wrfout et les séries tslist, et ne change aucune variable de namelist.",
  },
  en: {
    text: "The energy produced by each farm, the map and the tracked points, once the run is imported. This page reads the wrfout files and the tslist series, and changes no namelist variable.",
  },
};

/**
 * Results of a run: four key figures, then the farm power, the energy of each farm, the map of
 * the fields and the measurement points, each in its own block; at the bottom left, where the
 * power comes from (the tslist outputs, or the history files without them).
 */
export default function ResultsPage() {
  const t = useT(sectionMessages);
  const { caseId } = useLoadedDraft();
  return (
    <Page title={t("project.results")} about={ABOUT} fluid>
      <ResultContext>{(summary) => {
        const power = summary.turbines > 0 && summary.farm_domain !== null && summary.mean_power_mw !== null;
        return (
          <Stack gap={32}>
            {power && <Kpis summary={summary} />}
            {power && <PowerPanel caseId={caseId} summary={summary} />}
            {power && <BreakdownPanel caseId={caseId} summary={summary} />}
            <MapPanel caseId={caseId} summary={summary} />
            <LocationsSection caseId={caseId} runId={summary.run_id} summary={summary} />
            {power && summary.energy_source && (
              <SourceLine source={summary.energy_source} seconds={summary.energy_source === "wrfout" ? intervalOf(summary.times[String(summary.farm_domain)]) : 600} />
            )}
          </Stack>
        );
      }}</ResultContext>
    </Page>
  );
}
