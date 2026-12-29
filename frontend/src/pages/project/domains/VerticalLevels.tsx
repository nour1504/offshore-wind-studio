/**
 * The vertical grid: real.exe's automatic levels (auto_levels_opt = 2) or typed eta_levels, beside
 * the levels they give, in three dimensions (server, as real.exe: core/method/vertical.py): the
 * column, or the 3D view over the domains, opened by the icon at the top right. Under
 * the settings, three figures, or what real.exe would refuse (core/method/vertical_advice.py), with
 * its source and a verified correction when there is one.
 */
import { Button, SegmentedControl, Stack, Table, Textarea, Tooltip, UnstyledButton } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { IconAlertTriangle } from "@tabler/icons-react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { type ReactNode, useEffect, useMemo, useState } from "react";

import { post } from "../../../api/client";
import type { Case } from "../../../api/types";
import { defineMessages, useFormat, useT } from "../../../i18n";
import { ExampleFile } from "../../../ui/ExampleFile";
import { Fold } from "../../../ui/Fold";
import { type Glyph, GlyphCurtain, GlyphLevels3D } from "../../../ui/icons";
import { FieldLabel, NumberField } from "../../../ui/Inputs";
import { QueryView } from "../../../ui/States";
import { LevelsView } from "./LevelsView";

interface VerticalAnswer {
  error: string | null;
  levels: { number: number; eta: number; height_m: number; dz_m: number }[];
  mass_heights_m: number[];
  top_m?: number;
  turbines: {
    type: number;
    name: string;
    count: number;
    hub_height_m: number;
    rotor_diameter_m: number;
    levels_in_rotor: number;
  }[];
  time_series_levels?: number | null;
  time_series_top_m?: number | null;
  /** Checks of the settings (core/method/vertical_advice.py): why, the source, a verified correction */
  checks?: Check[];
}

interface Check {
  key: "real";
  ok: boolean;
  message: string;
  source: string;
  detail: string;
  changes: Partial<
    Record<"e_vert" | "p_top_requested" | "dzbot" | "dzstretch_s" | "dzstretch_u" | "max_dz", number>
  > | null;
}

