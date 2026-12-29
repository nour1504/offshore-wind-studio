/**
 * Every WPS and WRF file of the project with the scripts of the method, for a cluster (Slurm) or a
 * Linux computer: options, preview of each file, extraction to a folder or a ZIP. The files are
 * those of the saved project; the options are remembered on this computer. The application does not
 * run the simulations itself: their outputs come back through the import (Results).
 */
import {
  Alert,
  Button,
  Code,
  Group,
  List,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { useDebouncedValue, useReducedMotion } from "@mantine/hooks";
import {
  IconBraces,
  IconClock,
  IconFileSettings,
  IconFileSpreadsheet,
  IconFileText,
  IconFolderDown,
  IconFolderOpen,
  IconPlayerPause,
  IconRotate,
  IconTerminal2,
} from "@tabler/icons-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { type FolderRole, useDeleteExtracted, useExtractedFolder, useFolderCheck } from "../../api/fs";
import {
  type ComputingEstimate,
  DEFAULT_EXPORT,
  type ExportOptions,
  exportZipUrl,
  useComputingEstimate,
  useExportPreview,
  useExportToFolder,
} from "../../api/method";
import { useProfiles } from "../../api/system";
import { useLoadedDraft } from "../../app/CaseDraft";
import { sectionMessages } from "../../app/sections";
import { defineMessages, useFormat, useT } from "../../i18n";
import { common } from "../../i18n/common";
import { Fold, FoldGroup, FoldItem } from "../../ui/Fold";
import {
  DrawnCheck,
  type Glyph,
  GlyphDesktop,
  GlyphDownload,
  GlyphFolder,
  GlyphPlay,
  GlyphRefresh,
  GlyphTrash,
} from "../../ui/icons";
import { FieldLabel, NumberField } from "../../ui/Inputs";
import { Page, type PageAbout } from "../../ui/Page";
import { PathInput } from "../../ui/PathInput";
import { ErrorState, QueryView } from "../../ui/States";
import { Window, WindowActions } from "../../ui/Window";
import { RunProgress } from "./run/RunProgress";

/** The help of the page, opened from its emblem: plain text, then what it writes. */
const ABOUT: PageAbout = {
  fr: {
    text: "Les fichiers prêts pour WPS et WRF, pour un cluster Slurm ou un ordinateur Linux, à relire, extraire dans un dossier ou télécharger en zip, avec les dossiers et le nombre de processus. L'application ne lance pas le calcul, mais suit son avancement dans le dossier extrait. Les namelists viennent des autres pages : celle-ci n'y règle que geog_data_path, le reste va dans les scripts.",
    writes: [{ file: "namelist.wps", group: "&geogrid", names: "geog_data_path" }],
  },
  en: {
    text: "The files ready for WPS and WRF, for a Slurm cluster or a Linux computer, to read, extract to a folder or download as a ZIP, with the folders and the number of processes. The application does not launch the run, but follows its progress in the extracted folder. The namelists come from the other pages: this one only sets geog_data_path, the rest goes into the scripts.",
    writes: [{ file: "namelist.wps", group: "&geogrid", names: "geog_data_path" }],
  },
};

const STORAGE_KEY = "ows.export.options";
const CPUS_PER_NODE = 48;

const messages = defineMessages({
  en: {
    paths: "WRF and WPS directories",
    resources: "MPI processes",
    fileCount: "{n|# file|# files}",
    cluster: "Cluster (Slurm)",
    local: "Linux computer",
    wrfDir: "WRF folder",
    wpsDir: "WPS folder",
    geogDir: "Static geography (WPS_GEOG)",
    dataDir: "Input data folder (GFS, ERA5)",
    dataDirInfo:
      "Shared by all calculations. The scripts download the data there and ungrib reads it there. Files already present are not downloaded again.",
    foundBelow: "Folder used: {path}",
    pathsInfo: "Paths on the machine that runs WPS and WRF. Also editable at the top of each script.",
    cores: "WRF processes",
    coresInfoCluster: "srun -n. 48 CPUs per node: never saturate a node.",
    coresInfoLocal: "mpirun -np, at most the physical cores of the computer.",
    wpsCores: "geogrid / metgrid processes",
    wpsCoresInfo: "ungrib always runs alone.",
    inputs: "Input files",
    inputsInfo: "File pattern of each source, %Y = year.",
    slurm: "Slurm header",
    nodes: "Nodes",
    tasksPerNode: "Tasks per node",
    time: "Time limit",
    timeInfo: "72:00:00 at most.",
    partition: "Partition",
    wckey: "wckey",
    exclusive: "exclusive",
    turbo: "enable-turbo",
    editor: "Editor mode",
    editorInfo: "Header copied as is into each script, {job} = name of the job.",
    environment: "Environment lines",
    environmentInfo: "One command per line, run before the executables. Example: module load impi/2019.9.",
    environmentInfoLocal: "Run before the executables: source of the engine's env.sh (mpirun).",
    saturate: "{cores} MPI processes on {nodes} × {cpus} CPUs: a node would be saturated.",
    tooLong: "Slurm jobs are limited to 72 hours here.",
    destination: "Destination folder",
    extract: "Extract all the files",
    zip: "Download the ZIP",
    saveFirst: "Save the project first: the files are generated from the saved version.",
    extracted: "Files written in {folder}",
    checks: "Method checks",
    preview: "Files",
    executable: "script",
    replace: "Replace",
    replaceInfo: "Downloaded data kept",
    removeTitle: "Delete {folder}?",
    filled: "Already filled",
    removed: "{folder} deleted",
    wrfTime: "WRF time",
    machine: "Machine",
    loads: { free: "Usable", busy: "Slowed", full: "Saturated", memory: "Short of memory" },
    pause: "Pause",
    resume: "Resume",
    replay: "Play again",
    converted: "{n|# file|# files}",
    roles: {
      readme: "Order of execution and conventions",
      gfs: "Downloads the GFS data of the project",
      era5: "Downloads the ERA5 data of the project",
      namelistWps: "WPS settings",
      namelistSst: "WPS settings for the sea temperature",
      vtable: "How ungrib reads the input data",
      converted: "Input files converted, linked without ungrib",
      runWps: "geogrid, then ungrib and metgrid year by year",
      namelistInput: "WRF settings of the first window",
      layout: "Positions and types of the turbines, read by the scheme",
      curves: "Power and thrust of a turbine type",
      turbines: "The same turbines with their farm, for a spreadsheet",
      cells: "Turbines and farms of each cell",
      tslist: "Measurement points written by WRF",
      iofields: "Variables added to the outputs",
      runWrf: "The calculation, window by window; resumes after a stop",
      common: "Functions shared by the scripts",
      plan: "The windows in the order of the calculation, read by run_wrf.sh",
      manifest: "Read back by the software when the outputs are imported",
    },
  },
  fr: {
    paths: "Dossiers de WRF et WPS",
    resources: "Processus MPI",
    fileCount: "{n|# fichier|# fichiers}",
    cluster: "Cluster (Slurm)",
    local: "Ordinateur Linux",
    wrfDir: "Dossier de WRF",
    wpsDir: "Dossier de WPS",
    geogDir: "Géographie statique (WPS_GEOG)",
    dataDir: "Dossier des données d'entrée (GFS, ERA5)",
    dataDirInfo:
      "Commun à tous les calculs. Les scripts y téléchargent les données et ungrib les y lit. Les fichiers présents ne sont pas retéléchargés.",
    foundBelow: "Dossier utilisé : {path}",
    pathsInfo: "Chemins sur la machine qui exécute WPS et WRF. Modifiables aussi en tête de chaque script.",
    cores: "Processus WRF",
    coresInfoCluster: "srun -n. 48 CPU par nœud : ne jamais saturer un nœud.",
    coresInfoLocal: "mpirun -np, au plus les cœurs physiques de l'ordinateur.",
    wpsCores: "Processus geogrid / metgrid",
    wpsCoresInfo: "ungrib tourne toujours seul.",
    inputs: "Fichiers d'entrée",
    inputsInfo: "Motif des fichiers de chaque source, %Y = année.",
    slurm: "En-tête Slurm",
    nodes: "Nœuds",
    tasksPerNode: "Tâches par nœud",
    time: "Durée maximale",
    timeInfo: "72:00:00 au plus.",
    partition: "Partition",
    wckey: "wckey",
    exclusive: "exclusive",
    turbo: "enable-turbo",
    editor: "Mode éditeur",
    editorInfo: "En-tête copié tel quel dans chaque script, {job} = nom du calcul.",
    environment: "Lignes d'environnement",
    environmentInfo: "Une commande par ligne, lancée avant les exécutables. Exemple : module load impi/2019.9.",
    environmentInfoLocal: "Lancées avant les exécutables : source du env.sh du moteur (mpirun).",
    saturate: "{cores} processus MPI sur {nodes} × {cpus} CPU : un nœud serait saturé.",
    tooLong: "Les calculs Slurm sont limités à 72 heures ici.",
    destination: "Dossier de destination",
    extract: "Extraire tous les fichiers",
    zip: "Télécharger le zip",
    saveFirst: "Enregistrer d'abord le projet : les fichiers sont générés à partir de la version enregistrée.",
    extracted: "Fichiers écrits dans {folder}",
    checks: "Contrôles de la méthode",
    preview: "Fichiers",
    executable: "script",
    replace: "Remplacer",
    replaceInfo: "Données téléchargées gardées",
    removeTitle: "Supprimer {folder} ?",
    filled: "Déjà rempli",
    removed: "{folder} supprimé",
    wrfTime: "Temps WRF",
    machine: "Machine",
    loads: { free: "Utilisable", busy: "Ralentie", full: "Saturée", memory: "Mémoire juste" },
    pause: "Pause",
    resume: "Reprendre",
    replay: "Rejouer",
    converted: "{n|# fichier|# fichiers}",
    roles: {
      readme: "Ordre d'exécution et conventions",
      gfs: "Télécharge les données GFS du projet",
      era5: "Télécharge les données ERA5 du projet",
      namelistWps: "Réglages de WPS",
      namelistSst: "Réglages de WPS pour la température de la mer",
      vtable: "Lecture des données d'entrée par ungrib",
      converted: "Fichiers d'entrée convertis, reliés sans ungrib",
      runWps: "geogrid, puis ungrib et metgrid année par année",
      namelistInput: "Réglages de WRF de la première fenêtre",
      layout: "Positions et types des éoliennes, lus par la paramétrisation",
      curves: "Puissance et poussée d'un type d'éolienne",
      turbines: "Les mêmes éoliennes avec leur parc, pour un tableur",
      cells: "Éoliennes et parcs de chaque maille",
      tslist: "Points de mesure écrits par WRF",
      iofields: "Variables ajoutées aux sorties",
      runWrf: "Le calcul, fenêtre par fenêtre ; reprend après un arrêt",
      common: "Fonctions communes aux scripts",
      plan: "Les fenêtres dans l'ordre du calcul, lues par run_wrf.sh",
      manifest: "Relu par le logiciel à l'import des sorties",
    },
  },
});

type Target = ExportOptions["target"];

// A Linux computer starts empty: its folders, environment and cores come from the engine installed
const LOCAL_START: ExportOptions = {
  ...structuredClone(DEFAULT_EXPORT),
  target: "local",
  wrf_dir: "",
  wps_dir: "",
  geog_dir: "",
  data_dir: "",
  environment: [],
  cores: 0,
  wps_cores: 0,
};

/** The options of each target, remembered separately (cluster paths are not those of a computer). */
function loadOptions(): Record<Target, ExportOptions> {
  const start = { cluster: structuredClone(DEFAULT_EXPORT), local: structuredClone(LOCAL_START) };
  try {
    for (const target of ["cluster", "local"] as const) {
      const saved =
        window.localStorage.getItem(`${STORAGE_KEY}.${target}`) ??
        (target === "cluster" ? window.localStorage.getItem(STORAGE_KEY) : null);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<ExportOptions>;
        start[target] = {
          ...start[target],
          ...parsed,
          target,
          slurm: { ...DEFAULT_EXPORT.slurm, ...parsed.slurm },
          inputs: {},
        };
      }
    }
  } catch {
    // Private window or blocked storage: the defaults
  }
  return start;
}

