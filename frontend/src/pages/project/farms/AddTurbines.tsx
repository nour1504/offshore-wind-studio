/**
 * The window that adds turbines to a farm. On the left, their coordinates (pasted, typed or read
 * from a file, in the system chosen: core/windfarm/coordinates.py) or a grid (rows around a centre,
 * or filling an outline read from a file: core/geo.py, turbine_layout); on the right, the map with
 * the turbines already there in grey and those added in the mark of the farm.
 */
import { Button, SegmentedControl, Select, Text, TextInput } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { IconAlertTriangle, IconFileUpload, IconVector } from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  type GeoLayoutRequest,
  type ImportedPolygon,
  useGeoImport,
  useGeoLayout,
  useParseCoordinates,
} from "../../../api/turbines";
import type { Case, CoordinateOptions, Farm, FeatureCollection, LatLon, Turbine } from "../../../api/types";
import { defineMessages, useFormat, useLang, useT } from "../../../i18n";
import { common } from "../../../i18n/common";
import { FolderExplorer } from "../../../ui/FolderExplorer";
import { GlyphLocate } from "../../../ui/icons";
import { Confirm, FieldLabel, NumberField } from "../../../ui/Inputs";
import { farmAppearance } from "../../../ui/map/farms";
import { FarmSymbolMark } from "../../../ui/map/FarmSymbolMark";
import { ProjectMap } from "../../../ui/map/ProjectMap";
import { Window } from "../../../ui/Window";
import { CoordinateSheet, readRow, type SheetRow } from "./CoordinateSheet";
import { gridLayout, innermostCentre, newTurbine, powerDigits, type TypeInfo, usualType } from "./model";

/** The files an outline is read from, the same names in every language. */
const OUTLINE_FORMATS = "KML, GeoJSON, Shapefile";

const messages = defineMessages({
  en: {
    title: "Add turbines",
    modes: { coords: "Coordinates", grid: "Grid" },
    type: "Type",
    unknown: "{n} · not defined",
    system: "System",
    systems: {
      auto: "Detect",
      latlon: "Latitude, longitude",
      lonlat: "Longitude, latitude",
      utm: "UTM",
      other: "Other (code)",
    },
    zone: "Zone",
    code: "Code",
    easting: "East (m)",
    northing: "North (m)",
    empty: "Paste your coordinates (Ctrl V) or open a file.",
    openFile: "Open a file",
    formats: "CSV, text, KML, GeoJSON, Shapefile",
    clear: "Clear",
    skipped: "Lines skipped: {lines}",
    nothing: "No position in this file.",
    kinds: { around: "Around a center", inside: "Inside an outline" },
    lat: "Latitude",
    lon: "Longitude",
    pick: "Click on the map",
    rows: "Rows",
    columns: "Per row",
    outline: "outline",
    outlines: "Outline",
    setback: "Edge setback",
    setbackInfo: "No turbine closer to the edge of the outline.",
    spacing: "In the row",
    across: "Between rows",
    orientation: "Orientation",
    orientationInfo: "Angle of the rows, clockwise from east.",
    aligned: "Aligned",
    staggered: "Staggered",
    there: "Already there",
    added: "Added",
    count: "{n|turbine|turbines}",
    add: "Add",
    replace: "Replace",
    replaceTitle: "Replace the {n|turbine|# turbines} of {name}?",
    replaceText: "{m|# turbine|# turbines} instead.",
    map: "Preview of the turbines",
  },
  fr: {
    title: "Ajouter des éoliennes",
    modes: { coords: "Coordonnées", grid: "Grille" },
    type: "Type",
    unknown: "{n} · non défini",
    system: "Système",
    systems: {
      auto: "Détecter tout seul",
      latlon: "Latitude, longitude",
      lonlat: "Longitude, latitude",
      utm: "UTM",
      other: "Autre (code)",
    },
    zone: "Fuseau",
    code: "Code",
    easting: "Est (m)",
    northing: "Nord (m)",
    empty: "Coller des coordonnées (Ctrl V) ou ouvrir un fichier.",
    openFile: "Ouvrir un fichier",
    formats: "CSV, texte, KML, GeoJSON, Shapefile",
    clear: "Vider",
    skipped: "Lignes ignorées : {lines}",
    nothing: "Aucune position dans ce fichier.",
    kinds: { around: "Autour d'un centre", inside: "Dans un contour" },
    lat: "Latitude",
    lon: "Longitude",
    pick: "Cliquer sur la carte",
    rows: "Rangées",
    columns: "Par rangée",
    outline: "contour",
    outlines: "Contour",
    setback: "Marge au bord",
    setbackInfo: "Aucune éolienne plus près du bord du contour.",
    spacing: "Dans la rangée",
    across: "Entre les rangées",
    orientation: "Orientation",
    orientationInfo: "Angle des rangées, dans le sens des aiguilles d'une montre depuis l'est.",
    aligned: "Alignées",
    staggered: "Décalées",
    there: "Déjà là",
    added: "Ajoutées",
    count: "{n|éolienne|éoliennes}",
    add: "Ajouter",
    replace: "Remplacer",
    replaceTitle: "Remplacer {n|l'éolienne|les # éoliennes} de {name} ?",
    replaceText: "{m|# éolienne|# éoliennes} à la place.",
    map: "Aperçu des éoliennes",
  },
});