const messages = defineMessages({
  en: {
    title: "Vertical levels",
    summary: "{n} levels · {p} hPa",
    automatic: "Automatic",
    byHand: "By hand",
    modeInfo:
      "Automatic: real.exe computes the levels (auto_levels_opt = 2). By hand: full eta levels typed in, from 1 at the ground to 0 at the top.",
    top: "Top",
    pressure: "Pressure",
    pressureInfo: "p_top_requested: pressure at the top of the model. The input data must reach it.",
    levels: "Levels",
    levelsInfo: "e_vert: number of full levels.",
    aloft: "Aloft",
    maxDz: "Max layer",
    maxDzInfo: "max_dz: real.exe stops if an upper layer exceeds 1.5 times this value.",
    stretching: "Stretching",
    stretchUInfo: "dzstretch_u: thickness ratio between two layers, aloft.",
    ground: "Near the ground",
    dzbot: "1st layer",
    dzbotInfo: "dzbot: from the ground to the 2nd level.",
    stretchSInfo: "dzstretch_s: thickness ratio between two layers, near the ground.",
    etaLevels: "Levels (eta)",
    etaInfo: "One value per line, from 1 (ground) to 0 (top), decreasing.",
    fromAutomatic: "Start from the automatic levels",
    count: "{n|level|levels}",
    firstLevel: "1st level",
    firstLevelInfo: "Wind, temperature",
    inRotor: "in the rotor",
    shown: "Height shown",
    whole: "Column",
    cube: "Levels in 3D",
    curtain: "Curtain",
    apply: "Apply",
    source: "Source: {source}",
    table: "Levels",
    number: "Level",
    eta: "eta",
    height: "Height (m)",
    dz: "Thickness (m)",
  },
  fr: {
    title: "Niveaux verticaux",
    summary: "{n} niveaux · {p} hPa",
    automatic: "Automatique",
    byHand: "À la main",
    modeInfo:
      "Automatique : real.exe calcule les niveaux (auto_levels_opt = 2). À la main : niveaux eta pleins saisis, de 1 au sol à 0 au sommet.",
    top: "Sommet",
    pressure: "Pression",
    pressureInfo: "p_top_requested : pression au sommet du modèle. Les données d'entrée doivent l'atteindre.",
    levels: "Niveaux",
    levelsInfo: "e_vert : nombre de niveaux pleins.",
    aloft: "En altitude",
    maxDz: "Couche max",
    maxDzInfo: "max_dz : real.exe s'arrête si une couche haute dépasse 1,5 fois cette valeur.",
    stretching: "Étirement",
    stretchUInfo: "dzstretch_u : rapport d'épaisseur entre deux couches, en altitude.",
    ground: "Près du sol",
    dzbot: "1re couche",
    dzbotInfo: "dzbot : du sol au 2e niveau.",
    stretchSInfo: "dzstretch_s : rapport d'épaisseur entre deux couches, près du sol.",
    etaLevels: "Niveaux (eta)",
    etaInfo: "Une valeur par ligne, de 1 (sol) à 0 (sommet), en décroissant.",
    fromAutomatic: "Partir des niveaux automatiques",
    count: "{n|niveau|niveaux}",
    firstLevel: "1er niveau",
    firstLevelInfo: "Vent, température",
    inRotor: "dans le rotor",
    shown: "Hauteur montrée",
    whole: "Colonne",
    cube: "Niveaux en 3D",
    curtain: "Rideau",
    apply: "Appliquer",
    source: "Source : {source}",
    table: "Niveaux",
    number: "Niveau",
    eta: "eta",
    height: "Hauteur (m)",
    dz: "Épaisseur (m)",
  },
});

function useVertical(draft: Case) {
  const [debounced] = useDebouncedValue(draft, 300);
  return useQuery({
    queryKey: [
      "method-vertical",
      debounced.grid,
      debounced.dynamics,
      debounced.namelist_input,
      debounced.turbine_types,
      debounced.farms,
      debounced.time_series,
    ],
    queryFn: () => post<VerticalAnswer>("/api/method/vertical", debounced),
    retry: false,
    placeholderData: keepPreviousData,
  });
}

type Changes = NonNullable<Check["changes"]>;

/** What real.exe would refuse, in the place of the figures: why, its source in the tooltip, and a
    verified correction to apply. */
function Refusal({
  text,
  check,
  onApply,
}: {
  text: string;
  check: Check | undefined;
  onApply: (changes: Changes) => void;
}) {
  const t = useT(messages);
  const f = useFormat();
  // The correction in keywords: "33 niveaux", "couche max 1000 m"
  const values: Record<string, (v: number) => string> = {
    e_vert: (v) => `${f.number(v, 0)} ${t("count", { n: v })}`,
    p_top_requested: (v) => `${t("top").toLowerCase()} ${f.number(v / 100, 0)} hPa`,
    dzbot: (v) => `${t("dzbot").toLowerCase()} ${f.number(v, 0)} m`,
    dzstretch_s: (v) => `${t("stretching").toLowerCase()} ${f.number(v, 2)}`,
    dzstretch_u: (v) => `${t("stretching").toLowerCase()} ${f.number(v, 2)}`,
    max_dz: (v) => `${t("maxDz").toLowerCase()} ${f.number(v, 0)} m`,
  };
  const changes = check?.changes;
  const correction =
    changes &&
    Object.entries(changes)
      .map(([key, value]) => values[key]?.(value) ?? key)
      .join(" · ");
  return (
    <div className="ows-levels-figures is-refusal" role="status">
      <IconAlertTriangle size={19} stroke={1.7} aria-hidden />
      <span>
        <FieldLabel
          label={correction ? `${text} → ${correction}` : text}
          info={check && [check.detail, t("source", { source: check.source })].filter(Boolean).join(" ")}
        />
      </span>
      {changes && (
        <Button size="compact-sm" variant="default" onClick={() => onApply(changes)}>
          {t("apply")}
        </Button>
      )}
    </div>
  );
}