function loadTarget(): Target {
  try {
    return window.localStorage.getItem(`${STORAGE_KEY}.target`) === "local" ? "local" : "cluster";
  } catch {
    return "cluster";
  }
}

function saveOptions(options: Record<Target, ExportOptions>, target: Target) {
  try {
    // Input patterns belong to a project: not remembered across projects
    for (const each of ["cluster", "local"] as const)
      window.localStorage.setItem(`${STORAGE_KEY}.${each}`, JSON.stringify({ ...options[each], inputs: {} }));
    window.localStorage.setItem(`${STORAGE_KEY}.target`, target);
  } catch {
    // Not remembered: nothing else depends on it
  }
}

/** The paths of the default engine, as Files last took them (to know which fields still follow it). */
type EnginePaths = { wrf_dir: string; wps_dir: string; geog_dir: string; data_dir: string; env_setup: string };

function enginePaths(install?: {
  wrf_dir: string;
  wps_dir: string;
  geog_dir: string;
  input_dir: string;
  env_setup: string;
}): EnginePaths {
  return {
    wrf_dir: install?.wrf_dir ?? "",
    wps_dir: install?.wps_dir ?? "",
    geog_dir: install?.geog_dir ?? "",
    data_dir: install?.input_dir ?? "",
    env_setup: (install?.env_setup ?? "")
      .split("\n")
      .filter((line) => line.trim())
      .join("\n"),
  };
}