const SYSTEMS = ["auto", "latlon", "lonlat", "utm", "other"] as const;
type System = (typeof SYSTEMS)[number];
interface Reading {
  system: System;
  /** Number and side of the equator: "32N" */
  zone: string;
  /** EPSG code, as typed */
  code: string;
}
interface Lattice {
  spacing: number;
  across: number;
  orientation: number;
  stagger: boolean;
  setback: number;
}

const zoneNumber = (reading: Reading) => Number(reading.zone.slice(0, -1));
const projected = (reading: Reading) => reading.system === "utm" || reading.system === "other";
/** Whether the system is fully chosen (a code is typed digit by digit) */
const complete = (reading: Reading) => reading.system !== "other" || /^\d{4,6}$/.test(reading.code);

function parseOptions(reading: Reading): CoordinateOptions {
  if (reading.system === "utm")
    return { crs: "projected", utm_zone: zoneNumber(reading), southern: reading.zone.endsWith("S") };
  if (reading.system === "other") return { crs: "projected", epsg: Number(reading.code) };
  return { crs: reading.system };
}

/** The system of a file that does not name its own, as the server takes it */
function fileSystem(reading: Reading): string | null {
  if (reading.system === "utm") return `EPSG:${(reading.zone.endsWith("S") ? 32700 : 32600) + zoneNumber(reading)}`;
  if (reading.system === "other") return `EPSG:${reading.code}`;
  return reading.system === "auto" ? null : "EPSG:4326";
}

const layoutBody = (rings: [number, number][][], lattice: Lattice, type: number): GeoLayoutRequest => ({
  polygon: rings[0],
  holes: rings.slice(1),
  spacing_m: lattice.spacing,
  spacing_across_m: lattice.across,
  rotation_deg: lattice.orientation,
  stagger: lattice.stagger ? 0.5 : 0,
  setback_m: lattice.setback,
  turbine_type: type,
});

const pairKey = (a: number | null, b: number | null) => `${a} ${b}`;
const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;
const NOTHING: FeatureCollection = { type: "FeatureCollection", features: [] };

interface Props {
  draft: Case;
  farm: Farm;
  info: Map<number, TypeInfo>;
  geometry: FeatureCollection | undefined;
  onApply: (items: Turbine[], replace: boolean) => void;
}

export function AddTurbinesWindow({ opened, onClose, ...props }: Props & { opened: boolean; onClose: () => void }) {
  const t = useT(messages);
  const look = farmAppearance(props.farm, props.draft.farms.indexOf(props.farm));
  return (
    <Window
      opened={opened}
      onClose={onClose}
      size="auto"
      className="ows-add-window"
      title={
        <span className="ows-add-title">
          {t("title")}
          <span>
            <FarmSymbolMark {...look} size={14} />
            {props.farm.name || props.farm.id}
          </span>
        </span>
      }
    >
      <AddTurbines {...props} onClose={onClose} />
    </Window>
  );
}

function Problem({ text }: { text: string }) {
  return (
    <p className="ows-add-problem" role="alert">
      <IconAlertTriangle size={17} stroke={1.8} aria-hidden />
      {text}
    </p>
  );
}

