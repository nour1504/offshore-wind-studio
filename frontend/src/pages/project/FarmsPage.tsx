import { Alert, Button, List } from "@mantine/core";
import { IconTransfer, IconX } from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { useGeometry } from "../../api/cases";
import { useWrfGenericTurbine } from "../../api/turbines";
import type { Farm, FarmAppearance, Turbine } from "../../api/types";
import { useLoadedDraft } from "../../app/CaseDraft";
import { sectionMessages } from "../../app/sections";
import { useFormat, useT } from "../../i18n";
import { prefersReducedMotion } from "../../motion";
import { Fold } from "../../ui/Fold";
import { GlyphGrid, GlyphPlus, GlyphPropeller, GlyphTrash } from "../../ui/icons";
import { Confirm } from "../../ui/Inputs";
import { ProjectMap } from "../../ui/map/ProjectMap";
import { Page, type PageAbout } from "../../ui/Page";
import { ErrorState } from "../../ui/States";
import { onEscape } from "../../ui/surfaces";
import { ToolBar, ToolButton, ToolGroup, ToolMenu, ToolText, ToolToggle } from "../../ui/ToolBar";
import { AddTurbinesWindow } from "./farms/AddTurbines";
import { cellMessages, CellsSummary, mixedCells, useFarmCells } from "./farms/FarmCells";
import { FarmCreate } from "./farms/FarmLook";
import { FarmPanel } from "./farms/FarmPanel";
import { farmMessages } from "./farms/messages";
import {
  farmIssues,
  forMap,
  idFromName,
  localProblems,
  newScheme,
  newTurbine,
  turbineLabel,
  turbineTypes,
  usualType,
} from "./farms/model";
import { SchemeFold } from "./farms/SchemeFold";
import { TurbineList } from "./farms/TurbineList";

/** The help of the page, opened from its emblem: plain text, then what it writes. */
const ABOUT: PageAbout = {
  fr: {
    text: "Où se trouvent les éoliennes de chaque parc, et la façon dont WRF calcule leur sillage : schéma de Fitch ou MAV, et leurs réglages. Les positions vont dans windturbines.txt (windturbines‑ll.txt avec MAV).",
    writes: [
      {
        file: "namelist.input",
        group: "&physics",
        names:
          "windfarm_opt, windfarm_ij, windfarm_tke_factor, windfarm_induction, windfarm_wake_model, windfarm_overlap_method",
      },
    ],
  },
  en: {
    text: "Where the turbines of each farm stand, and how WRF computes their wakes: the Fitch or MAV scheme, and its settings. The positions go into windturbines.txt (windturbines‑ll.txt with MAV).",
    writes: [
      {
        file: "namelist.input",
        group: "&physics",
        names:
          "windfarm_opt, windfarm_ij, windfarm_tke_factor, windfarm_induction, windfarm_wake_model, windfarm_overlap_method",
      },
    ],
  },
};

/** Whether (lon, lat) lies in the outline (ray casting). */
function inside(outline: [number, number][], lon: number, lat: number): boolean {
  let within = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i];
    const [xj, yj] = outline[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) within = !within;
  }
  return within;
}

/**
 * Wind farms: the map with the chosen farm beside it, then its turbines, the cells they share and
 * the farm scheme; every fold closed on arrival.
 */
