/**
 * Farm power over the useful period, or the energy per hour, day or month: one chart, the choice
 * in an icon bar, the link to the Exporter tab (the power of each turbine and of each cell) next
 * to it, the source under the chart.
 */
import { IconCalendar, IconCalendarMonth, IconWaveSine } from "@tabler/icons-react";
import { useMemo, useState } from "react";

import { type EnergyPeriod, farmTotals, useFarmSeries } from "../../../api/results";
import type { ResultsSummary } from "../../../api/types";
import { defineMessages, hoursBetween, useFormat, useT } from "../../../i18n";
import { CHART_COLORS } from "../../../ui/chart";
import { Fold } from "../../../ui/Fold";
import { GlyphClock, GlyphTable } from "../../../ui/icons";
import { ErrorState, QueryView } from "../../../ui/States";
import { ToolBar, ToolChoice, ToolGroup, ToolLink } from "../../../ui/ToolBar";
import { exportHref } from "../export/link";
import { EnergyBars } from "./EnergyBars";
import { sharedMessages } from "./shared";
import { intervalOf, SourceLine } from "./SourceLine";
import { TimeChart } from "./TimeChart";

const messages = defineMessages({
  en: {
    title: "Farm power",
    tools: "Farm power tools",
    raw: "Power",
    hour: "Energy per hour",
    day: "Energy per day",
    month: "Energy per month",
    installed: "{mw} MW installed",
    export: "Export",
  },
  fr: {
    title: "Puissance des parcs",
    tools: "Outils de la puissance des parcs",
    raw: "Puissance",
    hour: "Énergie par heure",
    day: "Énergie par jour",
    month: "Énergie par mois",
    installed: "{mw} MW installés",
    export: "Exporter",
  },
});

const ICONS = { raw: IconWaveSine, hour: GlyphClock, day: IconCalendar, month: IconCalendarMonth } as const;

/** Periods worth offering for a run of this length: at least two bars (the bars scroll). */
function periods(hours: number): EnergyPeriod[] {
  const chosen: EnergyPeriod[] = ["raw"];
  if (hours >= 2) chosen.push("hour");
  if (hours >= 48) chosen.push("day");
  if (hours >= 24 * 60) chosen.push("month");
  return chosen;
}

export function PowerPanel({ caseId, summary }: { caseId: string; summary: ResultsSummary }) {
  const t = useT(messages);
  const ts = useT(sharedMessages);
  const f = useFormat();
  const hours = hoursBetween(summary.start, summary.end);
  const offered = periods(hours);
  const [wanted, setPeriod] = useState<EnergyPeriod>("raw");
  const period = offered.includes(wanted) ? wanted : "raw";
  const run = summary.run_id;
  // From the tslist outputs, or the history files without them; otherwise the summary says why
  const unavailable = summary.energy_error;
  const series = useFarmSeries(caseId, summary, period);
  const lines = useMemo(
    () => [
      { name: "main", label: ts("withWakes"), color: CHART_COLORS.main },
      ...(summary.has_control
        ? [{ name: "reference", label: ts("withoutWakes"), color: CHART_COLORS.reference, dashed: true }]
        : []),
    ],
    [summary.has_control, ts],
  );
  // The power of each turbine and of each cell in the tslist outputs (10-minute means, or means
  // over the hour or the day of the bars); without them, WRF's POWER in the history files
  const fromWrfout = summary.energy_source === "wrfout";
  const exportLink = fromWrfout
    ? exportHref(caseId, run, { panel: "wrfout", variable: "POWER", domain: summary.farm_domain ?? undefined })
    : exportHref(caseId, run, {
        panel: "tslist",
        quantities: ["power_turbine", "power_cell"],
        layout: "wide",
        average: period === "hour" ? 3600 : period === "raw" ? 600 : 86400,
      });
  const source = summary.energy_source && (
    <SourceLine
      source={summary.energy_source}
      seconds={fromWrfout ? intervalOf(summary.times[String(summary.farm_domain)]) : 600}
      mt="xs"
    />
  );

  const tools = (
    <ToolBar label={t("tools")}>
      <ToolChoice
        label={t("title")}
        value={period}
        onChange={setPeriod}
        options={offered.map((value) => ({ value, icon: ICONS[value], label: t(value) }))}
      />
      {!unavailable && (
        <ToolGroup>
          <ToolLink icon={GlyphTable} label={t("export")} href={exportLink} />
        </ToolGroup>
      )}
    </ToolBar>
  );

  return (
    <Fold lazy title={t("title")} aside={`${f.number(summary.installed_mw, 0)} MW`} actions={tools}>
      {unavailable ? (
        <ErrorState error={new Error(unavailable)} />
      ) : (
        <QueryView query={series}>
          {(data) => {
            // One column per farm (and per farm without wakes): the chart shows the total of all farms
            const rows = farmTotals(data);
            if (data.period === "raw") {
              return (
                <>
                  <TimeChart
                    rows={rows}
                    series={lines}
                    unit="MW"
                    title={t("title")}
                    height={300}
                    yDomain={[0, "auto"]}
                    referenceLines={[
                      { y: summary.installed_mw, label: t("installed", { mw: f.number(summary.installed_mw, 0) }) },
                    ]}
                  />
                  {source}
                </>
              );
            }
            return (
              <>
                <EnergyBars
                  key={data.period}
                  rows={rows}
                  period={data.period}
                  unit={data.unit}
                  labels={{ main: ts("withWakes"), reference: ts("withoutWakes") }}
                />
                {source}
              </>
            );
          }}
        </QueryView>
      )}
    </Fold>
  );
}
