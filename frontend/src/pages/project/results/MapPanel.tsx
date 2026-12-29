/**
 * The run's fields on the map, frame by frame: field and domain in the map's icon bar, the time and
 * a play button under it. Frames load ahead and playing waits for the next one, for an even pace. A
 * click on the map gives the wind there over the run, under the map. A line of "Energy by farm"
 * pressed opens the map: its mark flies to its place there, which lights up (the cells drawn while
 * the table lists cells).
 */
import { ActionIcon, Box, Group, SegmentedControl, Slider, Stack, Text } from "@mantine/core";
import {
  IconArrowsDiff,
  IconFlag,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconStack2,
  IconTemperature,
  IconWind,
} from "@tabler/icons-react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";

import { useRunGeometry } from "../../../api/explore";
import { fieldPicture, useFieldMeta } from "../../../api/results";
import type { FieldMeta, LatLon, ResultsSummary } from "../../../api/types";
import { useLoadedDraft } from "../../../app/CaseDraft";
import { defineMessages, useFormat, useT } from "../../../i18n";
import { prefersReducedMotion } from "../../../motion";
import { Fold } from "../../../ui/Fold";
import { type Glyph, GlyphBolt } from "../../../ui/icons";
import type { MapView } from "../../../ui/map/page";
import { ProjectMap } from "../../../ui/map/ProjectMap";
import { flyMark } from "../../../ui/Morph";
import { Ruler } from "../../../ui/Ruler";
import { ErrorState, LoadingState } from "../../../ui/States";
import { onEscape, onPressBeside } from "../../../ui/surfaces";
import { ToolChoice } from "../../../ui/ToolBar";
import { domainName } from "../domains/grid";
import { useFarmCells } from "../farms/FarmCells";
import type { Level, Pick } from "./BreakdownPanel";
import { PointSeries } from "./PointSeries";
import { MAP_HEIGHT } from "./shared";

// The map in relief, its module and its WebGL context only once asked for
const SheetView = lazy(() => import("./SheetView").then((module) => ({ default: module.SheetView })));

const messages = defineMessages({
  en: {
    title: "Map",
    field: "Field",
    domain: "Domain",
    view: "View",
    play: "Play",
    pause: "Pause",
    time: "Time",
    fields: {
      hub_wind: "Wind at hub height",
      wake: "Change due to the farms",
      wind10: "Wind at 10 m",
      power: "Turbine power",
      pblh: "Boundary layer height",
      t2: "Temperature at 2 m",
    },
  },
  fr: {
    title: "Carte",
    field: "Champ",
    domain: "Domaine",
    view: "Vue",
    play: "Lire",
    pause: "Pause",
    time: "Instant",
    fields: {
      hub_wind: "Vent à hauteur de moyeu",
      wake: "Effet des parcs sur le vent",
      wind10: "Vent à 10 m",
      power: "Puissance des éoliennes",
      pblh: "Hauteur de couche limite",
      t2: "Température à 2 m",
    },
  },
});

type Field = "hub_wind" | "wake" | "wind10" | "power" | "pblh" | "t2";
const ICONS: Record<Field, Glyph> = {
  hub_wind: IconWind,
  wake: IconArrowsDiff,
  wind10: IconFlag,
  power: GlyphBolt,
  pblh: IconStack2,
  t2: IconTemperature,
};
// Time on each frame while playing (a frame not loaded yet is waited for)
const FRAME_MS = 650;
// A fold opening (ui/Fold.tsx): the mark of a line flies once it is open
const OPENING_MS = 500;

function Legend({ meta, label }: { meta: FieldMeta; label: string }) {
  const f = useFormat();
  const span = Math.abs(meta.vmax - meta.vmin);
  const digits = span < 2 ? 2 : span < 30 ? 1 : 0;
  return (
    <Group
      gap={10}
      wrap="nowrap"
      className="ows-map-legend"
      role="img"
      aria-label={`${label}: ${f.number(meta.vmin, digits)} – ${f.number(meta.vmax, digits)} ${meta.units}`}
    >
      <Text size="sm" className="ows-num">
        {f.number(meta.vmin, digits)}
      </Text>
      <Box
        className="ows-map-legend-bar"
        style={{ background: `linear-gradient(to right, ${meta.colors.join(", ")})` }}
      />
      <Text size="sm" className="ows-num">
        {f.number(meta.vmax, digits)}
      </Text>
      <Text size="sm" fw={600} c="dimmed">
        {meta.units}
      </Text>
    </Group>
  );
}

