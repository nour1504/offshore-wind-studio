/**
 * The four figures of a run, always in view at the top of the results: energy, mean power,
 * capacity factor, and the wake loss (or the peak power when there is no run without turbines).
 * The values come in character by character; how each is computed is in the "i" tooltip. Each one,
 * pressed, grows into its chart over the band (ui/Stat.tsx).
 */
import { farmTotals, useFarmSeries } from "../../../api/results";
import type { ResultsSummary } from "../../../api/types";
import { defineMessages, useFormat, useT } from "../../../i18n";
import { CHART_COLORS } from "../../../ui/chart";
import { Stat, StatGrid } from "../../../ui/Stat";
import { QueryView } from "../../../ui/States";
import { TimeChart } from "./TimeChart";

const messages = defineMessages({
  en: {
    energy: "Energy",
    mean: "Mean power",
    factor: "Capacity factor",
    loss: "Wake losses",
    peak: "Peak power",
    energyInfo: "Over the useful period, before electrical losses and availability",
    meanInfo: "Farm power computed by WRF (POWER), spin-up left out",
    factorInfo: "Mean power ÷ installed capacity",
    lossInfo: "1 − farm power ÷ power of the same turbines in the run without turbines",
    peakInfo: "Highest farm power of the useful period",
  },
  fr: {
    energy: "Énergie",
    mean: "Puissance moyenne",
    factor: "Facteur de charge",
    loss: "Pertes par sillage",
    peak: "Puissance maximale",
    energyInfo: "Sur la période utile, avant pertes électriques et disponibilité",
    meanInfo: "Puissance des parcs calculée par WRF (POWER), spin-up exclu",
    factorInfo: "Puissance moyenne ÷ puissance installée",
    lossInfo: "1 − puissance des parcs ÷ puissance des mêmes éoliennes dans le calcul sans éoliennes",
    peakInfo: "Plus forte puissance des parcs sur la période utile",
  },
});

type Key = "energy" | "mean" | "factor" | "loss" | "peak";
/** A figure: its value, digits and unit, and the line drawn across its chart */
type Figure = { value: number | null; digits: number; unit: string; level: number | null };

/** The figure over time: the energy summed hour after hour, the power, its share of the installed
    power, or the share lost to the wakes; the figure itself a dashed line across. */
function FigureChart({
  caseId,
  summary,
  name,
  label,
  figure,
}: {
  caseId: string;
  summary: ResultsSummary;
  name: Key;
  label: string;
  figure: Figure;
}) {
  const f = useFormat();
  const series = useFarmSeries(caseId, summary, name === "energy" ? "hour" : "raw");
  return (
    <QueryView query={series}>
      {(data) => {
        let sum = 0;
        const scale = figure.unit === "GWh" ? 1 / 1000 : 1;
        const of = ({ main, reference }: ReturnType<typeof farmTotals>[number]): number | null => {
          if (main === null) return null;
          if (name === "energy") return (sum += main) * scale;
          if (name === "factor") return summary.installed_mw > 0 ? (100 * main) / summary.installed_mw : null;
          if (name === "loss") return reference ? 100 * (1 - main / reference) : null;
          return main;
        };
        const rows = farmTotals(data).map((row) => ({ time: row.time, main: of(row) }));
        const level = figure.level === null ? [] : [{ y: figure.level, label: f.number(figure.level, figure.digits) }];
        return (
          <TimeChart
            rows={rows}
            series={[{ name: "main", label, color: CHART_COLORS.main }]}
            unit={figure.unit}
            title={label}
            digits={figure.digits}
            height={280}
            yDomain={name === "loss" ? undefined : [0, name === "factor" ? 100 : "auto"]}
            referenceLines={level}
          />
        );
      }}
    </QueryView>
  );
}

export function Kpis({ caseId, summary }: { caseId: string; summary: ResultsSummary }) {
  const t = useT(messages);
  const f = useFormat();
  const energy = summary.energy_mwh;
  const inGwh = energy !== null && Math.abs(energy) >= 10_000;
  const loss = summary.wake_efficiency !== null ? (1 - summary.wake_efficiency) * 100 : null;
  const factor = summary.capacity_factor === null ? null : summary.capacity_factor * 100;
  const figures: Record<Key, Figure> = {
    energy: {
      value: energy === null ? null : inGwh ? energy / 1000 : energy,
      digits: inGwh ? 2 : 0,
      unit: inGwh ? "GWh" : "MWh",
      level: null,
    },
    mean: { value: summary.mean_power_mw, digits: 1, unit: "MW", level: summary.mean_power_mw },
    factor: { value: factor, digits: 1, unit: "%", level: factor },
    loss: { value: loss, digits: 1, unit: "%", level: loss },
    peak: { value: summary.max_power_mw, digits: 1, unit: "MW", level: summary.max_power_mw },
  };
  const shown: Key[] = ["energy", "mean", "factor", summary.has_control ? "loss" : "peak"];
  return (
    <StatGrid cols={{ base: 2, md: 4 }}>
      {shown.map((key, order) => {
        const { value, digits, unit } = figures[key];
        const chart = value !== null && !summary.energy_error;
        return (
          <Stat
            key={key}
            label={t(key)}
            info={t(`${key}Info`)}
            value={value === null ? "–" : f.number(value, digits)}
            unit={value === null ? undefined : unit}
            order={order}
            opens={
              chart
                ? () => (
                    <FigureChart caseId={caseId} summary={summary} name={key} label={t(key)} figure={figures[key]} />
                  )
                : undefined
            }
          />
        );
      })}
    </StatGrid>
  );
}