export default function FarmsPage() {
  const t = useT(farmMessages);
  const ts = useT(sectionMessages);
  const tc = useT(cellMessages);
  const f = useFormat();
  const { caseId, draft, update, issues } = useLoadedDraft();
  const generic = useWrfGenericTurbine();
  const types = useMemo(() => turbineTypes(draft, generic), [draft.turbine_types, draft.farms, generic]);
  const geometry = useGeometry(forMap(draft));
  const [farmId, setFarmId] = useState(draft.farms[0]?.id ?? "");
  // Selected turbines, in any farm: chosen on the map (click, Ctrl+click, lasso) or in the list
  const [picked, setPicked] = useState<{ farm: string; index: number }[]>([]);
  const mapFrame = useRef<HTMLDivElement>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [importing, setImporting] = useState(false);
  const [creating, setCreating] = useState(false);
  const farmCells = useFarmCells(draft);
  const [showCells, setShowCells] = useState(false);
  // What the map frames: every farm at first, then the farm chosen beside the map or in the list
  const [view, setView] = useState({ target: "all", key: 0 });
  const centre = (target: string) => setView((current) => ({ target, key: current.key + 1 }));
  const farm = draft.farms.find((item) => item.id === farmId) ?? draft.farms[0];
  const actualId = farm?.id ?? "";
  // Only turbines that still exist (after an undo or a removal)
  const chosen = picked.filter((p) => (draft.farms.find((item) => item.id === p.farm)?.turbines.length ?? 0) > p.index);
  const chosenFarms = [...new Set(chosen.map((p) => p.farm))];
  const selected = chosen.filter((p) => p.farm === actualId).map((p) => p.index);
  const setSelected = (indices: number[]) =>
    setPicked((now) => [
      ...now.filter((p) => p.farm !== actualId),
      ...indices.map((index) => ({ farm: actualId, index })),
    ]);
  const chosenIn = (id: string) => new Set(chosen.filter((p) => p.farm === id).map((p) => p.index));
  const chosenTurbines = chosen.map((p) => draft.farms.find((item) => item.id === p.farm)!.turbines[p.index]);
  const chosenType =
    chosenTurbines.length && chosenTurbines.every((tb) => tb.type === chosenTurbines[0].type)
      ? String(chosenTurbines[0].type)
      : null;
  const setChosenType = (value: string | null) => {
    if (value)
      update((c) => {
        for (const p of chosen) c.farms.find((item) => item.id === p.farm)!.turbines[p.index].type = Number(value);
      });
  };
  const moveChosen = (target: string | null) => {
    if (!target) return;
    update((c) => {
      const moving: Turbine[] = [];
      for (const item of c.farms) {
        if (item.id === target) continue;
        const out = chosenIn(item.id);
        moving.push(...item.turbines.filter((_, index) => out.has(index)));
        item.turbines = item.turbines.filter((_, index) => !out.has(index));
      }
      c.farms.find((item) => item.id === target)?.turbines.push(...moving);
    });
    setPicked([]);
    setFarmId(target);
  };
  const removeChosen = () => {
    update((c) => {
      for (const item of c.farms) {
        const out = chosenIn(item.id);
        item.turbines = item.turbines.filter((_, index) => !out.has(index));
      }
    });
    setPicked([]);
  };
  useEffect(() => {
    setPicking(false);
    setImporting(false);
  }, [actualId]);
  useEffect(
    () =>
      onEscape(() => {
        setPicking(false);
        setPicked([]);
      }),
    [],
  );
  const editFarm = (change: (item: Farm) => void) =>
    update((c) => {
      const item = c.farms.find((entry) => entry.id === actualId);
      if (item) change(item);
    });
  const placeTurbine = (lat: number, lon: number) =>
    editFarm((item) => {
      item.turbines.push(newTurbine(lat, lon, usualType(item, types)));
    });
  const addFarm = (name: string, appearance: FarmAppearance) => {
    const id = idFromName(
      name,
      draft.farms.map((item) => item.id),
    );
    update((c) => {
      c.farms.push({ id, name, appearance, enabled: true, properties: {}, turbines: [] });
      if (!c.farm_scheme && c.grid.domains.length) c.farm_scheme = newScheme("fitch", c, null);
    });
    setFarmId(id);
    setCreating(false);
  };
  const choose = (id: string) => {
    setFarmId(id);
    if (draft.farms.find((item) => item.id === id)?.turbines.length) centre(`farm:${id}`);
  };
  const typeOptions = [...types.values()].map((type) => ({
    value: String(type.number),
    label: type.known ? `${type.number} · ${type.name}` : t("turbines.typeUndefined", { n: type.number }),
  }));
  const checks = farmIssues(issues);
  const problems: ReturnType<typeof localProblems> = localProblems(draft).filter(
    (problem) => problem.kind !== "emptyFarm",
  );
  const untyped = !Object.keys(draft.turbine_types).length && !draft.farms.some((item) => item.turbines.length);
  const replaceTurbines = (turbines: Turbine[], replace: boolean) => {
    editFarm((item) => {
      item.turbines = replace ? turbines : [...item.turbines, ...turbines];
    });
    setSelected([]);
    setImporting(false);
  };
  const locate = (index: number) => {
    const tb = farm?.turbines[index];
    if (!tb) return;
    setPicked([{ farm: actualId, index }]);
    centre(`point:${tb.lat},${tb.lon}`);
    // The list sits under the map: the map opens and comes back into view
    const opening = !mapOpen;
    setMapOpen(true);
    window.setTimeout(
      () =>
        mapFrame.current?.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" }),
      opening ? 520 : 0,
    );
  };

  return (
    <Page
      title={ts("project.farms")}
      about={ABOUT}
      actions={
        <Button leftSection={<GlyphPlus size={17} stroke={2} />} onClick={() => setCreating(true)}>
          {t("page.newFarm")}
        </Button>
      }
    >
      {(problems.length > 0 || checks.some((item) => item.severity === "error")) && (
        <Alert color="orange" title={t("checks.title")}>
          <List size="sm">
            {problems.map((problem, index) => (
              <List.Item key={index}>
                {problem.kind === "emptyFarm"
                  ? t("checks.emptyFarm", { name: problem.farm.name })
                  : problem.kind === "badId"
                    ? t("checks.badId", { name: problem.farm.name, id: problem.farm.id })
                    : problem.kind === "duplicateId"
                      ? t("checks.duplicateId", { id: problem.id })
                      : problem.kind === "noName"
                        ? t("checks.noName", { id: problem.farm.id })
                        : t("checks.noDomain")}
              </List.Item>
            ))}
            {checks.map((issue, index) => (
              <List.Item key={`server-${index}`}>{issue.message}</List.Item>
            ))}
          </List>
        </Alert>
      )}
      <Fold
        title={t("map.title")}
        open={mapOpen}
        onOpenChange={(open) => {
          setMapOpen(open);
          if (!open) setPicking(false);
        }}
        early
      >
        <div className="ows-farms-workspace">
          <div ref={mapFrame} className="ows-farms-map">
            {geometry.error && <ErrorState error={geometry.error} onRetry={() => void geometry.refetch()} />}
            <ProjectMap
              geometry={geometry.data}
              farmOrder={draft.farms.map((item) => item.id)}
              onFarmClick={(id) => {
                setFarmId(id);
                centre(`farm:${id}`);
              }}
              height="100%"
              early
              fit="turbines"
              frame={view}
              picking={picking}
              onPick={placeTurbine}
              selected={chosen.map((p, n) => ({
                farm: p.farm,
                number: p.index + 1,
                lat: chosenTurbines[n].lat,
                lon: chosenTurbines[n].lon,
              }))}
              onMapClick={() => setPicked([])}
              onTurbineClick={(props, adding) => {
                const item = draft.farms.find((entry) => entry.id === props.farm);
                if (!item) return;
                const index =
                  props.number !== undefined
                    ? props.number - 1
                    : item.turbines.findIndex((_, i) => turbineLabel(item, i) === props.label);
                if (index < 0 || index >= item.turbines.length) return;
                setFarmId(item.id);
                const one = { farm: item.id, index };
                const has = chosen.some((p) => p.farm === one.farm && p.index === one.index);
                setPicked(
                  adding
                    ? has
                      ? chosen.filter((p) => !(p.farm === one.farm && p.index === one.index))
                      : [...chosen, one]
                    : [one],
                );
              }}
              cells={showCells ? farmCells.data?.geojson : mixedCells(farmCells.data?.geojson)}
              litFarm={showCells ? farm?.id : null}
              cellSize={farmCells.data?.dx_m ?? undefined}
              ariaLabel={t("map.label")}
              onLasso={(outline, adding) => {
                // Every turbine inside the outline, whatever its farm
                const caught = draft.farms.flatMap((item) =>
                  item.turbines.flatMap((tb, index) =>
                    inside(outline, tb.lon, tb.lat) ? [{ farm: item.id, index }] : [],
                  ),
                );
                const fresh = caught.filter((p) => !chosen.some((q) => q.farm === p.farm && q.index === p.index));
                setPicked(adding ? [...chosen, ...fresh] : caught);
                if (caught.length && !adding) setFarmId(caught[0].farm);
              }}
              extraTools={<ToolToggle icon={GlyphGrid} label={tc("grid")} active={showCells} onChange={setShowCells} />}
              foot={
                <>
                  {picking && farm && (
                    <div className="ows-map-hint" role="status">
                      <span>{t("page.placing")}</span>
                    </div>
                  )}
                  {chosen.length > 0 && (
                    <ToolBar label={t("turbines.selected", { n: chosen.length })}>
                      <ToolText
                        className="ows-selection-count"
                        label={
                          chosenFarms.length > 1
                            ? `${t("turbines.selected", { n: chosen.length })} · ${t("turbines.selectedFarms", { n: chosenFarms.length })}`
                            : t("turbines.selected", { n: chosen.length })
                        }
                      >
                        {f.number(chosen.length, 0)}
                      </ToolText>
                      <ToolGroup>
                        <ToolMenu
                          icon={GlyphPropeller}
                          label={t("turbines.setType")}
                          value={chosenType}
                          options={typeOptions}
                          onChange={setChosenType}
                        />
                        {draft.farms.length > 1 && (
                          <ToolMenu
                            icon={IconTransfer}
                            label={t("turbines.moveTo")}
                            options={draft.farms
                              .filter((item) => !(chosenFarms.length === 1 && chosenFarms[0] === item.id))
                              .map((item) => ({ value: item.id, label: item.name }))}
                            onChange={moveChosen}
                          />
                        )}
                        <Confirm
                          color="red"
                          title={t("turbines.removeTitle", { n: chosen.length })}
                          text={t("turbines.removeText", {
                            name: chosenFarms
                              .map((id) => draft.farms.find((item) => item.id === id)?.name ?? id)
                              .join(", "),
                          })}
                          onConfirm={removeChosen}
                        >
                          {(open) => (
                            <ToolButton icon={GlyphTrash} label={t("turbines.removeSelected")} danger onClick={open} />
                          )}
                        </Confirm>
                      </ToolGroup>
                      <ToolButton
                        icon={IconX}
                        label={t("turbines.deselect")}
                        hint={t("turbines.deselectHint")}
                        onClick={() => setPicked([])}
                      />
                    </ToolBar>
                  )}
                </>
              }
            />
          </div>
          <FarmPanel
            caseId={caseId}
            draft={draft}
            farm={farm}
            types={types}
            untyped={untyped}
            picking={picking}
            onPicking={(on) => {
              setPicking(on);
              if (on) setPicked([]);
            }}
            onImport={() => {
              setPicking(false);
              setImporting(true);
            }}
            onChoose={choose}
            update={update}
          />
        </div>
      </Fold>
      {farm && (
        <TurbineList
          farm={farm}
          types={types}
          typeOptions={typeOptions}
          selected={selected}
          onSelect={setSelected}
          onLocate={locate}
          onEdit={(index, change) => editFarm((item) => change(item.turbines[index]))}
        />
      )}
      {farmCells.data && <CellsSummary cells={farmCells.data.cells} domain={farmCells.data.domain} />}
      {draft.grid.domains.length > 0 && <SchemeFold draft={draft} types={types} update={update} />}
      {farm && (
        <AddTurbinesWindow
          opened={importing}
          onClose={() => setImporting(false)}
          draft={draft}
          farm={farm}
          info={types}
          geometry={geometry.data}
          onApply={replaceTurbines}
        />
      )}
      {creating && (
        <FarmCreate
          opened
          index={draft.farms.length}
          defaultName={`${t("page.farm")} ${draft.farms.length + 1}`}
          onClose={() => setCreating(false)}
          onCreate={addFarm}
        />
      )}
    </Page>
  );
}
