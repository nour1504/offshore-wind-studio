import { defineMessages } from "../i18n";
import { GlyphAnalyses, GlyphCompute, GlyphData, GlyphDomains, GlyphExplorer, GlyphExport, GlyphFarms, GlyphHelp, GlyphMedia, GlyphObservations, GlyphOutputs, GlyphOverview, GlyphPhysics, GlyphProjects, GlyphResults, GlyphRun, GlyphSettings, GlyphTurbines } from "../ui/icons";

/** Sections of a project, in the order of the work: prepare, run, analyse. `glyph` is drawn in
    the menu, at the head of the page, in the search and where you are. */
export const PROJECT_SECTIONS = [
  { key: "overview", group: "prepare", glyph: GlyphOverview },
  { key: "data", group: "prepare", glyph: GlyphData },
  { key: "domains", group: "prepare", glyph: GlyphDomains },
  { key: "turbines", group: "prepare", glyph: GlyphTurbines },
  { key: "farms", group: "prepare", glyph: GlyphFarms },
  { key: "physics", group: "prepare", glyph: GlyphPhysics },
  { key: "outputs", group: "prepare", glyph: GlyphOutputs },
  { key: "run", group: "run", glyph: GlyphRun },
  { key: "results", group: "analyse", glyph: GlyphResults },
  { key: "explorer", group: "analyse", glyph: GlyphExplorer },
  { key: "analyses", group: "analyse", glyph: GlyphAnalyses },
  { key: "export", group: "analyse", glyph: GlyphExport },
  { key: "media", group: "analyse", glyph: GlyphMedia },
] as const;

export type ProjectSection = (typeof PROJECT_SECTIONS)[number]["key"];

export const GLOBAL_SECTIONS = [
  { key: "projects", glyph: GlyphProjects },
  { key: "compute", glyph: GlyphCompute },
  { key: "observations", glyph: GlyphObservations },
  { key: "help", glyph: GlyphHelp },
  { key: "settings", glyph: GlyphSettings },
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
