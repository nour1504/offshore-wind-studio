/**
 * Energy of each farm, grid cell or turbine over the useful period: one sortable table, the
 * level chosen in an icon bar. The figures per turbine share the power WRF gives per grid cell.
 * A line pressed shows its place on the map (MapPanel): its mark leaves the line and settles there;
 * pressed again, beside, or Escape, it comes back.
 */
import { Box } from "@mantine/core";
import { IconBuildingWindTurbine } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useMemo } from "react";

import { useRunGeometry } from "../../../api/explore";
import { energyApi, type EnergyRow } from "../../../api/results";
import type { FeatureCollection, ResultsSummary } from "../../../api/types";
import { defineMessages, useFormat, useT } from "../../../i18n";
import { type Column, DataTable } from "../../../ui/DataTable";
import { Fold } from "../../../ui/Fold";
import { GlyphGrid, GlyphTurbines } from "../../../ui/icons";
import { ErrorState, QueryView } from "../../../ui/States";
import { ToolBar, ToolChoice } from "../../../ui/ToolBar";
import { domainName } from "../domains/grid";

const messages = defineMessages({
  en: {
    title: "Energy by farm",
    tools: "Level of detail",
    farms: "Farms",
    cells: "Grid cells",
    turbines: "Turbines",
    name: "Name",
    count: "Turbines",
    energy: "Energy (MWh)",
    mean: "Mean (MW)",
    factor: "Capacity factor",
    loss: "Wake losses",
    turbinesInfo: "Per turbine: the power of each grid cell shared between its turbines",
  },
  fr: {
    title: "Énergie par parc",
    tools: "Niveau de détail",
    farms: "Parcs",
    cells: "Mailles",
    turbines: "Éoliennes",
    name: "Nom",
    count: "Éoliennes",
    energy: "Énergie (MWh)",
    mean: "Moyenne (MW)",
    factor: "Facteur de charge",
    loss: "Pertes par sillage",
    turbinesInfo: "Par éolienne : la puissance de chaque maille partagée entre ses éoliennes",
  },
});

export type Level = "farms" | "cells" | "turbines";
const ICONS = { farms: GlyphTurbines, cells: GlyphGrid, turbines: IconBuildingWindTurbine } as const;

/** A line of the table shown on the map: a farm, a cell or a turbine, and the line itself (its mark flies) */
export interface Pick {
  key: string;
  level: Level;
  farm?: string;
  cell?: { i: number; j: number };
  label?: string;
  line: HTMLElement;
}

/** The turbines of a farm in small (lon, lat), at one scale both ways: each dot flies to its turbine. */
function FarmMark({ places }: { places: [number, number][] }) {
  const lat = places.reduce((sum, p) => sum + p[1], 0) / places.length;
  const xs = places.map((p) => p[0] * Math.cos((lat * Math.PI) / 180)),
    ys = places.map((p) => p[1]);
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  if (x1 - x0 <= 0 && y1 - y0 <= 0) return <DotMark />;
  const k = Math.min(18 / Math.max(x1 - x0, 1e-9), 22 / Math.max(y1 - y0, 1e-9));
  const w = (x1 - x0) * k,
    h = (y1 - y0) * k;
  return (
    <svg
      className="ows-pick-mark"
      width={w + 2}
      height={h + 2}
      viewBox={`0 0 ${w + 2} ${h + 2}`}
      fill="currentColor"
      aria-hidden="true"
    >
      {xs.map((x, n) => (
        <circle key={n} cx={(x - x0) * k + 1} cy={(y1 - ys[n]) * k + 1} r={0.9} />
      ))}
    </svg>
  );
}
const CellMark = () => (
  <svg className="ows-pick-mark" width={16} height={16} viewBox="0 0 16 16" aria-hidden="true">
    <rect
      x={2}
      y={2}
      width={12}
      height={12}
      rx={2.5}
      fill="currentColor"
      fillOpacity={0.22}
      stroke="currentColor"
      strokeWidth={1.6}
    />
  </svg>
);
const DotMark = () => (
  <svg className="ows-pick-mark" width={16} height={16} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    <circle cx={8} cy={8} r={3.6} />
  </svg>
);

/** The turbines of each farm (lon, lat) in the run's geometry */
function farmPlaces(geometry: FeatureCollection | undefined): Map<string, [number, number][]> {
  const farms = new Map<string, [number, number][]>();
  for (const feature of geometry?.features ?? []) {
    if (feature.properties.kind !== "turbine" || !feature.properties.farm) continue;
    const list = farms.get(feature.properties.farm) ?? [];
    list.push((feature.geometry as { coordinates: [number, number] }).coordinates);
    farms.set(feature.properties.farm, list);
  }
  return farms;
}