export function MapPanel({
  caseId,
  summary,
  level,
  pick,
  onPick,
}: {
  caseId: string;
  summary: ResultsSummary;
  level: Level;
  pick: Pick | null;
  onPick: (pick: Pick | null) => void;
}) {
  const t = useT(messages);
  // Opened by hand, or by a line of the table; closed, the line shown goes back
  const [open, setOpen] = useState(false);
  const openedAt = useRef(0);
  if (pick && !open) {
    setOpen(true);
    openedAt.current = performance.now();
  }
  const [domain, setDomain] = useState(summary.farm_domain ?? summary.domains.at(-1) ?? 1);
  const offered = (summary.fields?.[String(domain)] ?? Object.keys(summary.variables)) as Field[];
  const [wanted, setWanted] = useState<Field>("hub_wind");
  const field = offered.includes(wanted) ? wanted : offered[0];
  // In relief, or flat: a line of the table shows its place on the flat map
  const [relief, setRelief] = useState(false);
  if (pick && relief) setRelief(false);

  const tools = (
    <Group gap={10} wrap="nowrap">
      <SegmentedControl
        size="xs"
        aria-label={t("view")}
        value={relief ? "3d" : "2d"}
        onChange={(value) => setRelief(value === "3d")}
        data={[
          { value: "2d", label: "2D" },
          { value: "3d", label: "3D" },
        ]}
      />
      {summary.domains.length > 1 && (
        <SegmentedControl
          size="xs"
          aria-label={t("domain")}
          value={String(domain)}
          onChange={(value) => setDomain(Number(value))}
          data={summary.domains.map((d) => ({ value: String(d), label: domainName(d - 1) }))}
        />
      )}
      <ToolChoice
        label={t("field")}
        value={field}
        onChange={(value) => setWanted(value)}
        options={offered.map((value) => ({ value, icon: ICONS[value], label: t(`fields.${value}`) }))}
      />
    </Group>
  );

  return (
    <Fold
      lazy
      title={t("title")}
      aside={t(`fields.${field}`)}
      actions={tools}
      open={open}
      onOpenChange={(now) => {
        setOpen(now);
        if (now) openedAt.current = performance.now();
        else onPick(null);
      }}
    >
      <MapFrames
        caseId={caseId}
        summary={summary}
        domain={domain}
        field={field}
        relief={relief}
        level={level}
        pick={pick}
        onPick={onPick}
        openedAt={openedAt}
      />
    </Fold>
  );
}

type FramesProps = {
  caseId: string;
  summary: ResultsSummary;
  domain: number;
  field: Field;
  relief: boolean;
  level: Level;
  pick: Pick | null;
  onPick: (pick: Pick | null) => void;
  openedAt: { current: number };
};