function loadEnginePaths(): EnginePaths | null {
  try {
    const saved = window.localStorage.getItem(`${STORAGE_KEY}.engine`);
    return saved ? (JSON.parse(saved) as EnginePaths) : null;
  } catch {
    return null;
  }
}

function saveEnginePaths(paths: EnginePaths) {
  try {
    window.localStorage.setItem(`${STORAGE_KEY}.engine`, JSON.stringify(paths));
  } catch {
    // Not remembered: a field equal to the engine's path still follows it
  }
}

/** The generated #SBATCH lines of a script, with the job name replaced by {job}. */
function generatedHeader(text: string, job: string): string {
  return text
    .split("\n")
    .filter((line) => line.startsWith("#SBATCH"))
    .map((line) => line.split(job).join("{job}"))
    .join("\n");
}

/** What the chosen cores do to the computer: free for other work, slowed, saturated, or short of memory. */
function machineLoad(estimate: ComputingEstimate, cores: number): "free" | "busy" | "full" | "memory" {
  if (estimate.memory_bytes + cores * estimate.process_bytes > 0.85 * estimate.memory_total) return "memory";
  const physical = estimate.physical_cores;
  if (cores >= physical) return "full";
  return cores >= physical - 1 ? "busy" : "free";
}

function hours(time: string): number {
  const match = /^(?:(\d+)-)?(\d+):(\d{2}):(\d{2})$/.exec(time);
  if (!match) return 0;
  return Number(match[1] ?? 0) * 24 + Number(match[2]) + Number(match[3]) / 60;
}

/* ------------------------------------------------------------ the folder written, in the order of use */

type Kind = "folder" | "text" | "script" | "settings" | "table" | "json";
type Role = keyof (typeof messages)["en"]["roles"];
type Step = "data" | "wps" | "wrf";
const KIND_ICONS: Record<Kind, Glyph> = {
  folder: GlyphFolder,
  text: IconFileText,
  script: IconTerminal2,
  settings: IconFileSettings,
  table: IconFileSpreadsheet,
  json: IconBraces,
};

/** Each file of the export in the order it is used (the names of both languages, scripts.py), what it
    is and what it does. The script that launches a step closes its folder. */
const USES: { match: RegExp; kind: Kind; role?: Role; step?: Step }[] = [
  { match: /^(LISEZ-MOI|README)\.txt$/, kind: "text", role: "readme" },
  { match: /^(donnees|data)\/$/, kind: "folder" },
  { match: /^(donnees|data)\/(telecharger|download)_gfs\.sh$/, kind: "script", role: "gfs", step: "data" },
  { match: /^(donnees|data)\/(telecharger|download)_era5\.py$/, kind: "script", role: "era5", step: "data" },
  { match: /^wps\/$/, kind: "folder" },
  { match: /^wps\/namelist\.wps$/, kind: "settings", role: "namelistWps" },
  { match: /^wps\/namelist\.wps\.sst$/, kind: "settings", role: "namelistSst" },
  { match: /^wps\/Vtable\./, kind: "settings", role: "vtable" },
  { match: /^wps\/[^/]+\/$/, kind: "folder", role: "converted" },
  { match: /^wps\/run_wps\.sh$/, kind: "script", role: "runWps", step: "wps" },
  { match: /^wrf\/$/, kind: "folder" },
  { match: /^wrf\/namelist\.input$/, kind: "settings", role: "namelistInput" },
  { match: /^wrf\/windturbines(-ll)?\.txt$/, kind: "text", role: "layout" },
  { match: /^wrf\/wind-turbine-\d+\.tbl$/, kind: "table", role: "curves" },
  { match: /^wrf\/turbines\.csv$/, kind: "table", role: "turbines" },
  { match: /^wrf\/(cellules|cells)\.csv$/, kind: "table", role: "cells" },
  { match: /^wrf\/tslist$/, kind: "text", role: "tslist" },
  { match: /^wrf\/iofields\.txt$/, kind: "text", role: "iofields" },
  { match: /^wrf\/run_wrf\.sh$/, kind: "script", role: "runWrf", step: "wrf" },
  { match: /^(commun|common)\.sh$/, kind: "script", role: "common" },
  { match: /^(plan_fenetres|window_plan)\.csv$/, kind: "table", role: "plan" },
  { match: /^manifest\.json$/, kind: "json", role: "manifest" },
];

