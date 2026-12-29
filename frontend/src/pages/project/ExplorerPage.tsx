/**
 * Any WRF variable of the run, in three folds: all the variables, to choose one; its map, with its domain, its
 * height, the run with or without turbines and its time; its series at a point (a map click, a turbine or a tslist
 * point), at the same height and in the same run. The map reads the wrfout files; the series' source is written
 * under it.
 */
import { Box, Group, SegmentedControl, Slider, Stack, Text } from "@mantine/core";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";

import { exploreApi, type SeriesData, type SeriesRef, useRunGeometry } from "../../api/explore";
import type { LatLon, ResultsSummary } from "../../api/types";
import { useLoadedDraft } from "../../app/CaseDraft";
import { sectionMessages } from "../../app/sections";
import { defineMessages, useFormat, useT } from "../../i18n";
import { useRested } from "../../motion";
import { CHART_COLORS } from "../../ui/chart";
import { ToolField, ToolRow, ToolSelect } from "../../ui/ChoiceBar";
import { ChoiceFold } from "../../ui/Choices";
import { Fold } from "../../ui/Fold";
import { GlyphTable } from "../../ui/icons";
import { ProjectMap } from "../../ui/map/ProjectMap";
import { Page, type PageAbout } from "../../ui/Page";
import { Ruler } from "../../ui/Ruler";
import { ErrorState, LoadingState } from "../../ui/States";
import { Info } from "../../ui/Term";
import { ToolBar, ToolLink } from "../../ui/ToolBar";
import { domainName } from "./domains/grid";
import { isQuantity, prettyUnit, quantityAbout, quantityNames } from "./explorer/quantities";
import { usePlaces, useVariables } from "./explorer/readings";
import { exportHref } from "./export/link";
import { isQuantityKey } from "./export/messages";
import { ResultBar, ResultContext } from "./results/ResultContext";
import { sharedMessages } from "./results/shared";
import { SourceLine } from "./results/SourceLine";
import { TimeChart } from "./results/TimeChart";

/** The help of the page, opened from its emblem: plain text, then what it writes. */
const ABOUT: PageAbout = {
  fr: {
    text: "Toutes les variables des sorties de WRF, en carte à une hauteur et un instant choisis, ou en courbe dans le temps en un point. La carte lit les wrfout, la courbe d'une éolienne ou d'un point suivi lit les séries tslist quand il y en a. Elle ne change aucune variable de namelist.",
  },
  en: {
    text: "Every variable of the WRF outputs, as a map at a chosen height and time, or as a curve over time at a point. The map reads the wrfout files, the curve at a turbine or a tracked point reads the tslist series when there are some. It changes no namelist variable.",
  },
};

const messages = defineMessages({
  en: {
    variable: "Variable",
    derived: "Wind and turbulence",
    raw: "WRF variables",
    domain: "Domain",
    height: "Height",
    run: "Run",
    point: "Point",
    onMap: "On the map",
    map: "Map",
    series: "At the point",
    export: "Export",
    time: "Time",
    noPoint: "Click the map",
    mapSource: "Map: history files (wrfout).",
  },
  fr: {
    variable: "Variable",
    derived: "Vent et turbulence",
    raw: "Variables de WRF",
    domain: "Domaine",
    height: "Hauteur",
    run: "Calcul",
    point: "Point",
    onMap: "Sur la carte",
    map: "Carte",
    series: "Au point",
    export: "Exporter",
    time: "Instant",
    noPoint: "Clic sur la carte",
    mapSource: "Carte : fichiers d'historique (wrfout).",
  },
});

/** The Exporter tab with the series shown: the tslist fold when it was read there, else wrfout. */
function seriesExport(caseId: string, run: string, ref: SeriesRef, shown: SeriesData | undefined): string {
  if (shown?.meta.source === "tslist" && ref.location && isQuantityKey(ref.variable)) {
    return exportHref(caseId, run, {
      panel: "tslist",
      points: [ref.location],
      quantities: [ref.variable],
      average: Number(shown.meta.averaging_s ?? 600),
      heights: ref.height_m ? [ref.height_m] : undefined,
    });
  }
  return exportHref(caseId, run, {
    panel: "wrfout",
    variable: ref.variable,
    domain: ref.domain,
    height: ref.height_m,
    stage: ref.stage,
    location: ref.location,
    lat: ref.lat,
    lon: ref.lon,
  });
}

