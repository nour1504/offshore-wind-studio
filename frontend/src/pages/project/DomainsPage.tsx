import { Button, List, Text } from "@mantine/core";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useGeometry, useNamelistSchema } from "../../api/cases";
import type { Case, Issue } from "../../api/types";
import { useLoadedDraft } from "../../app/CaseDraft";
import { sectionMessages } from "../../app/sections";
import { useFormat, useT } from "../../i18n";
import { prefersReducedMotion, whenResting } from "../../motion";
import { Fold } from "../../ui/Fold";
import { GlyphLocate } from "../../ui/icons";
import { FieldLabel } from "../../ui/Inputs";
import { MapChoice } from "../../ui/map/MapChoice";
import { ProjectMap } from "../../ui/map/ProjectMap";
import { Page, type PageAbout } from "../../ui/Page";
import { SceneWaits } from "../../ui/SceneFrame";
import { ErrorState, SEVERITY_ICONS } from "../../ui/States";
import { onEscape } from "../../ui/surfaces";
import { DomainCard } from "./domains/DomainCard";
import { followingTurbines } from "./domains/edit";
import {
  centreInParent,
  centreOuter,
  descendants,
  domainName,
  editGrid,
  gridProblems,
  NEST_MARGIN,
  newNest,
  PLACEABLE,
  placeCentre,
  type Placement,
  timeSteps,
} from "./domains/grid";
import { domainHand } from "./domains/hand";
import { domainMessages } from "./domains/messages";
import { ProjectionRow, projectionToAdjust } from "./domains/ProjectionRow";
import { isTimeStepIssue, TimeStepRow } from "./domains/TimeStep";
import { VerticalLevels } from "./domains/VerticalLevels";

/** The help of the page, opened from its emblem: plain text, then what it writes. */
const ABOUT: PageAbout = {
  fr: {
    text: "Où le calcul a lieu et avec quelle finesse : la place des domaines sur la carte, la projection, la taille des mailles, l'emboîtement, le pas de temps et les niveaux verticaux.",
    writes: [
      {
        file: "namelist.wps",
        group: "&share · &geogrid",
        names:
          "max_dom, map_proj, ref_lat, ref_lon, truelat1, truelat2, stand_lon, dx, dy, e_we, e_sn, parent_id, parent_grid_ratio, i_parent_start, j_parent_start, geog_data_res",
      },
      {
        file: "namelist.input",
        group: "&domains",
        names:
          "max_dom, grid_id, parent_id, e_we, e_sn, e_vert, dx, dy, time_step, parent_grid_ratio, parent_time_step_ratio, i_parent_start, j_parent_start, p_top_requested, eta_levels ou auto_levels_opt, dzbot, dzstretch_s, dzstretch_u, max_dz",
      },
    ],
  },
  en: {
    text: "Where the calculation takes place and how fine it is: the position of the domains on the map, the projection, the grid spacing, the nesting, the time step and the vertical levels.",
    writes: [
      {
        file: "namelist.wps",
        group: "&share · &geogrid",
        names:
          "max_dom, map_proj, ref_lat, ref_lon, truelat1, truelat2, stand_lon, dx, dy, e_we, e_sn, parent_id, parent_grid_ratio, i_parent_start, j_parent_start, geog_data_res",
      },
      {
        file: "namelist.input",
        group: "&domains",
        names:
          "max_dom, grid_id, parent_id, e_we, e_sn, e_vert, dx, dy, time_step, parent_grid_ratio, parent_time_step_ratio, i_parent_start, j_parent_start, p_top_requested, eta_levels or auto_levels_opt, dzbot, dzstretch_s, dzstretch_u, max_dz",
      },
    ],
  },
};

const NO_DOMAINS: number[] = [];
const SERVER_WORDS = ["domain", "grid", "Domain", "nest"];
// Server checks listed at the bottom: the time step has its own row, and the grid spacing in
// rotor diameters belongs with the wind farms
const listedHere = (issue: Issue) =>
  SERVER_WORDS.some((w) => issue.message.includes(w)) && !isTimeStepIssue(issue) && !issue.message.includes("rotor");

