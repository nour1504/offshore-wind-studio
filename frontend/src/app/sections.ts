import {
  IconAdjustmentsHorizontal,
  IconBook2,
  IconBuildingWindTurbine,
  IconCalendarTime,
  IconChartAreaLine,
  IconCpu,
  IconFileExport,
  IconFolders,
  IconGauge,
  IconLayoutDashboard,
  IconMap2,
  IconMovie,
  IconRadar2,
  IconSettings,
  IconTableExport,
  IconTimeline,
  IconVariable,
  IconWindmill,
} from "@tabler/icons-react";

import { defineMessages } from "../i18n";
import {
  GlyphAnalyses,
  GlyphCompute,
  GlyphData,
  GlyphDomains,
  GlyphExplorer,
  GlyphExport,
  GlyphFarms,
  GlyphHelp,
  GlyphMedia,
  GlyphObservations,
  GlyphOutputs,
  GlyphOverview,
  GlyphPhysics,
  GlyphProjects,
  GlyphResults,
  GlyphRun,
  GlyphSettings,
  GlyphTurbines,
} from "../ui/icons";

/** Sections of a project, in the order of the work: prepare, run, analyse. `glyph` is drawn in
    the menu and at the head of the page, `icon` everywhere else (search, where you are). */
export const PROJECT_SECTIONS = [
  { key: "overview", group: "prepare", icon: IconLayoutDashboard, glyph: GlyphOverview },
  { key: "data", group: "prepare", icon: IconCalendarTime, glyph: GlyphData },
  { key: "domains", group: "prepare", icon: IconMap2, glyph: GlyphDomains },
  { key: "turbines", group: "prepare", icon: IconBuildingWindTurbine, glyph: GlyphTurbines },
  { key: "farms", group: "prepare", icon: IconWindmill, glyph: GlyphFarms },
  { key: "physics", group: "prepare", icon: IconAdjustmentsHorizontal, glyph: GlyphPhysics },
  { key: "outputs", group: "prepare", icon: IconTimeline, glyph: GlyphOutputs },
  { key: "run", group: "run", icon: IconFileExport, glyph: GlyphRun },
  { key: "results", group: "analyse", icon: IconGauge, glyph: GlyphResults },
  { key: "explorer", group: "analyse", icon: IconVariable, glyph: GlyphExplorer },
  { key: "analyses", group: "analyse", icon: IconChartAreaLine, glyph: GlyphAnalyses },
  { key: "export", group: "analyse", icon: IconTableExport, glyph: GlyphExport },
  { key: "media", group: "analyse", icon: IconMovie, glyph: GlyphMedia },
] as const;

export type ProjectSection = (typeof PROJECT_SECTIONS)[number]["key"];

export const GLOBAL_SECTIONS = [
  { key: "projects", icon: IconFolders, glyph: GlyphProjects },
  { key: "compute", icon: IconCpu, glyph: GlyphCompute },
  { key: "observations", icon: IconRadar2, glyph: GlyphObservations },
  { key: "help", icon: IconBook2, glyph: GlyphHelp },
  { key: "settings", icon: IconSettings, glyph: GlyphSettings },
] as const;


export const sectionMessages = defineMessages({
  en: {
    groups: { prepare: "Prepare", run: "Run", analyse: "Analyze" },
    global: {
      projects: "Projects",
      compute: "Compute",
      observations: "Observations",
      help: "Help",
      settings: "Settings",
    },
    project: {
      overview: "Overview",
      data: "Period and data",
      domains: "Domains",
      farms: "Wind farms",
      turbines: "Turbine types",
      physics: "Physics and namelists",
      outputs: "Outputs",
      run: "WRF files",
      results: "Results and energy",
      explorer: "Variable explorer",
      analyses: "Wind analyses",
      export: "Export",
      media: "Videos and reports",
    },
  },
  fr: {
    groups: { prepare: "Préparer", run: "Calculer", analyse: "Analyser" },
    global: {
      projects: "Projets",
      compute: "Calcul",
      observations: "Observations",
      help: "Aide",
      settings: "Paramètres",
    },
    project: {
      overview: "Vue d'ensemble",
      data: "Période et données",
      domains: "Domaines",
      farms: "Parcs éoliens",
      turbines: "Types d'éoliennes",
      physics: "Physique et namelists",
      outputs: "Sorties",
      run: "Fichiers WRF",
      results: "Résultats et énergie",
      explorer: "Explorateur de variables",
      analyses: "Analyses du vent",
      export: "Exporter",
      media: "Vidéos et rapports",
    },
  },
});