interface WrittenRow {
  key: string;
  depth: number;
  name: string;
  kind: Kind;
  role?: Role;
  count?: number;
  command?: string;
  step?: number;
}

/** The rows of the tree: the folder, then each file under its folder in the order of use; a folder
    deeper than the first level (the converted inputs) is one row with its number of files. */
function writtenRows(folder: string, files: string[], cluster: boolean): WrittenRow[] {
  const purpose = (path: string): { at: number; kind: Kind; role?: Role; step?: Step } => {
    const at = USES.findIndex((u) => u.match.test(path));
    if (at >= 0) return { at, ...USES[at] };
    // Unknown: before the script that closes its folder, else at the end
    const top = path.split("/")[0];
    const close = USES.findIndex((u) => u.step && u.match.test(`${top}/run_${top}.sh`));
    return { at: close >= 0 ? close - 0.5 : USES.length, kind: "text" };
  };
  const shown = new Map<string, number>();
  for (const file of files) {
    const parts = file.split("/");
    if (parts.length > 2) {
      const deep = `${parts[0]}/${parts[1]}/`;
      shown.set(deep, (shown.get(deep) ?? 0) + 1);
    } else shown.set(file, 0);
    if (parts.length > 1) shown.set(`${parts[0]}/`, shown.get(`${parts[0]}/`) ?? 0);
  }
  // Each path after its folder: the order of use of the folder, then of the path itself
  const order = (path: string) => {
    const parts = path.replace(/\/$/, "").split("/");
    return parts.length === 1 ? [purpose(path).at, -1] : [purpose(`${parts[0]}/`).at, purpose(path).at];
  };
  const paths = [...shown.keys()].sort((a, b) => {
    const x = order(a),
      y = order(b);
    return x[0] - y[0] || x[1] - y[1] || a.localeCompare(b);
  });
  let steps = 0;
  const rows: WrittenRow[] = [
    { key: "", depth: 0, name: `${folder.split(/[\\/]/).filter(Boolean).pop() ?? folder}/`, kind: "folder" },
  ];
  for (const path of paths) {
    const u = purpose(path),
      name = path.replace(/\/$/, "").split("/").pop() ?? path;
    const row: WrittenRow = {
      key: path,
      depth: path.replace(/\/$/, "").split("/").length,
      name: path.endsWith("/") ? `${name}/` : name,
      kind: u.kind,
      role: u.role,
    };
    if (shown.get(path)) row.count = shown.get(path);
    if (u.step) {
      row.step = ++steps;
      row.command = `${u.step === "data" ? (name.endsWith(".py") ? "python3" : "bash") : cluster ? "sbatch" : "bash"} ${name}`;
    }
    rows.push(row);
  }
  return rows;
}

// The rhythm of the software's written list (a row every 45 ms, 260 ms each, its tick 420 ms) made a
// little calmer, so that each row has landed before the next is seen; then the commands, in order
const LINE = 240,
  OPEN = 280,
  ROW = 70,
  IN = 220,
  TICK = 360,
  STEP = 240,
  CMD = 260,
  AFTER_BUTTONS = 160;
const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";

type Play = "run" | "paused" | "end" | "leaving";

/** The folder written as a tree in the order of use: the line that says where, the rows from the top
    one after the other (each file with its tick), then the commands to launch, in their order. Every
    movement is laid on one timeline (Web Animations), so that a pause holds them where they stand;
    the bar under "Download the ZIP" follows it. */