/** The module of the 3D view, read once the page rests; its query and its WebGL context exist only while the view is open. */
const readScene = () => import("./domains/LevelsScene");
const SceneControls = lazy(() => readScene().then((module) => ({ default: module.SceneControls })));
/** The place of the view meanwhile: itself, the choices over it and under it */
const SCENE_HEIGHT = "calc(max(380px, 62vh) + 173px)";

function LevelsScene({ draft }: { draft: Case }) {
  const t = useT(domainMessages);
  const [opened, setOpened] = useState(false);
  useEffect(() => whenResting(performance.now(), () => void readScene()), []);
  if (!draft.grid.domains.length) return null;
  return (
    <Fold title={t("scene")} open={opened} onOpenChange={setOpened}>
      {opened && (
        <Suspense fallback={<SceneWaits height={SCENE_HEIGHT} />}>
          <SceneControls draft={draft} />
        </Suspense>
      )}
    </Fold>
  );
}

export default function DomainsPage() {
  const t = useT(domainMessages);
  const ts = useT(sectionMessages);
  const { caseId, draft, update: updateDraft, issues } = useLoadedDraft();
  // Every change made here keeps the wind farm scheme over the turbines
  const update = useCallback((change: (c: Case) => void) => updateDraft(followingTurbines(change)), [updateDraft]);
  const geometry = useGeometry(draft);
  const schema = useNamelistSchema();
  const [target, setTarget] = useState(0);
  const [picking, setPicking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const mapSection = useRef<HTMLDivElement>(null);
  const revealMap = () => {
    setMapOpen(true);
    requestAnimationFrame(() =>
      mapSection.current?.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" }),
    );
  };
  const stopPlacing = () => {
    setPicking(false);
    setNotice(null);
  };
  const startPlacing = (index: number) => {
    setTarget(index);
    setPicking(true);
    setNotice(null);
  };
  useEffect(() => onEscape(stopPlacing), []);

  const grid = draft.grid;
  const count = grid.domains.length;
  const place = Math.min(target, count - 1);
  const drawable = PLACEABLE.includes(grid.projection.map_proj);
  const farmDomains = draft.farm_scheme?.domains ?? NO_DOMAINS;
  const problems = useMemo(() => (count ? gridProblems(grid, farmDomains) : []), [grid, farmDomains, count]);
  const serverIssues = issues.filter(listedHere);
  // A domain changed since its projection was set is said so, beside the button that fits it
  const toFit = useMemo(() => projectionToAdjust(caseId, grid), [caseId, grid]);
  const steps = useMemo(() => timeSteps(grid, draft.namelist_input), [grid, draft.namelist_input]);
  // The domains taken by hand on the map (not while a click places one)
  const f = useFormat();
  const hand = useMemo(
    () =>
      drawable && !picking && count
        ? domainHand(grid, f.number, (next) =>
            update((c) => {
              c.grid = next;
            }),
          )
        : null,
    [grid, drawable, picking, count, f, update],
  );

  const onPick = (lat: number, lon: number) => {
    const next: Case = structuredClone(draft);
    let placed: Placement | null = null;
    if (place === 0) {
      centreOuter(next.grid, lat, lon);
    } else {
      // The nest moves with the nests inside it; the others stay over the same places
      editGrid(
        next.grid,
        (g) => {
          placed = placeCentre(g, place, lat, lon, NEST_MARGIN);
          if (placed && !placed.inside) centreInParent(g, place);
        },
        [place, ...descendants(grid, place)],
      );
    }
    update((c) => {
      c.grid = next.grid;
    });
    const result = placed as Placement | null;
    const name = domainName(place);
    const parent = place > 0 ? domainName(grid.domains[place].parent_id - 1) : "";
    setNotice(
      result && !result.inside
        ? t("outside", { name, parent })
        : result?.clamped
          ? t("clamped", { name, parent })
          : null,
    );
  };

  // A new project has no domain yet: one click on the map, which shows the farms already placed,
  // gives the usual pair, an outer domain and a finer one around it, to adjust on the page
  if (count === 0) {
    const start = (lat: number, lon: number) => {
      update((c) => {
        c.grid.domains = [
          {
            e_we: 100,
            e_sn: 100,
            parent_id: 1,
            parent_grid_ratio: 1,
            i_parent_start: 1,
            j_parent_start: 1,
            geog_data_res: "default",
          },
        ];
        c.grid.domains.push(newNest(c.grid, 0, 3));
        centreOuter(c.grid, lat, lon);
      });
      setMapOpen(true);
    };
    return (
      <Page title={ts("project.domains")} about={ABOUT}>
        <Fold key="first" title={<FieldLabel label={t("firstTitle")} info={t("firstText")} />} lazy>
          <ProjectMap
            geometry={geometry.data}
            farmOrder={draft.farms.map((farm) => farm.id)}
            fit="turbines"
            picking
            onPick={start}
            height="clamp(500px, calc(100dvh - 330px), 1180px)"
            ariaLabel={t("map")}
          />
        </Fold>
      </Page>
    );
  }

  return (
    <Page title={ts("project.domains")} about={ABOUT}>
      <Fold
        ref={mapSection}
        title={t("map")}
        open={mapOpen}
        onOpenChange={(open) => {
          setMapOpen(open);
          if (!open) stopPlacing();
        }}
        early
      >
        {!drawable && (
          <Text size="sm" c="dimmed" mb="sm">
            {t("notDrawable")}
          </Text>
        )}
        {geometry.error && <ErrorState error={geometry.error} onRetry={() => void geometry.refetch()} />}
        <ProjectMap
          geometry={geometry.data}
          farmOrder={draft.farms.map((farm) => farm.id)}
          hand={hand}
          picking={picking}
          onPick={(lat, lon) => onPick(lat, lon)}
          frame={{ target: "domain:1", key: 0 }}
          height="max(520px, calc(100dvh - 610px))"
          early
          ariaLabel={t("map")}
          lead={
            drawable && (
              <MapChoice
                icon={GlyphLocate}
                label={t("place")}
                value={picking ? String(place) : ""}
                onChange={(value) => (picking && Number(value) === place ? stopPlacing() : startPlacing(Number(value)))}
                options={grid.domains.map((_, i) => ({ value: String(i), label: domainName(i) }))}
              />
            )
          }
          foot={
            picking && (
              <div className="ows-map-hint" role="status" data-tone={notice ? "warning" : undefined}>
                <span>{notice ?? t("placing", { name: domainName(place) })}</span>
                <Button size="compact-sm" onClick={stopPlacing}>
                  {t("done")}
                </Button>
              </div>
            )
          }
        />
      </Fold>

      <Fold
        title={t("domains")}
        ownValue
        aside={[
          t("count", { n: count }),
          `${Math.trunc(steps.value)} s`,
          t(`projShort.${grid.projection.map_proj}`),
          toFit && t("toAdjust"),
        ]
          .filter(Boolean)
          .join(" · ")}
      >
        {schema.error && <ErrorState error={schema.error} onRetry={() => void schema.refetch()} />}
        {grid.domains.map((_, index) => (
          <DomainCard
            key={index}
            c={draft}
            index={index}
            update={update}
            problems={problems.filter((p) => p.domain === index)}
            schema={schema.data}
            onPlace={
              drawable
                ? () => {
                    startPlacing(index);
                    revealMap();
                  }
                : undefined
            }
            onAdded={(added) => {
              if (!drawable) return;
              startPlacing(added);
              revealMap();
            }}
          />
        ))}
        <TimeStepRow steps={steps} issues={issues} update={update} />
        <ProjectionRow grid={grid} update={update} toFit={toFit} />
      </Fold>

      <VerticalLevels draft={draft} update={update} />
      <LevelsScene draft={draft} />

      {(problems.length > 0 || serverIssues.length > 0) && (
        <Fold title={t("problems")} value={problems.length + serverIssues.length}>
          <List spacing={6} size="sm">
            {problems.map(({ key, vars, severity }, i) => (
              <List.Item key={`p${i}`} icon={SEVERITY_ICONS[severity]}>
                {t(`problem.${key}`, {
                  ...vars,
                  axis: vars.axis === "we" || vars.axis === "sn" ? t(`axis.${vars.axis}`) : (vars.axis ?? ""),
                })}
              </List.Item>
            ))}
            {serverIssues.map((issue, i) => (
              <List.Item key={`s${i}`} icon={SEVERITY_ICONS[issue.severity]}>
                {issue.message}
              </List.Item>
            ))}
          </List>
        </Fold>
      )}
    </Page>
  );
}