/** The map and its frames, created once the section is opened: nothing is fetched before. */
function MapFrames({ caseId, summary, domain, field, relief, level, pick, onPick, openedAt }: FramesProps) {
  const t = useT(messages);
  const f = useFormat();
  const { draft } = useLoadedDraft();
  const shown = useShownLine({ caseId, summary, domain, level, pick, onPick, openedAt });
  const run = summary.run_id;
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [point, setPoint] = useState<LatLon | null>(null);
  const times = summary.times[String(domain)] ?? [];
  const at = Math.min(time, Math.max(0, times.length - 1));
  const timeline = useRef<HTMLDivElement>(null);
  const meta = useFieldMeta(caseId, run, summary.version, field, domain);
  const geometry = useRunGeometry(caseId, run);
  const urls = useMemo(
    () => times.map((_, k) => fieldPicture(caseId, field, domain, k, summary.version, run)),
    [times, caseId, field, domain, summary.version, run],
  );

  // Every frame is fetched ahead (the server keeps them once computed)
  const [loaded, setLoaded] = useState<Set<string>>(new Set());
  useEffect(() => {
    let alive = true;
    const images = urls.map((url) => {
      const image = new Image();
      image.onload = () => {
        if (alive) setLoaded((now) => new Set(now).add(url));
      };
      image.src = url;
      return image;
    });
    return () => {
      alive = false;
      images.forEach((image) => {
        image.onload = null;
      });
    };
  }, [urls]);

  // Playing moves on only once the next frame is there
  useEffect(() => {
    if (!playing || times.length < 2) return;
    const next = (at + 1) % times.length;
    if (!loaded.has(urls[next])) return;
    const id = window.setTimeout(() => setTime(next), FRAME_MS);
    return () => window.clearTimeout(id);
  }, [playing, at, loaded, urls, times.length]);
  useEffect(() => {
    setTime(0);
    setPlaying(false);
    setPoint(null);
  }, [run, domain]);
  const frame = useMemo(() => shown.frame ?? { target: `domain:${domain}`, key: domain }, [shown.frame, domain]);
  // In relief the colours span the values around the farms
  const [range, setRange] = useState<{ vmin: number; vmax: number } | null>(null);

  return (
    <Stack gap="md">
      {relief ? (
        <Box mih={MAP_HEIGHT}>
          <Suspense fallback={<LoadingState rows={6} />}>
            <SheetView
              caseId={caseId}
              run={run}
              version={summary.version}
              field={field}
              domain={domain}
              time={at}
              times={times.length}
              onRange={setRange}
            />
          </Suspense>
        </Box>
      ) : meta.error ? (
        <ErrorState error={meta.error} onRetry={() => void meta.refetch()} />
      ) : (
        <ProjectMap
          geometry={geometry.data}
          farmOrder={draft.farms.map((farm) => farm.id)}
          farms="small"
          height={MAP_HEIGHT}
          ariaLabel={t("title")}
          marker={point}
          onMapClick={(lat, lon) => setPoint({ lat, lon })}
          frame={frame}
          view={shown.view}
          cells={shown.cells}
          cellSize={shown.cellSize}
          litCell={shown.litCell}
          selected={shown.selected}
          overlay={
            meta.data && times.length
              ? { url: meta.data.picture(at), coordinates: meta.data.coordinates, opacity: 0.85 }
              : null
          }
        />
      )}
      <Box ref={timeline}>
        <Group gap="md" wrap="nowrap" className="ows-map-timeline">
          <ActionIcon
            size={34}
            variant="filled"
            aria-label={playing ? t("pause") : t("play")}
            disabled={times.length < 2}
            onClick={() => setPlaying((now) => !now)}
          >
            {playing ? <IconPlayerPauseFilled size={16} /> : <IconPlayerPlayFilled size={16} />}
          </ActionIcon>
          <Slider
            style={{ flex: 1 }}
            min={0}
            max={Math.max(1, times.length - 1)}
            step={1}
            value={at}
            onChange={(value) => {
              setPlaying(false);
              setTime(value);
            }}
            disabled={times.length < 2}
            aria-label={t("time")}
            label={(value) => f.dateTime(times[value])}
          />
          <Text size="sm" fw={600} className="ows-num" style={{ whiteSpace: "nowrap" }}>
            {times[at] ? f.dateTime(times[at]) : "–"}
          </Text>
        </Group>
        {times.length > 1 && <Ruler host={timeline} under=".mantine-Slider-track" at={at / (times.length - 1)} />}
      </Box>
      {meta.data && (
        <Legend
          meta={relief && range ? { ...meta.data, ...range } : meta.data}
          label={t(`fields.${meta.data.field}`)}
        />
      )}
      <PointSeries
        caseId={caseId}
        runId={run}
        version={summary.version}
        domain={domain}
        hubHeight={summary.hub_height_m}
        point={point}
        onPoint={setPoint}
        markTime={times[at] ?? null}
      />
    </Stack>
  );
}

/**
 * The line of the table shown on the map: its mark flies there once the map is open and made, then
 * what it stands for lights up (the turbines, the cell); out of the map's view, the map goes there
 * instead. Pressed again, beside, or Escape, the mark goes back to its line, or away when the line
 * is gone (another level).
 */