export function BreakdownPanel({
  caseId,
  summary,
  level,
  onLevel,
  pick,
  onPick,
}: {
  caseId: string;
  summary: ResultsSummary;
  level: Level;
  onLevel: (level: Level) => void;
  pick: Pick | null;
  onPick: (pick: Pick | null) => void;
}) {
  const t = useT(messages);
  const f = useFormat();
  // Asked for only when the energy can be computed; otherwise the summary says why
  const unavailable = summary.energy_error;
  const energy = useQuery({
    queryKey: ["energy", caseId, summary.run_id, "auto"],
    queryFn: () => energyApi.summary(caseId, summary.run_id, "auto"),
    enabled: !unavailable,
    retry: false,
    staleTime: Infinity,
  });
  const geometry = useRunGeometry(caseId, summary.run_id).data;
  const places = useMemo(() => farmPlaces(geometry), [geometry]);
  const farmName = (id?: string) => energy.data?.farms.find((farm) => farm.id === id)?.name ?? id ?? "";
  const name = (row: EnergyRow) =>
    level === "cells"
      ? `${domainName((row.domain ?? 1) - 1)} · ${row.i}, ${row.j}`
      : level === "turbines"
        ? `${farmName(row.farm)} · ${row.label ?? row.id}`
        : (row.name ?? row.id ?? "");
  const mark = (row: EnergyRow): ReactNode => {
    const farm = row.id ? places.get(row.id) : undefined;
    return level === "cells" ? <CellMark /> : level === "farms" && farm ? <FarmMark places={farm} /> : <DotMark />;
  };
  const columns: Column<EnergyRow>[] = [
    {
      key: "name",
      header: t("name"),
      render: (r) => (
        <span className="ows-pick-name">
          <span className="ows-pick-well">{mark(r)}</span>
          {name(r)}
        </span>
      ),
      sortValue: name,
    },
    ...(level === "farms"
      ? [
          {
            key: "turbines",
            header: t("count"),
            render: (r: EnergyRow) => f.number(r.turbines, 0),
            sortValue: (r: EnergyRow) => r.turbines,
            align: "right" as const,
          },
        ]
      : []),
    {
      key: "energy_mwh",
      header: t("energy"),
      render: (r) => f.number(r.energy_mwh, 1),
      sortValue: (r) => r.energy_mwh,
      align: "right",
    },
    {
      key: "mean_power_mw",
      header: t("mean"),
      render: (r) => f.number(r.mean_power_mw, 2),
      sortValue: (r) => r.mean_power_mw,
      align: "right",
    },
    {
      key: "capacity_factor",
      header: t("factor"),
      render: (r) => f.percent(r.capacity_factor),
      sortValue: (r) => r.capacity_factor,
      align: "right",
    },
    ...(summary.has_control
      ? [
          {
            key: "loss_pct",
            header: t("loss"),
            render: (r: EnergyRow) =>
              r.loss_pct === null || r.loss_pct === undefined ? "–" : `${f.number(r.loss_pct, 1)} %`,
            sortValue: (r: EnergyRow) => r.loss_pct,
            align: "right" as const,
          },
        ]
      : []),
  ];
  const rowKey = (row: EnergyRow) => `${row.id ?? row.label ?? ""}-${row.domain ?? ""}-${row.i ?? ""}-${row.j ?? ""}`;
  const press = (row: EnergyRow, line: HTMLElement) => {
    const key = rowKey(row);
    if (pick?.key === key) return onPick(null);
    onPick({
      key,
      level,
      line,
      farm: level === "farms" ? row.id : row.farm,
      label: row.label,
      cell: level === "cells" && row.i !== undefined && row.j !== undefined ? { i: row.i, j: row.j } : undefined,
    });
  };
  const tools = (
    <div className="ows-pick-tools">
      <ToolBar label={t("tools")}>
        <ToolChoice
          label={t("tools")}
          value={level}
          onChange={(next) => {
            onPick(null);
            onLevel(next);
          }}
          options={(["farms", "cells", "turbines"] as const).map((value) => ({
            value,
            icon: ICONS[value],
            label: t(value),
            hint: value === "turbines" ? t("turbinesInfo") : undefined,
          }))}
        />
      </ToolBar>
    </div>
  );
  return (
    <Fold lazy title={t("title")} aside={energy.data ? String(energy.data.farms.length) : undefined} actions={tools}>
      {unavailable ? (
        <ErrorState error={new Error(unavailable)} />
      ) : (
        <QueryView query={energy}>
          {(data) => {
            const rows = level === "cells" ? data.cells : level === "turbines" ? data.turbines : data.farms;
            return (
              <Box className="ows-comes ows-pick-table">
                <DataTable
                  columns={columns}
                  rows={rows}
                  rowKey={rowKey}
                  maxHeight={420}
                  caption={t("title")}
                  onRowClick={press}
                  selected={pick?.key ?? null}
                />
              </Box>
            );
          }}
        </QueryView>
      )}
    </Fold>
  );
}
