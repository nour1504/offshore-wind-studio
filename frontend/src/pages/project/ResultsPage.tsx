import { useState } from "react";

import { useLoadedDraft } from "../../app/CaseDraft";
import { sectionMessages } from "../../app/sections";
import { useT } from "../../i18n";
import { Page, type PageAbout } from "../../ui/Page";
import { BreakdownPanel, type Level, type Pick } from "./results/BreakdownPanel";
import { Kpis } from "./results/Kpis";
import { LocationsSection } from "./results/LocationsSection";
import { MapPanel } from "./results/MapPanel";
import { PowerPanel } from "./results/PowerPanel";
import { ResultBar, ResultContext } from "./results/ResultContext";
import { intervalOf, SourceLine } from "./results/SourceLine";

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
 * power comes from (the tslist outputs, or the history files without them). A line of the energy
 * table shows its place on the map.
 */
export default function ResultsPage() {
  const t = useT(sectionMessages);
  const { caseId } = useLoadedDraft();
  const [level, setLevel] = useState<Level>("farms");
  const [pick, setPick] = useState<Pick | null>(null);
  return (
    <Page title={t("project.results")} about={ABOUT}>
      <ResultContext>
        {(summary) => {
          const power = summary.turbines > 0 && summary.farm_domain !== null && summary.mean_power_mw !== null;
          return (
            <>
              <ResultBar summary={summary} />
              {power && <Kpis caseId={caseId} summary={summary} />}
              {power && <PowerPanel caseId={caseId} summary={summary} />}
              {power && (
                <BreakdownPanel
                  caseId={caseId}
                  summary={summary}
                  level={level}
                  onLevel={setLevel}
                  pick={pick}
                  onPick={setPick}
                />
              )}
              <MapPanel
                caseId={caseId}
                summary={summary}
                level={power ? level : "farms"}
                pick={pick}
                onPick={setPick}
              />
              <LocationsSection caseId={caseId} runId={summary.run_id} summary={summary} />
              {power && summary.energy_source && (
                <SourceLine
                  source={summary.energy_source}
                  seconds={
                    summary.energy_source === "wrfout" ? intervalOf(summary.times[String(summary.farm_domain)]) : 600
                  }
                />
              )}
            </>
          );
        }}
      </ResultContext>
    </Page>
  );
}
