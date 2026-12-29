import { Button, Select, SimpleGrid } from "@mantine/core";

import type { Case, Grid, MapProj } from "../../../api/types";
import { useT } from "../../../i18n";
import { Spec } from "../../../ui/Fold";
import { GlyphWorld } from "../../../ui/icons";
import { FieldLabel, NumberField } from "../../../ui/Inputs";
import { DOMAIN_COLUMNS, editGrid, projectionToFit, suggestedProjection } from "./grid";
import { domainMessages } from "./messages";

/** Where the browser keeps, for each project, the outer domain its projection was set for */
const KEY = "ows-projection-set-for:";
/** The same answers when the storage is not available */
const memory = new Map<string, string>();

const outer = (grid: Grid) =>
  [grid.dx, grid.domains[0]?.e_we, grid.domains[0]?.e_sn, grid.projection.ref_lat, grid.projection.ref_lon].join(" ");
const parameters = ({ projection: p }: Grid) => [p.map_proj, p.truelat1, p.truelat2, p.stand_lon].join(" ");

function kept(caseId: string): { outer: string; parameters: string } | null {
  try {
    return JSON.parse(localStorage.getItem(KEY + caseId) ?? memory.get(caseId) ?? "null");
  } catch {
    return null;
  }
}

function keep(caseId: string, value: { outer: string; parameters: string }): void {
  const text = JSON.stringify(value);
  memory.set(caseId, text);
  try {
    localStorage.setItem(KEY + caseId, text);
  } catch {
    // Storage refused: the memory of this session answers
  }
}

/** Whether the projection of a project is to adjust: the outer domain changed (size, grid spacing, centre) since the
    parameters of the projection were last set, and they are no longer those fitted to it. Parameters typed on purpose are
    not flagged as long as the domain stays what it was, and the flag stays after a save until they are set again. */
export function projectionToAdjust(caseId: string, grid: Grid): boolean {
  if (!grid.domains.length) return false;
  const now = { outer: outer(grid), parameters: parameters(grid) };
  const before = kept(caseId);
  // Seen for the first time, or parameters just set: they stand for the domain as it is
  if (before?.parameters !== now.parameters) {
    keep(caseId, now);
    return false;
  }
  return before.outer !== now.outer && projectionToFit(grid);
}

const PROJECTIONS: MapProj[] = ["lambert", "mercator", "polar", "lat-lon"];
/** What each projection uses; the three fields stay in their place, the others are off */
const USES = {
  truelat1: ["lambert", "mercator", "polar"],
  truelat2: ["lambert"],
  stand_lon: ["lambert", "polar"],
} as const;

/** The projection that the domains share, laid out as they are: what it is on the left, its settings on the right. */
export function ProjectionRow({
  grid,
  update,
  toFit,
}: {
  grid: Grid;
  update: (change: (c: Case) => void) => void;
  toFit: boolean;
}) {
  const t = useT(domainMessages);
  const { projection } = grid;
  return (
    <Spec
      label={<span className="ows-domain-name">{t("projection")}</span>}
      value={t(`projShort.${projection.map_proj}`)}
      tools={
        <Button
          fullWidth
          variant={toFit ? "filled" : "default"}
          leftSection={<GlyphWorld size={16} />}
          title={t("suggestInfo")}
          onClick={() => update((c) => editGrid(c.grid, (g) => Object.assign(g.projection, suggestedProjection(g))))}
        >
          {t("suggest")}
        </Button>
      }
    >
      <SimpleGrid cols={DOMAIN_COLUMNS} spacing="md" verticalSpacing="lg">
        <Select
          label={<FieldLabel label={t("mapProj")} info={t("mapProjInfo")} />}
          data={PROJECTIONS.map((p) => ({ value: p, label: t(p === "lat-lon" ? "latlon" : p) }))}
          value={projection.map_proj}
          allowDeselect={false}
          onChange={(v) =>
            v &&
            update((c) => {
              c.grid.projection.map_proj = v;
              Object.assign(c.grid.projection, suggestedProjection(c.grid));
            })
          }
        />
        {(["truelat1", "truelat2", "stand_lon"] as const).map((key) => {
          const used = (USES[key] as readonly MapProj[]).includes(projection.map_proj),
            far = key === "stand_lon" ? 180 : 90;
          return (
            <NumberField
              key={key}
              label={t(key === "stand_lon" ? "standLon" : key)}
              info={t(key === "stand_lon" ? "standLonInfo" : "truelatInfo")}
              unit="°"
              min={-far}
              max={far}
              decimalScale={2}
              commitOnBlur
              disabled={!used}
              placeholder="–"
              value={used ? projection[key] : null}
              onValue={(v) =>
                update((c) =>
                  editGrid(c.grid, (g) => {
                    g.projection[key] = v;
                  }),
                )
              }
              onClear={() =>
                update((c) =>
                  editGrid(c.grid, (g) => {
                    g.projection[key] = null;
                  }),
                )
              }
            />
          );
        })}
      </SimpleGrid>
    </Spec>
  );
}