/** Levels typed by hand: the eta values, read when the field is left. */
function TypedLevels({
  levels,
  automatic,
  onLevels,
}: {
  levels: number[];
  automatic: number[];
  onLevels: (levels: number[]) => void;
}) {
  const t = useT(messages);
  const [text, setText] = useState(levels.join("\n"));
  useEffect(() => setText(levels.join("\n")), [levels]);
  const read = (value: string) =>
    value
      .split(/\r?\n/)
      .filter((line) => !line.trim().startsWith("#"))
      .join(" ")
      .split(/[\s,;]+/)
      .filter(Boolean)
      .map(Number)
      .filter(Number.isFinite);
  // What is kept is written again in its own form, even when the levels stay the same
  const take = (values: number[]) => {
    setText(values.join("\n"));
    onLevels(values);
  };
  const keep = (value: string) => {
    const values = read(value);
    if (values.length >= 3) take(values);
    else setText(levels.join("\n"));
  };
  return (
    <div className="ows-levels-typed">
      <Textarea
        label={<FieldLabel label={t("etaLevels")} info={t("etaInfo")} />}
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
        onBlur={() => keep(text)}
      />
      <div>
        {automatic.length > 2 && (
          <Button size="xs" variant="default" onClick={() => take(automatic)}>
            {t("fromAutomatic")}
          </Button>
        )}
        <ExampleFile files={["niveaux-eta.txt"]} onUse={keep} />
      </div>
    </div>
  );
}

/** Two settings that act on the same part of the column, beside its name. */
function Row({ name, under, children }: { name: string; under?: string; children: ReactNode }) {
  return (
    <div className="ows-levels-row">
      <div className="ows-levels-name">
        {name}
        {under && <span>{under}</span>}
      </div>
      {children}
    </div>
  );
}

/** A view turned on and off, beside the heights. */
function ViewButton({
  icon: Icon,
  label,
  on,
  hidden,
  onToggle,
}: {
  icon: Glyph;
  label: string;
  on: boolean;
  hidden?: boolean;
  onToggle: () => void;
}) {
  return (
    <Tooltip label={label}>
      <UnstyledButton
        className="ows-levels-view"
        aria-label={label}
        aria-pressed={on}
        tabIndex={hidden ? -1 : undefined}
        onClick={onToggle}
      >
        <Icon size={20} stroke={1.6} />
      </UnstyledButton>
    </Tooltip>
  );
}

/** Heights offered for the drawing besides the whole column, in metres */
const RANGES = [1000, 5000];