function useShownLine({
  caseId,
  summary,
  domain,
  level,
  pick,
  onPick,
  openedAt,
}: Omit<FramesProps, "field" | "relief">) {
  const { draft } = useLoadedDraft();
  const view = useRef<MapView>(null);
  const geometry = useRunGeometry(caseId, summary.run_id).data;
  const grid = useFarmCells(draft, level === "cells").data;
  const [lit, setLit] = useState<Pick | null>(null);
  const [frame, setFrame] = useState<{ target: string; key: number } | null>(null);
  const flight = useRef<ReturnType<typeof flyMark> | null>(null);

  // What a line covers: its turbines (farm, number, place), and the outline of its cell
  const turbines = useMemo(
    () =>
      (geometry?.features ?? [])
        .filter((f) => f.properties.kind === "turbine")
        .map((f) => {
          const [lon, lat] = (f.geometry as { coordinates: [number, number] }).coordinates;
          return {
            farm: f.properties.farm as string,
            number: f.properties.number as number,
            label: f.properties.label as string,
            lat,
            lon,
          };
        }),
    [geometry],
  );
  const cover = (line: Pick) => {
    const at = (c: { i?: number; j?: number }) => c.i === line.cell?.i && c.j === line.cell?.j;
    const cell = line.cell && grid?.geojson.features.find((c) => c.properties.kind === "cell" && at(c.properties));
    const inCell = line.cell ? new Set(grid?.cells.find(at)?.turbines ?? []) : null;
    const chosen = turbines.filter((x) =>
      line.level === "farms"
        ? x.farm === line.farm
        : line.level === "turbines"
          ? x.label === line.label
          : inCell?.has(x.label),
    );
    const outline = cell ? (cell.geometry as { coordinates: [number, number][][] }).coordinates[0].slice(0, 4) : null;
    return { chosen, places: outline ?? chosen.map((x): [number, number] => [x.lon, x.lat]) };
  };

  useEffect(() => {
    const was = flight.current;
    flight.current = null;
    if (was) (was.mark.isConnected ? was.back : was.drop)();
    setLit(null);
    if (!pick || !geometry) return;
    const { places } = cover(pick);
    if (!places.length) return;
    // The map goes to the place (at once when it is being made), then the mark flies there
    const [lon, lat] = places.reduce(
      (sum, p) => [sum[0] + p[0] / places.length, sum[1] + p[1] / places.length],
      [0, 0],
    );
    setFrame({ target: pick.level === "farms" ? `farm:${pick.farm}` : `point:${lat},${lon}`, key: performance.now() });
    let alive = true;
    const fly = () => {
      const map = view.current;
      if (!alive || !map) return;
      const mark = pick.line.querySelector(".ows-pick-mark");
      const at = map.points(places);
      if (!at || !mark?.isConnected) return setLit(pick);
      // Each dot of the mark on its turbine; the square of a cell on the cell
      const xs = at.map((p) => p.x),
        ys = at.map((p) => p.y);
      const box = {
        left: Math.min(...xs),
        top: Math.min(...ys),
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
      };
      const dot = pick.level === "turbines" ? 8 : 6;
      const to =
        pick.level === "cells"
          ? [box]
          : at.map((p) => ({ left: p.x - dot / 2, top: p.y - dot / 2, width: dot, height: dot }));
      // The place brought into view as the mark flies (it flies in the page)
      const top = 24;
      const by =
        box.top < top
          ? box.top - top
          : box.top + box.height > window.innerHeight - 24
            ? box.top + box.height - window.innerHeight + 24
            : 0;
      flight.current = flyMark(mark, to, () => {
        if (alive) setLit(pick);
      });
      if (by) window.scrollBy({ top: by, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    };
    view.current?.whenReady(() =>
      window.setTimeout(
        () => view.current?.whenStill(fly),
        Math.max(0, OPENING_MS - (performance.now() - openedAt.current)),
      ),
    );
    return () => {
      alive = false;
    };
  }, [pick, geometry]);
  // Another domain: the map frames it again
  const framedDomain = useRef(domain);
  if (framedDomain.current !== domain) {
    framedDomain.current = domain;
    setFrame(null);
  }

  // Escape, or a press beside the lines and their level
  useEffect(() => {
    if (!pick) return;
    const close = () => onPick(null);
    const ends = [
      onEscape(close),
      onPressBeside((target) => Boolean(target.closest(".ows-pick-table tbody tr, .ows-pick-tools")), close),
    ];
    return () => ends.forEach((end) => end());
  }, [pick, onPick]);
  // The mark shown leaves with the page
  useEffect(() => () => flight.current?.drop(), []);

  const shown = lit ? cover(lit) : null;
  return {
    view,
    frame,
    cells: level === "cells" ? grid?.geojson : undefined,
    cellSize: level === "cells" ? (grid?.dx_m ?? undefined) : undefined,
    litCell: lit?.cell ?? null,
    selected: shown?.chosen.map(({ farm, number, lat, lon }) => ({ farm, number, lat, lon })),
  };
}