function AddTurbines({ draft, farm, info, geometry, onApply, onClose }: Props & { onClose: () => void }) {
  const t = useT(messages);
  const tc = useT(common);
  const f = useFormat();
  const { lang } = useLang();
  const look = farmAppearance(farm, draft.farms.indexOf(farm));
  const middle = useMemo(() => innermostCentre(draft, geometry), [draft, geometry]);
  const [mode, setMode] = useState<"coords" | "grid">("coords");
  const [type, setType] = useState(() => String(usualType(farm, info)));
  const rotor = info.get(Number(type))?.rotorM;

  // ---- Coordinates: the rows, written in the system chosen. A text pasted stays at hand until a
  // cell is typed, to be read again when the system changes; so does a file that needs its system.
  const parser = useParseCoordinates();
  const reader = useGeoImport();
  const [rows, setRows] = useState<SheetRow[]>([]);
  const [reading, setReading] = useState<Reading>(() => ({
    system: "auto",
    zone: `${Math.min(60, Math.max(1, Math.floor((middle.lon + 180) / 6) + 1))}${middle.lat < 0 ? "S" : "N"}`,
    code: "",
  }));
  const [pasted, setPasted] = useState<string | null>(null);
  const [file, setFile] = useState<string | null>(null);
  const [detected, setDetected] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  // The positions of projected numbers, as the server converts them, for one system
  const [converted, setConverted] = useState<{ system: string; at: Map<string, LatLon> }>({
    system: "",
    at: new Map(),
  });
  const keepConverted = (how: Reading, points: { x: number | null; y: number | null; lat: number; lon: number }[]) =>
    setConverted((now) => {
      const system = JSON.stringify(parseOptions(how));
      const at = new Map(now.system === system ? now.at : []);
      for (const point of points) at.set(pairKey(point.x, point.y), { lat: point.lat, lon: point.lon });
      return { system, at };
    });
  const cell = (value: number | null) =>
    value === null ? "" : lang === "fr" ? String(value).replace(".", ",") : String(value);

  /** Reads a text in a system: the whole table, or the rows from one on */
  const readText = (text: string, how: Reading, from: number | null) => {
    if (!complete(how)) return;
    parser.mutate(
      { text, options: parseOptions(how), near: middle },
      {
        onSuccess: ({ points, skipped, detected: found }) => {
          const flat = projected(how),
            turned = how.system === "lonlat";
          if (flat) keepConverted(how, points);
          const read = points.map((point): SheetRow => [
            point.name ?? "",
            cell(flat ? point.x : turned ? point.lon : point.lat),
            cell(flat ? point.y : turned ? point.lat : point.lon),
            point.type ? String(point.type) : "",
          ]);
          setRows((now) => {
            if (from === null) return read;
            const next = [...now];
            read.forEach((row, k) => {
              next[from + k] = row;
            });
            return next;
          });
          setDetected(how.system === "auto" && points.length ? found : "");
          setNote(skipped.length ? t("skipped", { lines: skipped.join(", ") }) : "");
          setProblem(points.length ? "" : t("nothing"));
        },
        onError: (error) => {
          if (from === null) setRows([]);
          setNote("");
          setProblem(error.message);
        },
      },
    );
  };
  const take = (text: string, row: number | null) => {
    if (!text.trim()) return;
    const from = rows.length ? row : null;
    setFile(null);
    setPasted(from === null ? text : null);
    readText(text, reading, from);
  };

  // A file of positions fills the table; a file with an outline goes to the grid
  const [outline, setOutline] = useState<{ name: string; polygons: ImportedPolygon[]; chosen: string } | null>(null);
  const [kind, setKind] = useState<"around" | "inside">("around");
  const readFile = (path: string, how: Reading | null) => {
    if (how && !complete(how)) return;
    reader.mutate(
      { path, crs: how && fileSystem(how) },
      {
        onSuccess: (data) => {
          setFile(null);
          setPasted(null);
          setProblem("");
          setNote(data.warnings.join(" "));
          if (data.text !== undefined) {
            setMode("coords");
            setPasted(data.text);
            readText(data.text, reading, null);
            return;
          }
          const { polygons, points } = data;
          if (polygons.length) setOutline({ name: fileName(path), polygons, chosen: polygons[0].id });
          if (points.length && !(mode === "grid" && polygons.length)) {
            // In degrees, whatever the system of the file
            setReading((now) => ({ ...now, system: "auto" }));
            setDetected("");
            setRows(points.map((point): SheetRow => [point.id ?? "", cell(point.lat), cell(point.lon), ""]));
            setMode("coords");
          } else if (polygons.length) {
            setMode("grid");
            setKind("inside");
          } else setProblem(t("nothing"));
        },
        // What was read before leaves with the file that replaces it
        onError: (error) => {
          setFile(path);
          setPasted(null);
          setRows([]);
          setOutline(null);
          setNote("");
          setProblem(error.message);
        },
      },
    );
  };
  const changeSystem = (change: Partial<Reading>) => {
    const next = { ...reading, ...change };
    setReading(next);
    setDetected("");
    if (file) readFile(file, next);
    else if (pasted !== null) readText(pasted, next, null);
    else setProblem("");
  };
  const clear = () => {
    setRows([]);
    setPasted(null);
    setFile(null);
    setDetected("");
    setNote("");
    setProblem("");
  };

  // Ctrl V anywhere in the window fills the table
  const paste = useRef(take);
  paste.current = take;
  useEffect(() => {
    if (mode !== "coords") return;
    const listen = (event: ClipboardEvent) => {
      const text = event.clipboardData?.getData("text/plain") ?? "";
      const target = event.target;
      if (
        event.defaultPrevented ||
        (target instanceof HTMLElement && target.matches("input, textarea") && !/[\t\n;]/.test(text.trim()))
      )
        return;
      event.preventDefault();
      paste.current(text, null);
    };
    document.addEventListener("paste", listen);
    return () => document.removeEventListener("paste", listen);
  }, [mode]);

  // The rows as positions: at once in degrees, by the server in the other systems. For each row,
  // a turbine, null (nothing, or not converted yet) or undefined (not a position).
  const read = useMemo(() => rows.map((row) => readRow(row, Number(type))), [rows, type]);
  const known = converted.system === JSON.stringify(parseOptions(reading)) ? converted.at : null;
  const placed = useMemo(
    () =>
      read.map((one) => {
        if (typeof one === "string") return one === "empty" ? null : undefined;
        if (projected(reading)) {
          const where = known?.get(pairKey(one.a, one.b));
          return where ? newTurbine(where.lat, where.lon, one.type, one.name) : null;
        }
        const [lat, lon] = reading.system === "lonlat" ? [one.b, one.a] : [one.a, one.b];
        return Math.abs(lat) > 90 || Math.abs(lon) > 180 ? undefined : newTurbine(lat, lon, one.type, one.name);
      }),
    [read, known, reading],
  );
  const converter = useParseCoordinates();
  const waiting =
    projected(reading) && complete(reading) && pasted === null && !file
      ? read.flatMap((one) =>
          typeof one === "object" && !known?.has(pairKey(one.a, one.b)) ? [`${one.a};${one.b}`] : [],
        )
      : [];
  const [asked] = useDebouncedValue(waiting.length ? JSON.stringify([reading, waiting]) : "", 300);
  useEffect(() => {
    if (!asked) return;
    const [how, pairs] = JSON.parse(asked) as [Reading, string[]];
    converter.mutate(
      { text: ["x;y", ...pairs].join("\n"), options: parseOptions(how) },
      {
        onSuccess: ({ points }) => {
          keepConverted(how, points);
          setProblem("");
        },
        onError: (error) => setProblem(error.message),
      },
    );
    // Only when the numbers to convert change
  }, [asked]);

  // ---- Grid: rows around a centre, typed or clicked on the map, or filling an outline
  const [centre, setCentre] = useState(() => ({
    lat: Number(middle.lat.toFixed(4)),
    lon: Number(middle.lon.toFixed(4)),
  }));
  const [gridRows, setGridRows] = useState(5);
  const [columns, setColumns] = useState(5);
  const [picking, setPicking] = useState(false);
  const [lattice, setLattice] = useState<Lattice>(() => {
    const usual = rotor ? Math.round((7 * rotor) / 10) * 10 : 800;
    return { spacing: usual, across: usual, orientation: 0, stagger: false, setback: 0 };
  });
  const set = (change: Partial<Lattice>) => setLattice((now) => ({ ...now, ...change }));
  const around = mode === "grid" && kind === "around",
    inside = mode === "grid" && kind === "inside";
  const polygon = outline?.polygons.find((item) => item.id === outline.chosen);
  const layout = useGeoLayout();
  const body = inside && polygon ? JSON.stringify(layoutBody(polygon.rings, lattice, Number(type))) : "";
  const [request] = useDebouncedValue(body, 350);
  useEffect(() => {
    if (request) layout.mutate(JSON.parse(request) as GeoLayoutRequest);
    else layout.reset();
    // Only when the request changes
  }, [request]);
  const filled = layout.data && JSON.stringify(layout.variables) === body ? layout.data : null;

  const items: Turbine[] = useMemo(() => {
    if (mode === "coords") return placed.flatMap((one) => (one ? [one] : []));
    if (inside) return filled?.points ?? [];
    if (gridRows * columns > 10000) return [];
    return gridLayout({
      ...centre,
      rows: gridRows,
      columns,
      spacing: lattice.spacing,
      across: lattice.across,
      rotation: lattice.orientation,
      stagger: lattice.stagger ? 0.5 : 0,
    }).map((point) => newTurbine(point.lat, point.lon, Number(type)));
  }, [mode, placed, inside, filled, gridRows, columns, lattice, centre, type]);
  const power = items.reduce((sum, item) => sum + (info.get(item.type)?.ratedMw ?? 0), 0);
  const already = draft.farms.reduce((sum, item) => sum + item.turbines.length, 0);
  const polygons = useMemo(
    (): FeatureCollection =>
      inside && polygon
        ? {
            type: "FeatureCollection",
            features: [
              {
                type: "Feature",
                geometry: { type: "Polygon", coordinates: polygon.rings },
                properties: { kind: "domain" },
              },
            ],
          }
        : NOTHING,
    [inside, polygon],
  );

  const [exploring, setExploring] = useState(false);
  const [folder, setFolder] = useState("");
  const heads: [string, string] =
    reading.system === "utm"
      ? [t("easting"), t("northing")]
      : reading.system === "other"
        ? ["X (m)", "Y (m)"]
        : reading.system === "lonlat"
          ? [t("lon"), t("lat")]
          : [t("lat"), t("lon")];
  const sides = middle.lat < 0 ? (["S", "N"] as const) : (["N", "S"] as const);
  const systemLine = (
    <div className="ows-add-line">
      <span>{t("system")}</span>
      <div className="ows-add-system" data-more={projected(reading) || undefined}>
        <div className="ows-add-detect">
          <Select
            aria-label={t("system")}
            value={reading.system}
            allowDeselect={false}
            data={SYSTEMS.map((value) => ({ value, label: t(`systems.${value}`) }))}
            onChange={(value) => changeSystem({ system: value ?? "auto" })}
          />
          {detected && <span>{detected.charAt(0).toLocaleLowerCase(lang) + detected.slice(1).split(" · ")[0]}</span>}
        </div>
        {reading.system === "utm" && (
          <Select
            aria-label={t("zone")}
            value={reading.zone}
            allowDeselect={false}
            onChange={(value) => {
              if (value) changeSystem({ zone: value });
            }}
            data={sides.flatMap((side) =>
              Array.from({ length: 60 }, (_, n) => ({
                value: `${n + 1}${side}`,
                label: `${n + 1} ${tc(side === "N" ? "north" : "south")}`,
              })),
            )}
          />
        )}
        {reading.system === "other" && (
          <TextInput
            aria-label={t("code")}
            placeholder="3035"
            inputMode="numeric"
            value={reading.code}
            onChange={(event) => changeSystem({ code: event.currentTarget.value.replace(/\D/g, "").slice(0, 6) })}
          />
        )}
      </div>
    </div>
  );
  const openFile = (
    <Button
      size="sm"
      variant="default"
      leftSection={<IconFileUpload size={16} stroke={1.8} />}
      loading={reader.isPending}
      onClick={() => setExploring(true)}
    >
      {t("openFile")}
    </Button>
  );
  const told = problem ? (
    <Problem text={problem} />
  ) : note ? (
    <Text size="sm" c="dimmed">
      {note}
    </Text>
  ) : null;

  return (
    <>
      <div className="ows-add-body">
        <div className="ows-add-side ows-farm-fields" tabIndex={-1} data-autofocus>
          <SegmentedControl
            fullWidth
            value={mode}
            onChange={(value) => {
              setMode(value);
              setPicking(false);
            }}
            data={[
              { value: "coords", label: t("modes.coords") },
              { value: "grid", label: t("modes.grid") },
            ]}
          />
          <div className="ows-add-line">
            <span>{t("type")}</span>
            <Select
              aria-label={t("type")}
              value={type}
              allowDeselect={false}
              onChange={(value) => {
                if (value) setType(value);
              }}
              data={[...info.values()].map((one) => ({
                value: String(one.number),
                label: one.known
                  ? `${one.name}${one.rotorM ? ` · ${f.number(one.rotorM, 0)} m` : ""}`
                  : t("unknown", { n: one.number }),
              }))}
            />
          </div>
          {mode === "coords" ? (
            <>
              {systemLine}
              <CoordinateSheet
                rows={rows}
                heads={heads}
                empty={t("empty")}
                wrong={(index) => placed[index] === undefined}
                onPasteBlock={take}
                onChange={(next) => {
                  setRows(next);
                  setPasted(null);
                  setFile(null);
                  setDetected("");
                  setNote("");
                }}
              />
              {told}
              <div className="ows-add-files">
                {openFile}
                <span>{t("formats")}</span>
                <Button size="sm" variant="subtle" color="gray" disabled={!rows.length && !problem} onClick={clear}>
                  {t("clear")}
                </Button>
              </div>
            </>
          ) : (
            <>
              <SegmentedControl
                className="ows-add-kind"
                value={kind}
                onChange={(value) => {
                  setKind(value);
                  setPicking(false);
                }}
                data={[
                  { value: "around", label: t("kinds.around") },
                  { value: "inside", label: t("kinds.inside") },
                ]}
              />
              {around ? (
                <>
                  <div className="ows-add-pair">
                    <NumberField
                      label={t("lat")}
                      unit="°"
                      min={-90}
                      max={90}
                      decimalScale={5}
                      value={centre.lat}
                      onValue={(lat) => setCentre((now) => ({ ...now, lat }))}
                    />
                    <NumberField
                      label={t("lon")}
                      unit="°"
                      min={-180}
                      max={180}
                      decimalScale={5}
                      value={centre.lon}
                      onValue={(lon) => setCentre((now) => ({ ...now, lon }))}
                    />
                  </div>
                  <Button
                    variant="default"
                    size="sm"
                    className="ows-add-pick"
                    aria-pressed={picking}
                    data-on={picking || undefined}
                    leftSection={<GlyphLocate size={16} stroke={1.8} />}
                    onClick={() => setPicking((now) => !now)}
                  >
                    {t("pick")}
                  </Button>
                  <div className="ows-add-pair">
                    <NumberField
                      label={t("rows")}
                      min={1}
                      max={200}
                      allowDecimal={false}
                      value={gridRows}
                      onValue={setGridRows}
                    />
                    <NumberField
                      label={t("columns")}
                      min={1}
                      max={200}
                      allowDecimal={false}
                      value={columns}
                      onValue={setColumns}
                    />
                  </div>
                </>
              ) : (
                <>
                  {file && systemLine}
                  <div className="ows-add-files">
                    {outline ? (
                      <span className="ows-add-chip">
                        <IconVector size={16} stroke={1.8} aria-hidden />
                        <b title={outline.name}>{outline.name}</b>
                        <em>{t("outline")}</em>
                      </span>
                    ) : (
                      <span>{OUTLINE_FORMATS}</span>
                    )}
                    {openFile}
                  </div>
                  {told}
                  <div className="ows-add-pair">
                    <NumberField
                      label={<FieldLabel label={t("setback")} info={t("setbackInfo")} />}
                      unit="m"
                      min={0}
                      allowDecimal={false}
                      value={lattice.setback}
                      onValue={(setback) => set({ setback })}
                    />
                    {outline && outline.polygons.length > 1 && (
                      <Select
                        label={t("outlines")}
                        value={outline.chosen}
                        allowDeselect={false}
                        data={outline.polygons.map((item) => ({ value: item.id, label: item.name || item.id }))}
                        onChange={(value) => {
                          if (value) setOutline({ ...outline, chosen: value });
                        }}
                      />
                    )}
                  </div>
                </>
              )}
              <div className="ows-add-pair">
                <NumberField
                  label={t("spacing")}
                  unit="m"
                  min={1}
                  allowDecimal={false}
                  value={lattice.spacing}
                  onValue={(spacing) => set({ spacing })}
                />
                <NumberField
                  label={t("across")}
                  unit="m"
                  min={1}
                  allowDecimal={false}
                  value={lattice.across}
                  onValue={(across) => set({ across })}
                />
              </div>
              <div className="ows-add-pair">
                <NumberField
                  label={<FieldLabel label={t("orientation")} info={t("orientationInfo")} />}
                  unit="°"
                  min={-360}
                  max={360}
                  decimalScale={1}
                  value={lattice.orientation}
                  onValue={(orientation) => set({ orientation })}
                />
                <div>
                  <span className="mantine-InputWrapper-label ows-add-label">{t("rows")}</span>
                  <SegmentedControl
                    fullWidth
                    aria-label={t("rows")}
                    value={lattice.stagger ? "staggered" : "aligned"}
                    onChange={(value) => set({ stagger: value === "staggered" })}
                    data={[
                      { value: "aligned", label: t("aligned") },
                      { value: "staggered", label: t("staggered") },
                    ]}
                  />
                </div>
              </div>
              {inside && body && layout.error && <Problem text={layout.error.message} />}
              {inside &&
                filled?.warnings.map((warning) => (
                  <Text key={warning} size="sm" c="dimmed">
                    {warning}
                  </Text>
                ))}
            </>
          )}
        </div>
        <div className="ows-add-map">
          <ProjectMap
            geometry={geometry}
            farmOrder={draft.farms.map((item) => item.id)}
            farms="points"
            height="100%"
            fit="turbines"
            frame={{ target: `farm:${farm.id}`, key: 0 }}
            ariaLabel={t("map")}
            points={items}
            pointMark={look}
            fitPoints={{ id: farm.id, name: farm.name || farm.id }}
            polygons={polygons}
            cross={around ? centre : null}
            picking={around && picking}
            onPick={(lat, lon) => {
              setCentre({ lat: Number(lat.toFixed(5)), lon: Number(lon.toFixed(5)) });
              setPicking(false);
            }}
            legend={
              <>
                <span>
                  <i className="ows-map-key-dot" />
                  {t("there")}
                  <em>{f.number(already, 0)}</em>
                </span>
                <span>
                  <FarmSymbolMark {...look} size={12} />
                  {t("added")}
                  <em>{f.number(items.length, 0)}</em>
                </span>
              </>
            }
          />
        </div>
      </div>
      <div className="ows-window-foot">
        <div className="ows-window-figures" aria-live="polite">
          <span>
            <b>{f.number(items.length, 0)}</b>
            {t("count", { n: items.length })}
          </span>
          <span>
            <b>{f.number(power, powerDigits(power))}</b>MW
          </span>
        </div>
        <Button variant="default" onClick={onClose}>
          {tc("cancel")}
        </Button>
        <Confirm
          title={t("replaceTitle", { n: farm.turbines.length, name: farm.name })}
          text={t("replaceText", { m: items.length })}
          confirmLabel={t("replace")}
          onConfirm={() => onApply(items, true)}
        >
          {(ask) => (
            <Button variant="default" disabled={!items.length || !farm.turbines.length} onClick={ask}>
              {t("replace")}
            </Button>
          )}
        </Confirm>
        <Button disabled={!items.length} onClick={() => onApply(items, false)}>
          {t("add")}
        </Button>
      </div>
      <FolderExplorer
        opened={exploring}
        onClose={() => setExploring(false)}
        machine="here"
        value={folder}
        pick="file"
        onChoose={(path) => {
          setFolder(path);
          readFile(path, null);
        }}
      />
    </>
  );
}