export function VerticalLevels({ draft, update }: { draft: Case; update: (change: (c: Case) => void) => void }) {
  const t = useT(messages);
  const f = useFormat();
  const grid = draft.grid;
  const vertical = useVertical(draft);
  const [range, setRange] = useState(RANGES[0]);
  const [cube, setCube] = useState(false);
  const [curtain, setCurtain] = useState(true);
  const answer = vertical.data && !vertical.data.error && vertical.data.levels.length > 1 ? vertical.data : null;
  // Settings real.exe would refuse give no level: the drawing keeps the last ones
  const [last, setLast] = useState<VerticalAnswer | null>(null);
  if (answer && answer !== last) setLast(answer);
  const drawn = answer ?? last;
  const typed = grid.eta_levels ?? null;
  // The automatic levels last computed, to start typing from them
  const [automatic, setAutomatic] = useState<number[]>([]);
  useEffect(() => {
    if (!typed && answer) setAutomatic(answer.levels.map((level) => Number(level.eta.toFixed(6))));
  }, [typed, answer]);
  const heights = useMemo(() => drawn?.levels.map((level) => level.height_m) ?? [], [drawn]);
  // Heights offered: those under the top of the model, then the whole column
  const top = heights.at(-1) ?? 0;
  const ranges = RANGES.filter((value) => value < top);
  const shown = ranges.includes(range) ? range : top;
  // The turbine drawn: the type most used in the project, the one the figure is about
  const turbines = [...(drawn?.turbines ?? [])].sort((a, b) => b.count - a.count);
  const turbine = turbines[0] ?? null;
  const firstMass = answer?.mass_heights_m[0];
  const setLevels = (levels: number[] | null) =>
    update((c) => {
      c.grid.eta_levels = levels;
      if (levels) c.grid.e_vert = levels.length;
    });
  const apply = (changes: Changes) =>
    update((c) => {
      for (const [key, value] of Object.entries(changes)) {
        if (value === undefined) continue;
        if (key === "e_vert") c.grid.e_vert = Math.round(value);
        else (c.grid as unknown as Record<string, number>)[key] = value;
      }
    });
  const figures = (
    <div className="ows-levels-figures">
      <div>
        <b>{f.number(answer?.levels.length ?? grid.e_vert, 0)}</b>
        <span>{t("count", { n: answer?.levels.length ?? grid.e_vert })}</span>
      </div>
      <Tooltip label={t("firstLevelInfo")}>
        <div>
          <b>
            {firstMass === undefined ? (
              "–"
            ) : (
              <>
                {f.number(firstMass, firstMass < 10 ? 1 : 0)}
                <small>m</small>
              </>
            )}
          </b>
          <span>{t("firstLevel")}</span>
        </div>
      </Tooltip>
      <Tooltip
        disabled={turbines.length < 2}
        label={turbines.map((item) => `${item.name} : ${f.number(item.levels_in_rotor, 0)}`).join(" · ")}
      >
        <div className="is-rotor">
          <b>{turbine ? f.number(turbine.levels_in_rotor, 0) : "–"}</b>
          <span>{t("inRotor")}</span>
        </div>
      </Tooltip>
    </div>
  );
  return (
    <Fold title={t("title")} aside={t("summary", { n: grid.e_vert, p: f.number(grid.p_top_requested / 100, 0) })} lazy>
      <Stack gap="xl">
        {/* Two columns of the same size: the settings and their figures, the levels they give */}
        <div className="ows-levels-frame">
          <div className="ows-levels">
            <div className="ows-levels-card">
              <SegmentedControl
                fullWidth
                aria-label={t("title")}
                title={t("modeInfo")}
                value={typed ? "hand" : "auto"}
                onChange={(value) =>
                  setLevels(value === "hand" ? (automatic.length > 2 ? automatic : [1, 0.5, 0]) : null)
                }
                data={[
                  { value: "auto", label: t("automatic") },
                  { value: "hand", label: t("byHand") },
                ]}
              />
              <div className="ows-levels-rows">
                <Row name={t("top")} under={top ? `${f.number(top / 1000, 1)} km` : undefined}>
                  <NumberField
                    label={t("pressure")}
                    info={t("pressureInfo")}
                    unit="hPa"
                    min={1}
                    max={300}
                    decimalScale={1}
                    commitOnBlur
                    value={grid.p_top_requested / 100}
                    onValue={(v) => update((c) => void (c.grid.p_top_requested = v * 100))}
                  />
                  <NumberField
                    label={t("levels")}
                    info={t("levelsInfo")}
                    min={3}
                    allowDecimal={false}
                    commitOnBlur
                    readOnly={!!typed}
                    value={grid.e_vert}
                    onValue={(v) => update((c) => void (c.grid.e_vert = v))}
                  />
                </Row>
                {typed ? (
                  <TypedLevels levels={typed} automatic={automatic} onLevels={setLevels} />
                ) : (
                  <>
                    <Row name={t("aloft")}>
                      <NumberField
                        label={t("maxDz")}
                        info={t("maxDzInfo")}
                        unit="m"
                        min={1}
                        commitOnBlur
                        value={grid.max_dz}
                        onValue={(v) => update((c) => void (c.grid.max_dz = v))}
                      />
                      <NumberField
                        label={t("stretching")}
                        info={t("stretchUInfo")}
                        min={1}
                        decimalScale={3}
                        step={0.05}
                        commitOnBlur
                        value={grid.dzstretch_u}
                        onValue={(v) => update((c) => void (c.grid.dzstretch_u = v))}
                      />
                    </Row>
                    <Row name={t("ground")}>
                      <NumberField
                        label={t("dzbot")}
                        info={t("dzbotInfo")}
                        unit="m"
                        min={1}
                        commitOnBlur
                        value={grid.dzbot}
                        onValue={(v) => update((c) => void (c.grid.dzbot = v))}
                      />
                      <NumberField
                        label={t("stretching")}
                        info={t("stretchSInfo")}
                        min={1}
                        decimalScale={3}
                        step={0.05}
                        commitOnBlur
                        value={grid.dzstretch_s}
                        onValue={(v) => update((c) => void (c.grid.dzstretch_s = v))}
                      />
                    </Row>
                  </>
                )}
              </div>
              {vertical.data?.error ? (
                <Refusal
                  text={vertical.data.checks?.find((check) => !check.ok)?.message ?? vertical.data.error}
                  check={vertical.data.checks?.find((check) => !check.ok)}
                  onApply={apply}
                />
              ) : (
                figures
              )}
            </div>
            <div className="ows-levels-card">
              <div className="ows-levels-bar">
                <SegmentedControl
                  fullWidth
                  aria-label={t("shown")}
                  value={ranges.includes(shown) ? String(shown) : "all"}
                  onChange={(value) => setRange(value === "all" ? 0 : Number(value))}
                  data={[
                    ...ranges.map((value) => ({ value: String(value), label: `${value / 1000} km` })),
                    { value: "all", label: t("whole") },
                  ]}
                />
                <div className="ows-levels-slot" data-on={cube || undefined} aria-hidden={!cube}>
                  <ViewButton
                    icon={GlyphCurtain}
                    label={t("curtain")}
                    on={curtain}
                    hidden={!cube}
                    onToggle={() => setCurtain(!curtain)}
                  />
                </div>
                <ViewButton icon={GlyphLevels3D} label={t("cube")} on={cube} onToggle={() => setCube(!cube)} />
              </div>
              <QueryView query={vertical}>
                {() =>
                  drawn ? (
                    <LevelsView
                      heights={heights}
                      middles={drawn.mass_heights_m}
                      rotor={turbine}
                      shown={shown}
                      cube={cube}
                      curtain={curtain}
                      domains={grid.domains}
                    />
                  ) : null
                }
              </QueryView>
            </div>
          </div>
        </div>
        {answer && (
          <Fold title={t("table")} aside={String(answer.levels.length)}>
            <Table.ScrollContainer minWidth={420}>
              <Table striped withTableBorder fz="xs">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{t("number")}</Table.Th>
                    <Table.Th>{t("eta")}</Table.Th>
                    <Table.Th>{t("height")}</Table.Th>
                    <Table.Th>{t("dz")}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {answer.levels.map((level) => (
                    <Table.Tr key={level.number}>
                      <Table.Td>{level.number}</Table.Td>
                      <Table.Td ff="monospace">{level.eta.toFixed(4)}</Table.Td>
                      <Table.Td>{f.number(level.height_m, 1)}</Table.Td>
                      <Table.Td>{level.number > 1 ? f.number(level.dz_m, 1) : "–"}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Fold>
        )}
      </Stack>
    </Fold>
  );
}