/** WRF writes many of its descriptions in capitals: "SFC PRESSURE" is read "Sfc pressure". */
function sentence(text: string | undefined): string {
  const said = (text ?? "").trim();
  return said
    ? said[0].toUpperCase() + (said === said.toUpperCase() ? said.slice(1).toLowerCase() : said.slice(1))
    : "";
}

function Explorer({ summary }: { summary: ResultsSummary }) {
  const { caseId, draft } = useLoadedDraft();
  const t = useT(messages);
  const tq = useT(quantityNames);
  const ta = useT(quantityAbout);
  const ts = useT(sharedMessages);
  const f = useFormat();
  const run = summary.run_id;
  const name = (key: string, fallback?: unknown) => (isQuantity(key) ? tq(key) : String(fallback ?? key));
  const [variable, setVariable] = useState("wind_speed");
  const [domain, setDomain] = useState(summary.farm_domain ?? summary.domains.at(-1) ?? 1);
  const [height, setHeight] = useState<number | null>(summary.hub_height_m);
  const [stage, setStage] = useState<"main" | "control">("main");
  // The point read first is the first turbine, as in the analyses; null until one is chosen
  const [chosen, setLocation] = useState<string | null>(null);
  const [point, setPoint] = useState<LatLon | null>(null);
  const [time, setTime] = useState(0);
  const [mapOpen, setMapOpen] = useState(false),
    [pointOpen, setPointOpen] = useState(false);
  // The map is read as it opens, or before, once the page rests
  const mapWanted = useRested(mapOpen);

  // Whether a quantity is read at a height is known before anything is asked
  const { variables, diagnostics, derived, raw, diagnostic, written, needsHeight, times } = useVariables(
    caseId,
    run,
    domain,
    stage,
    variable,
  );
  const fiche = useQuery({
    queryKey: ["fiche", variable],
    queryFn: () => exploreApi.fiche(variable),
    retry: false,
    staleTime: Infinity,
  });
  const geometry = useRunGeometry(caseId, run);

  const label = name(variable, diagnostic?.label);
  const about = isQuantity(variable)
    ? ta(variable)
    : ((fiche.data?.canonical as { description?: string } | undefined)?.description ??
      written?.description ??
      diagnostic?.method);
  const description = about ? `${about} ${t("mapSource")}` : undefined;

  const index = Math.min(time, Math.max(0, times.length - 1));
  const timeline = useRef<HTMLDivElement>(null);
  const mapQuery = { variable, domain, time: index, height: needsHeight ? (height ?? undefined) : undefined, stage };
  const map = useQuery({
    queryKey: ["explore-map", caseId, run, mapQuery],
    enabled: mapWanted && times.length > 0 && !variables.isPlaceholderData && !diagnostics.isPending,
    retry: false,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const read = await exploreApi.map(caseId, run, mapQuery);
      return { ...read, url: exploreApi.mapUrl(caseId, run, { ...mapQuery, vmin: read.vmin, vmax: read.vmax }) };
    },
  });
  // Nothing in a domain without outputs
  const picture = times.length ? map.data : undefined;
  const failed = variables.error ?? map.error;

  const locations = usePlaces(draft);
  const location = chosen ?? locations[0]?.value ?? "";
  const ref: SeriesRef = {
    // A turbine or a tslist point is read in the innermost domain holding it, whatever the map
    // shows, as 10-minute means of every model step
    kind: "run",
    case_id: caseId,
    run_id: run,
    variable,
    domain: location ? undefined : domain,
    stage,
    reader: "",
    options: location ? { averaging_s: 600 } : undefined,
    height_m: needsHeight ? height : null,
    location: location || undefined,
    lat: location ? null : (point?.lat ?? null),
    lon: location ? null : (point?.lon ?? null),
  };
  const hasPoint = Boolean(location || point),
    pointWanted = useRested(pointOpen);
  const series = useQuery({
    queryKey: ["explore-series", ref],
    queryFn: () => exploreApi.series([ref]),
    enabled: hasPoint && pointWanted && !diagnostics.isPending,
    retry: false,
    staleTime: Infinity,
  });
  const charts = useMemo(
    () => series.data?.series.map((s) => ({ s, rows: s.times.map((when, k) => ({ time: when, value: s.values[k] })) })),
    [series.data],
  );
  const lines = useMemo(() => [{ name: "value", label, color: CHART_COLORS.main }], [label]);
  const shown = series.data?.series[0];

  const span = picture ? Math.abs(picture.vmax - picture.vmin) : 0;
  const digits = span < 2 ? 2 : span < 30 ? 1 : 0;
  const unitOf = (unit: string | undefined) => prettyUnit(unit === "–" ? "" : unit);
  const items = useMemo(
    () => [
      ...derived.map((d) => ({
        key: d.key,
        name: name(d.key, d.label),
        aside: unitOf(d.unit),
        words: `${name(d.key, d.label)} ${d.key} ${unitOf(d.unit)}`,
        group: t("derived"),
      })),
      ...raw.map((v) => ({
        key: v.name,
        name: v.name,
        detail: sentence(v.description),
        aside: unitOf(v.units),
        words: `${v.name} ${v.description} ${unitOf(v.units)}`,
        group: t("raw"),
      })),
      // The answers of the server and the language are all these lines are made of
    ],
    [diagnostics.data, variables.data, domain, t, tq],
  );
  const heightText = needsHeight && height !== null ? `${f.number(height, Number.isInteger(height) ? 0 : 1)} m` : null;
  const place = location
    ? locations.find((l) => l.value === location)?.label
    : point
      ? f.numbers([point.lat, point.lon], 3)
      : undefined;
  const choose = (at: { location?: string; point?: LatLon }) => {
    setLocation(at.location ?? "");
    setPoint(at.point ?? null);
  };

  // The height and the run, those of the map and of the series
  const look = (
    <>
      {needsHeight && (
        <ToolField
          name={t("height")}
          suffix=" m"
          min={0}
          value={height}
          onValue={setHeight}
          onClear={() => setHeight(null)}
        />
      )}
      {summary.has_control && (
        <SegmentedControl
          aria-label={t("run")}
          value={stage}
          onChange={(value) => setStage(value)}
          data={[
            { value: "main", label: ts("withFarm") },
            { value: "control", label: ts("withoutFarm") },
          ]}
        />
      )}
    </>
  );

  const legend = picture && (
    <Group gap={10} wrap="nowrap" className="ows-map-legend">
      <Text size="sm" className="ows-num">
        {f.number(picture.vmin, digits)}
      </Text>
      <div
        className="ows-map-legend-bar"
        style={{ background: `linear-gradient(to right, ${picture.colors.join(", ")})` }}
      />
      <Text size="sm" className="ows-num">
        {f.number(picture.vmax, digits)}
      </Text>
      <Text size="sm" fw={600} c="dimmed">
        {prettyUnit(picture.unit)}
      </Text>
      {description && <Info label={description} />}
    </Group>
  );
  const domains = summary.domains.length > 1 && (
    <SegmentedControl
      aria-label={t("domain")}
      value={String(domain)}
      onChange={(value) => {
        setDomain(Number(value));
        setTime(0);
      }}
      data={summary.domains.map((d) => ({ value: String(d), label: domainName(d - 1) }))}
    />
  );
  const mapBody = (
    <>
      {failed && <ErrorState error={failed} />}
      <ProjectMap
        geometry={geometry.data}
        farmOrder={draft.farms.map((farm) => farm.id)}
        farms="small"
        height="max(420px, calc(100dvh - 380px))"
        ariaLabel={t("map")}
        frame={{ target: `domain:${domain}`, key: domain }}
        onMapClick={(lat, lon) => {
          choose({ point: { lat, lon } });
          setPointOpen(true);
        }}
        onTurbineClick={({ farm, number }) => {
          const at = locations.find((l) => l.turbine === `${farm}:${number}`);
          if (at) {
            choose({ location: at.value });
            setPointOpen(true);
          }
        }}
        marker={!location && point ? point : null}
        overlay={picture ? { url: picture.url, coordinates: picture.coordinates, opacity: 0.85 } : null}
      />
      <Box ref={timeline}>
        <Group gap="md" wrap="nowrap">
          <Slider
            style={{ flex: 1 }}
            min={0}
            max={Math.max(1, times.length - 1)}
            value={index}
            onChange={setTime}
            disabled={times.length < 2}
            step={1}
            aria-label={t("time")}
            label={(value) => f.dateTime(times[value])}
          />
          <Text size="sm" fw={600} className="ows-num" style={{ whiteSpace: "nowrap" }}>
            {times[index] ? f.dateTime(times[index]) : "–"}
          </Text>
        </Group>
        {times.length > 1 && <Ruler host={timeline} under=".mantine-Slider-track" at={index / (times.length - 1)} />}
      </Box>
    </>
  );
  const pointBody = (
    <Stack gap="md">
      <ToolRow
        end={
          shown && (
            <ToolBar label={t("series")}>
              <ToolLink icon={GlyphTable} label={t("export")} href={seriesExport(caseId, run, ref, shown)} />
            </ToolBar>
          )
        }
      >
        <ToolSelect
          name={t("point")}
          searchable
          placeholder={t("noPoint")}
          value={location || (point ? "__map" : null)}
          onChange={(value) => {
            if (value !== "__map") choose({ location: value ?? "" });
          }}
          data={[
            ...(point && !location
              ? [{ value: "__map", label: `${t("onMap")} · ${f.numbers([point.lat, point.lon], 3)}` }]
              : []),
            ...locations,
          ]}
        />
        {look}
      </ToolRow>
      {hasPoint &&
        (series.isLoading ? (
          <LoadingState rows={4} />
        ) : series.error ? (
          <ErrorState error={series.error} />
        ) : (
          charts?.map(({ s, rows }, k) => (
            <Stack key={k} gap={6}>
              <TimeChart
                title={label}
                unit={prettyUnit(s.meta.unit)}
                dotsOnly={variable === "wind_direction"}
                height={320}
                rows={rows}
                series={lines}
                markTime={times[index] ?? null}
              />
              <SourceLine
                source={s.meta.source === "tslist" ? "tslist" : "wrfout"}
                seconds={
                  s.meta.source === "tslist" ? Number(s.meta.averaging_s ?? 0) : Number(s.meta.frequency_s ?? 0) || null
                }
                method={s.meta.method}
              />
            </Stack>
          ))
        ))}
    </Stack>
  );

  return (
    <>
      <ResultBar summary={summary} />
      <ChoiceFold
        title={t("variable")}
        items={items}
        value={variable}
        onChange={setVariable}
        width={290}
        aside={unitOf(diagnostic?.unit ?? written?.units)}
      />
      <Fold
        early
        title={t("map")}
        open={mapOpen}
        onOpenChange={setMapOpen}
        aside={
          [stage === "control" ? ts("withoutFarm") : null, heightText, times[index] ? f.dateTime(times[index]) : null]
            .filter(Boolean)
            .join(" · ") || undefined
        }
      >
        <Stack gap="md">
          <ToolRow end={legend}>
            {look}
            {domains}
          </ToolRow>
          {mapBody}
        </Stack>
      </Fold>
      <Fold title={t("series")} open={pointOpen} onOpenChange={setPointOpen} aside={place ?? t("noPoint")}>
        {pointBody}
      </Fold>
    </>
  );
}

export default function ExplorerPage() {
  const t = useT(sectionMessages);
  return (
    <Page title={t("project.explorer")} about={ABOUT}>
      <ResultContext>{(summary) => <Explorer key={summary.run_id} summary={summary} />}</ResultContext>
    </Page>
  );
}