function WrittenTree({
  folder,
  rows,
  play,
  bar,
  onEnd,
  onLeft,
}: {
  folder: string;
  rows: WrittenRow[];
  play: Play;
  bar: HTMLElement | null;
  onEnd: () => void;
  onLeft: () => void;
}) {
  const t = useT(messages);
  const root = useRef<HTMLDivElement>(null);
  const anims = useRef<Animation[]>([]);
  const reduced = useReducedMotion();
  const ended = useRef(onEnd);
  ended.current = onEnd;
  useLayoutEffect(() => {
    const box = root.current;
    if (!box) return;
    const T = (ms: number) => (reduced ? 0 : ms);
    const list: Animation[] = [];
    const A = (
      el: Element | null,
      frames: Keyframe[],
      o: KeyframeAnimationOptions & { delay: number; duration: number },
    ) => {
      if (!el) return;
      list.push(
        el.animate(frames, {
          fill: "backwards",
          easing: EASE_OUT,
          ...o,
          delay: T(o.delay) + T(AFTER_BUTTONS),
          duration: T(o.duration) || 1,
        }),
      );
    };
    const done = box.querySelector(".ows-written-done"),
      tree = box.querySelector<HTMLElement>(".ows-written-tree");
    const lines = [...box.querySelectorAll(".ows-written-row")];
    let at = 0;
    A(
      done,
      [
        { opacity: 0, transform: "translateY(6px)" },
        { opacity: 1, transform: "none" },
      ],
      { delay: at, duration: LINE },
    );
    A(done?.querySelector("path") ?? null, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
      delay: at + 60,
      duration: TICK,
      fill: "both",
    });
    at += LINE - 40;
    const h = tree?.offsetHeight ?? 0;
    A(
      tree,
      [
        { clipPath: `inset(0 0 ${Math.max(0, h - 46)}px 0 round 16px)`, opacity: 0 },
        { opacity: 1, offset: 0.3 },
        { clipPath: "inset(0 0 0 0 round 16px)", opacity: 1 },
      ],
      { delay: at, duration: OPEN + lines.length * ROW, easing: "linear" },
    );
    lines.forEach((line, k) => {
      const d = at + 40 + k * ROW;
      A(
        line,
        [
          { opacity: 0, transform: "translateX(-8px)" },
          { opacity: 1, transform: "none" },
        ],
        { delay: d, duration: IN },
      );
      line.querySelectorAll(".ows-written-guide").forEach((g) =>
        A(g, [{ transform: "scaleY(0)" }, { transform: "none" }], {
          delay: d,
          duration: ROW + 40,
          easing: "linear",
          fill: "both",
        }),
      );
      A(line.querySelector(".ows-written-tick path"), [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
        delay: d + 80,
        duration: TICK,
        fill: "both",
      });
    });
    at += 40 + lines.length * ROW + IN;
    const launched = lines.filter((line) => line.querySelector(".ows-written-command"));
    launched.forEach((line, n) => {
      const d = at + n * STEP;
      A(line, [{ opacity: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], {
        delay: d,
        duration: STEP * 2.4,
        easing: "ease-in-out",
        pseudoElement: "::before",
      });
      A(
        line.querySelector(".ows-written-number"),
        [
          { opacity: 0, transform: "scale(.6)" },
          { opacity: 1, transform: "none" },
        ],
        { delay: d, duration: CMD, easing: "cubic-bezier(0.3, 1.3, 0.5, 1)" },
      );
      A(
        line.querySelector(".ows-written-command code"),
        [
          { opacity: 0, transform: "translateX(-6px)" },
          { opacity: 1, transform: "none" },
        ],
        { delay: d + 60, duration: CMD },
      );
    });
    at += Math.max(0, launched.length - 1) * STEP + CMD;
    if (bar) {
      const clock = bar.animate([{ transform: "scaleX(0)" }, { transform: "none" }], {
        duration: T(at) + T(AFTER_BUTTONS) || 1,
        easing: "linear",
        fill: "both",
      });
      clock.onfinish = () => ended.current();
      list.push(clock);
    } else ended.current();
    anims.current = list;
    return () => list.forEach((a) => a.cancel());
  }, [rows, bar, reduced]);
  useEffect(() => {
    if (play === "paused") anims.current.forEach((a) => a.pause());
    else if (play === "run")
      anims.current.forEach((a) => {
        if (a.playState === "paused") a.play();
      });
    else if (play === "leaving") {
      const out = root.current?.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: reduced ? 1 : 140,
        fill: "forwards",
      });
      if (out) out.onfinish = onLeft;
      else onLeft();
    }
  }, [play, onLeft, reduced]);
  return (
    <div ref={root} className="ows-written">
      <div className="ows-written-done">
        <DrawnCheck size={14} />
        <span>
          {t("extracted", { folder: "" })}
          <code>{folder}</code>
        </span>
      </div>
      <div className="ows-written-tree" role="tree" aria-label={folder}>
        {rows.map((row) => {
          const Glyph = row.kind === "folder" ? (row.depth === 0 ? IconFolderOpen : GlyphFolder) : KIND_ICONS[row.kind];
          return (
            <div
              key={row.key}
              role="treeitem"
              aria-level={row.depth + 1}
              className="ows-written-row"
              data-folder={row.kind === "folder" || undefined}
              title={row.role ? t(`roles.${row.role}`) : undefined}
            >
              {Array.from({ length: row.depth }, (_, k) => (
                <i key={k} className="ows-written-guide" />
              ))}
              <Glyph size={16} stroke={1.7} className="ows-written-glyph" />
              <span className="ows-written-name">{row.name}</span>
              {row.count !== undefined && <span className="ows-written-count">{t("converted", { n: row.count })}</span>}
              {row.command && (
                <span className="ows-written-command">
                  <span className="ows-written-number">{row.step}</span>
                  <code>{row.command}</code>
                </span>
              )}
              {row.kind !== "folder" && (
                <span className="ows-written-tick">
                  <DrawnCheck size={14} />
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Under "Download the ZIP": pause, resume, play again from the start; the bar is the timeline. */
function WrittenPlayer({
  play,
  onToggle,
  barRef,
}: {
  play: Play;
  onToggle: () => void;
  barRef: (el: HTMLElement | null) => void;
}) {
  const t = useT(messages);
  const label = t(play === "run" ? "pause" : play === "paused" ? "resume" : "replay");
  const Glyph = play === "run" ? IconPlayerPause : play === "paused" ? GlyphPlay : IconRotate;
  return (
    <div className="ows-written-player">
      <Tooltip label={label}>
        <button type="button" className="ows-written-toggle" aria-label={label} onClick={onToggle}>
          <Glyph size={14} stroke={2} />
        </button>
      </Tooltip>
      <span className="ows-written-bar">
        <i ref={barRef} />
      </span>
    </div>
  );
}

export default function RunPage() {
  const t = useT(messages);
  const tc = useT(common);
  const ts = useT(sectionMessages);
  const format = useFormat();
  const { caseId, draft, dirty } = useLoadedDraft();
  const [byTarget, setByTarget] = useState(loadOptions);
  const [target, setTarget] = useState<Target>(loadTarget);
  const options = byTarget[target];
  // What is sent: at least one process while the cores of a computer are not known yet
  const sent = useMemo(() => ({ ...options, cores: options.cores || 1, wps_cores: options.wps_cores || 1 }), [options]);
  // The destination is remembered: coming back shows where its calculation stands
  const [folder, setFolder] = useState(() => {
    try {
      return window.localStorage.getItem(`${STORAGE_KEY}.destination`) ?? "";
    } catch {
      return "";
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(`${STORAGE_KEY}.destination`, folder);
    } catch {
      // Not remembered: typed again next time
    }
  }, [folder]);
  const preview = useExportPreview(draft, sent);
  const toFolder = useExportToFolder(caseId);
  const profiles = useProfiles();
  const cluster = target === "cluster";
  const extracted = useExtractedFolder(caseId, folder.trim());
  const remove = useDeleteExtracted(caseId);
  const [confirming, setConfirming] = useState(false);
  // The folder just written plays its order of use; the button under the ZIP pauses or plays it again
  const [play, setPlay] = useState<Play>("run");
  const [round, setRound] = useState(0);
  const [bar, setBar] = useState<HTMLElement | null>(null);
  const written = toFolder.data;
  const writtenFor = toFolder.variables?.options.target;
  const rows = useMemo(
    () => (written ? writtenRows(written.folder, written.files, writtenFor !== "local") : []),
    [written, writtenFor],
  );
  useEffect(() => {
    if (written) setPlay("run");
  }, [written]);
  // On a Linux computer the folders are checked on the engine machine (WRF, WPS, the geography of
  // the resolution of each domain); they stop the extraction into that same machine
  const engineFolders = useMemo(
    () => (cluster ? null : { wrf_dir: options.wrf_dir, wps_dir: options.wps_dir, geog_dir: options.geog_dir }),
    [cluster, options.wrf_dir, options.wps_dir, options.geog_dir],
  );
  const [checked] = useDebouncedValue(engineFolders, 400);
  const geogRes = useMemo(() => (draft?.grid.domains ?? []).map((d) => d.geog_data_res), [draft]);
  const [destination] = useDebouncedValue(folder.trim(), 400);
  const check = useFolderCheck(cluster ? null : checked, geogRes, destination);
  const issues = cluster ? {} : (check.data?.issues ?? {});
  const foundBelow = cluster ? {} : (check.data?.found ?? {});
  const marks = [options.wrf_dir, options.wps_dir, options.geog_dir].filter(Boolean);

  useEffect(() => saveOptions(byTarget, target), [byTarget, target]);
  const change = (edit: (o: ExportOptions) => void) =>
    setByTarget((current) => {
      const next = structuredClone(current);
      edit(next[target]);
      return next;
    });

  // A Linux computer: its paths follow the engine (Compute page). A field still empty, or still
  // equal to what the engine said last time, takes the engine's path; a field changed by hand stays
  // (it only holds for these files)
  useEffect(() => {
    const data = profiles.data;
    if (!data) return;
    const engine = data.profiles.find((p) => p.default) ?? data.profiles[0];
    const now = enginePaths(engine?.install);
    const before = loadEnginePaths();
    setByTarget((current) => {
      const local = current.local;
      const follow = (field: "wrf_dir" | "wps_dir" | "geog_dir" | "data_dir") =>
        !local[field] || local[field] === before?.[field] ? now[field] || local[field] : local[field];
      const environment = local.environment.filter((line) => line.trim());
      const keepEnvironment =
        environment.length > 0 && (before === null || environment.join("\n") !== before.env_setup);
      const filled = {
        ...local,
        wrf_dir: follow("wrf_dir"),
        wps_dir: follow("wps_dir"),
        geog_dir: follow("geog_dir"),
        data_dir: follow("data_dir"),
        environment: keepEnvironment || !now.env_setup ? local.environment : now.env_setup.split("\n"),
        cores: local.cores || data.physical_cores || 1,
        wps_cores: local.wps_cores || data.physical_cores || 1,
      };
      return JSON.stringify(filled) === JSON.stringify(local) ? current : { ...current, local: filled };
    });
    if (engine) saveEnginePaths(now);
  }, [profiles.data]);

  const files = preview.data?.files ?? [];
  const manifest = useMemo(() => {
    const text = files.find((file) => file.path === "manifest.json")?.text;
    return text ? (JSON.parse(text) as { sources: { prefix: string; files: string }[] }) : null;
  }, [files]);
  const firstScript = files.find((file) => file.path.startsWith("wrf/run_wrf"));
  const job = firstScript ? (/#SBATCH --job-name=(\S+)/.exec(firstScript.text)?.[1] ?? "") : "";
  const saturated =
    cluster &&
    (options.cores > options.slurm.nodes * CPUS_PER_NODE || (options.slurm.ntasks_per_node ?? 0) >= CPUS_PER_NODE);
  const blocked = !cluster && Boolean(check.data?.blocking);
  // Order of magnitude of WRF on this computer for the cores chosen (not known for a cluster)
  const estimate = useComputingEstimate(cluster ? undefined : draft).data;
  const wrfTime =
    estimate && options.cores > 0 ? estimate.core_seconds / Math.min(options.cores, estimate.physical_cores) : null;
  const load = estimate && options.cores > 0 ? machineLoad(estimate, options.cores) : null;
  const unavailable =
    dirty ||
    preview.isFetching ||
    !preview.data ||
    Boolean(preview.error) ||
    preview.data.issues.some((issue) => issue.severity === "error");

  return (
    <Page title={ts("project.run")} about={ABOUT}>
      <SegmentedControl
        value={target}
        onChange={(value) => setTarget(value)}
        data={[
          { value: "cluster", label: t("cluster") },
          { value: "local", label: t("local") },
        ]}
        maw={420}
      />

      <Fold title={t("paths")}>
        <Stack gap="lg">
          {(["wrf_dir", "wps_dir", "geog_dir"] as const).map((field) => {
            const label =
              field === "wrf_dir" ? (
                <FieldLabel label={t("wrfDir")} info={t("pathsInfo")} />
              ) : (
                t(field === "wps_dir" ? "wpsDir" : "geogDir")
              );
            const set = (v: string) =>
              change((o) => {
                o[field] = v;
              });
            const role: FolderRole = field === "wrf_dir" ? "wrf" : field === "wps_dir" ? "wps" : "geog";
            return cluster ? (
              <PathInput key={field} label={label} value={options[field]} onChange={set} machine={null} />
            ) : (
              <PathInput
                key={field}
                label={label}
                value={options[field]}
                onChange={set}
                machine="engine"
                expect={role}
                marks={marks}
                error={issues[field]}
                description={foundBelow[field] ? t("foundBelow", { path: foundBelow[field] }) : undefined}
              />
            );
          })}
          {!cluster && (
            <PathInput
              label={<FieldLabel label={t("dataDir")} info={t("dataDirInfo")} />}
              value={options.data_dir}
              onChange={(v) =>
                change((o) => {
                  o.data_dir = v;
                })
              }
              machine="engine"
              marks={marks}
            />
          )}
          <Textarea
            label={
              <FieldLabel label={t("environment")} info={cluster ? t("environmentInfo") : t("environmentInfoLocal")} />
            }
            autosize
            minRows={2}
            value={options.environment.join("\n")}
            onChange={(e) => {
              const lines = e.currentTarget.value.split("\n");
              change((o) => {
                o.environment = lines;
              });
            }}
            className="ows-code-field"
          />
        </Stack>
      </Fold>

      {manifest && manifest.sources.length > 0 && (
        <Fold title={t("inputs")}>
          <Stack gap="lg">
            {manifest.sources.map((source) => (
              <TextInput
                key={source.prefix}
                label={<FieldLabel label={source.prefix} info={t("inputsInfo")} />}
                value={options.inputs[source.prefix] ?? source.files}
                onChange={(e) => {
                  const v = e.currentTarget.value;
                  change((o) => {
                    o.inputs[source.prefix] = v;
                  });
                }}
                className="ows-code-field"
              />
            ))}
          </Stack>
        </Fold>
      )}

      <Fold
        title={t("resources")}
        aside={`${options.cores} WRF · ${options.wps_cores} WPS${wrfTime === null ? "" : ` · ${format.duration(wrfTime)}`}`}
      >
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg">
          <NumberField
            label={t("cores")}
            info={cluster ? t("coresInfoCluster") : t("coresInfoLocal")}
            min={1}
            allowDecimal={false}
            w="100%"
            value={options.cores}
            onValue={(v) =>
              change((o) => {
                o.cores = v;
              })
            }
          />
          <NumberField
            label={t("wpsCores")}
            info={t("wpsCoresInfo")}
            min={1}
            allowDecimal={false}
            w="100%"
            value={options.wps_cores}
            onValue={(v) =>
              change((o) => {
                o.wps_cores = v;
              })
            }
          />
          {wrfTime !== null && load && (
            <Group
              gap="lg"
              className="ows-estimate"
              data-load={load === "free" ? undefined : load === "busy" ? "busy" : "full"}
            >
              <Tooltip label={t("wrfTime")}>
                <Group gap={6} c="dimmed">
                  <IconClock size={15} stroke={1.7} />
                  {format.duration(wrfTime)}
                </Group>
              </Tooltip>
              <Tooltip label={t("machine")}>
                <Group gap={6}>
                  <GlyphDesktop size={15} stroke={1.7} />
                  {t(`loads.${load}`)}
                </Group>
              </Tooltip>
            </Group>
          )}
        </SimpleGrid>
      </Fold>

      {cluster && (
        <Fold
          title={t("slurm")}
          aside={
            options.slurm.raw === null
              ? `${options.slurm.nodes} × ${CPUS_PER_NODE} CPU · ${options.slurm.time}`
              : t("editor")
          }
        >
          <Stack gap="lg">
            <Group justify="space-between">
              <Switch
                label={<FieldLabel label={t("editor")} info={t("editorInfo")} />}
                checked={options.slurm.raw !== null}
                onChange={(e) => {
                  const on = e.currentTarget.checked;
                  const header = firstScript ? generatedHeader(firstScript.text, job) : "";
                  change((o) => {
                    o.slurm.raw = on ? header : null;
                  });
                }}
              />
            </Group>
            {options.slurm.raw === null ? (
              <>
                <SimpleGrid cols={{ base: 1, sm: 2, xl: 3 }} spacing="lg">
                  <NumberField
                    label={t("nodes")}
                    min={1}
                    allowDecimal={false}
                    value={options.slurm.nodes}
                    onValue={(v) =>
                      change((o) => {
                        o.slurm.nodes = v;
                      })
                    }
                  />
                  <NumberField
                    label={t("tasksPerNode")}
                    min={1}
                    max={CPUS_PER_NODE}
                    allowDecimal={false}
                    value={options.slurm.ntasks_per_node}
                    onValue={(v) =>
                      change((o) => {
                        o.slurm.ntasks_per_node = v;
                      })
                    }
                    onClear={() =>
                      change((o) => {
                        o.slurm.ntasks_per_node = null;
                      })
                    }
                  />
                  <TextInput
                    label={<FieldLabel label={t("time")} info={t("timeInfo")} />}
                    value={options.slurm.time}
                    onChange={(e) => {
                      const v = e.currentTarget.value;
                      change((o) => {
                        o.slurm.time = v;
                      });
                    }}
                  />
                  <TextInput
                    label={t("partition")}
                    value={options.slurm.partition}
                    onChange={(e) => {
                      const v = e.currentTarget.value;
                      change((o) => {
                        o.slurm.partition = v;
                      });
                    }}
                  />
                  <TextInput
                    label={t("wckey")}
                    value={options.slurm.wckey}
                    onChange={(e) => {
                      const v = e.currentTarget.value;
                      change((o) => {
                        o.slurm.wckey = v;
                      });
                    }}
                  />
                </SimpleGrid>
                <Group gap="lg">
                  <Switch
                    label={t("exclusive")}
                    checked={options.slurm.exclusive}
                    onChange={(e) => {
                      const on = e.currentTarget.checked;
                      change((o) => {
                        o.slurm.exclusive = on;
                      });
                    }}
                  />
                  <Switch
                    label={t("turbo")}
                    checked={options.slurm.enable_turbo}
                    onChange={(e) => {
                      const on = e.currentTarget.checked;
                      change((o) => {
                        o.slurm.enable_turbo = on;
                      });
                    }}
                  />
                </Group>
              </>
            ) : (
              <Textarea
                autosize
                minRows={6}
                value={options.slurm.raw}
                onChange={(e) => {
                  const v = e.currentTarget.value;
                  change((o) => {
                    o.slurm.raw = v;
                  });
                }}
                className="ows-code-field"
              />
            )}
            {saturated && (
              <Text size="sm" c="orange">
                {t("saturate", { cores: options.cores, nodes: options.slurm.nodes, cpus: CPUS_PER_NODE })}
              </Text>
            )}
            {options.slurm.raw === null && hours(options.slurm.time) > 72 && (
              <Text size="sm" c="orange">
                {t("tooLong")}
              </Text>
            )}
          </Stack>
        </Fold>
      )}

      {preview.data && preview.data.issues.length > 0 && (
        <Alert color="gray" title={t("checks")}>
          <List size="sm" spacing={4}>
            {preview.data.issues.map((issue, i) => (
              <List.Item key={i}>
                <Text size="sm" c={issue.severity === "error" ? "red" : undefined}>
                  {issue.message}
                </Text>
              </List.Item>
            ))}
          </List>
        </Alert>
      )}

      <Stack gap="xs">
        <Group align="flex-end" gap="sm" className="ows-written-line" data-player={written ? true : undefined}>
          <PathInput
            label={t("destination")}
            value={folder}
            onChange={(v) => {
              setFolder(v);
              toFolder.reset();
              remove.reset();
            }}
            kind="folder"
            example="folder"
            machine="here"
            writable
            marks={marks}
            error={extracted.data?.exists && !extracted.data.ours ? t("filled") : undefined}
            style={{ flex: 1, minWidth: 260 }}
          />
          {extracted.data?.ours ? (
            <>
              <Tooltip label={t("replaceInfo")}>
                <Button
                  leftSection={<GlyphRefresh size={18} />}
                  disabled={unavailable || blocked}
                  loading={toFolder.isPending}
                  onClick={() => toFolder.mutate({ options: sent, folder: folder.trim(), replace: true })}
                >
                  {t("replace")}
                </Button>
              </Tooltip>
              <Button
                variant="default"
                color="red"
                leftSection={<GlyphTrash size={18} />}
                loading={remove.isPending}
                onClick={() => setConfirming(true)}
              >
                {tc("delete")}
              </Button>
            </>
          ) : (
            <Button
              leftSection={<IconFolderDown size={18} />}
              disabled={unavailable || blocked || !folder.trim() || Boolean(extracted.data?.exists)}
              loading={toFolder.isPending}
              onClick={() => toFolder.mutate({ options: sent, folder: folder.trim() })}
            >
              {t("extract")}
            </Button>
          )}
          <div className="ows-written-zip">
            <Button
              component="a"
              variant="default"
              leftSection={<GlyphDownload size={18} />}
              href={unavailable ? undefined : exportZipUrl(caseId, sent)}
              download=""
              data-disabled={unavailable || undefined}
              onClick={(e) => {
                if (unavailable) e.preventDefault();
              }}
            >
              {t("zip")}
            </Button>
            {written && (
              <WrittenPlayer
                play={play}
                barRef={setBar}
                onToggle={() =>
                  setPlay((p) => (p === "run" ? "paused" : p === "paused" ? "run" : p === "end" ? "leaving" : p))
                }
              />
            )}
          </div>
        </Group>
        {dirty && (
          <Text size="sm" c="dimmed">
            {t("saveFirst")}
          </Text>
        )}
        {toFolder.error && <ErrorState error={toFolder.error} />}
        {written && (
          <WrittenTree
            key={round}
            folder={written.folder}
            rows={rows}
            play={play}
            bar={bar}
            onEnd={() => setPlay("end")}
            onLeft={() => {
              setRound((n) => n + 1);
              setPlay("run");
            }}
          />
        )}
        {remove.error && <ErrorState error={remove.error} />}
        {remove.data?.deleted && !toFolder.data && (
          <Text size="sm">{t("removed", { folder: remove.data.folder })}</Text>
        )}
      </Stack>

      {extracted.data?.ours && <RunProgress caseId={caseId} folder={folder.trim()} />}
      <Window
        opened={confirming}
        onClose={() => setConfirming(false)}
        title={t("removeTitle", { folder: (extracted.data?.folder ?? "").split(/[\\/]/).pop() ?? "" })}
        size="sm"
      >
        <Stack gap="lg">
          <Text size="xs" ff="monospace" c="dimmed" style={{ wordBreak: "break-all" }}>
            {extracted.data?.folder}
          </Text>
          <WindowActions onCancel={() => setConfirming(false)}>
            <Button
              color="red"
              onClick={() => {
                setConfirming(false);
                toFolder.reset();
                remove.mutate(folder.trim());
              }}
              data-autofocus
            >
              {tc("delete")}
            </Button>
          </WindowActions>
        </Stack>
      </Window>

      <Fold lazy title={t("preview")} aside={t("fileCount", { n: files.length })}>
        <QueryView query={preview}>
          {(data) => (
            <FoldGroup>
              {data.files.map((file) => (
                <FoldItem
                  key={file.path}
                  value={file.path}
                  title={
                    <Text span display="block" className="ows-mono">
                      {file.path}
                    </Text>
                  }
                  summary={file.executable ? t("executable") : undefined}
                >
                  <Code block style={{ maxHeight: 480, overflow: "auto", whiteSpace: "pre" }}>
                    {file.text}
                  </Code>
                </FoldItem>
              ))}
            </FoldGroup>
          )}
        </QueryView>
      </Fold>
    </Page>
  );
}
