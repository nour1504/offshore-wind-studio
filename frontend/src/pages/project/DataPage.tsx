import {
  Alert,
  Anchor,
  Box,
  Group,
  Input,
  List,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import { IconKey } from "@tabler/icons-react";
import { type FocusEvent, type PointerEvent, useState } from "react";

import { useWindowPlan } from "../../api/method";
import { useSettings } from "../../api/system";
import type { GribInput, Grouping, InputSource } from "../../api/types";
import { useFieldIssue, useLoadedDraft } from "../../app/CaseDraft";
import { sectionMessages } from "../../app/sections";
import { defineMessages, hoursBetween, useFormat, useT } from "../../i18n";
import { href } from "../../router";
import { Fold } from "../../ui/Fold";
import { GlyphArrowRight, GlyphInfo } from "../../ui/icons";
import { FieldLabel, NumberField } from "../../ui/Inputs";
import { Page, type PageAbout } from "../../ui/Page";
import { QueryView, SEVERITY_ICONS } from "../../ui/States";
import { DateField } from "./data/DateDial";
import { Examination } from "./data/Examination";
import { OwnFiles } from "./data/OwnFiles";
import { type Marked, WindowStairs } from "./data/stairs/WindowStairs";

/** The help of the page, opened from its emblem: plain text, then what it writes. */
const ABOUT: PageAbout = {
  fr: {
    text: "La période à simuler et les données météo qui la nourrissent : début, fin, pas des données, source, température de la mer et sol. La période est découpée en fenêtres de calcul, indépendantes avec chacune son spin-up, ou enchaînées par un restart de WRF après un seul spin-up.",
    writes: [
      { file: "namelist.wps", group: "&share · &metgrid", names: "start_date, end_date, interval_seconds, fg_name" },
      {
        file: "namelist.input",
        group: "&time_control · &physics",
        names:
          "start_*, end_*, run_*, interval_seconds, restart, restart_interval, auxinput4_inname, auxinput4_interval, io_form_auxinput4, sst_update",
      },
    ],
  },
  en: {
    text: "The period to simulate and the weather data that feed it: start, end, data step, source, sea temperature and soil. The period is split into calculation windows, either independent, each with its spin-up, or chained by a WRF restart after a single spin-up.",
    writes: [
      { file: "namelist.wps", group: "&share · &metgrid", names: "start_date, end_date, interval_seconds, fg_name" },
      {
        file: "namelist.input",
        group: "&time_control · &physics",
        names:
          "start_*, end_*, run_*, interval_seconds, restart, restart_interval, auxinput4_inname, auxinput4_interval, io_form_auxinput4, sst_update",
      },
    ],
  },
};

const messages = defineMessages({
  en: {
    period: "Period",
    start: "Start (UTC)",
    end: "End (UTC)",
    interval: "Boundary data every",
    intervalInfo: "Interval between two data times: 6 h for GFS, down to 1 h for ERA5.",
    spinUpInfo: "Hours simulated before the start of the period. Not kept.",
    source: "Weather data",
    gfs: "GFS (NOAA)",
    era5: "ERA5 (Copernicus)",
    grib: "My own files",
    ownShort: "Files",
    cdsMissing: "Your Copernicus (CDS) access token is not set yet.",
    cdsOk: "Copernicus (CDS) access token set.",
    settings: "Settings",
    sst: "Sea temperature (SST)",
    fromInput: "The one in the weather data",
    separate: "A dedicated SST file",
    update: "Let the sea temperature change during the calculation",
    updateInfo: "Without update, WRF keeps the initial SST. Recommended beyond a few days.",
    updateEvery: "Update every",
    updateEveryInfo: "Empty: same interval as the weather data.",
    issues: "To check",
    windowsTitle: "Calculation windows",
    length: "Length of a window",
    lengthInfo: "72 h maximum. A shorter period is simulated in one run.",
    chain: "Windows",
    independent: "Independent",
    chained: "Chained",
    spinUp: "Spin-up",
    storeBy: "Store the outputs by",
    weekFit: "{best} h advised",
    independentHint: "Each with its own spin-up, from the last to the first",
    chainedHint: "One spin-up, each carries on the previous one (WRF restart)",
    storeByInfo: "Outputs are stored by block, then assembled over the period. A window stays within one block.",
    month: "Month",
    quarter: "3 months",
    week: "Week",
    window: "Window",
    calcs: "{n|calculation|calculations}",
    other: "Other",
    land: "Land surface (soil)",
    landNone: "The one in the weather data",
    landOwn: "A dedicated source (e.g. ERA5-Land)",
    landPrefix: "Name of the source in WPS",
    landPrefixInfo:
      "Prefix of the intermediate files (fg_name). Read after the weather data: its fields replace theirs.",
  },
  fr: {
    period: "Période",
    start: "Début (UTC)",
    end: "Fin (UTC)",
    interval: "Données aux frontières toutes les",
    intervalInfo: "Intervalle entre deux échéances des données : 6 h pour GFS, jusqu'à 1 h pour ERA5.",
    spinUpInfo: "Heures simulées avant le début de la période. Non conservées.",
    source: "Données météo",
    gfs: "GFS (NOAA)",
    era5: "ERA5 (Copernicus)",
    grib: "Mes propres fichiers",
    ownShort: "Fichiers",
    cdsMissing: "Le jeton d'accès Copernicus (CDS) n'est pas encore réglé.",
    cdsOk: "Jeton d'accès Copernicus (CDS) réglé.",
    settings: "Paramètres",
    sst: "Température de la mer (SST)",
    fromInput: "Celle des données météo",
    separate: "Un fichier SST dédié",
    update: "Faire évoluer la température de la mer pendant le calcul",
    updateInfo: "Sans mise à jour, WRF garde la SST initiale. Recommandé au-delà de quelques jours.",
    updateEvery: "Mise à jour toutes les",
    updateEveryInfo: "Vide : même intervalle que les données météo.",
    issues: "À vérifier",
    windowsTitle: "Fenêtres de calcul",
    length: "Durée d'une fenêtre",
    lengthInfo: "72 h maximum. Une période plus courte est simulée en une seule fois.",
    chain: "Fenêtres",
    independent: "Indépendantes",
    chained: "Enchaînées",
    spinUp: "Spin-up",
    storeBy: "Ranger les sorties par",
    weekFit: "{best} h conseillées",
    independentHint: "Chacune son spin-up, de la dernière à la première",
    chainedHint: "Un seul spin-up, chacune reprend la précédente (restart de WRF)",
    storeByInfo:
      "Les sorties sont rangées par bloc puis assemblées sur la période. Une fenêtre reste dans un seul bloc.",
    month: "Mois",
    quarter: "3 mois",
    week: "Semaine",
    window: "Fenêtre",
    calcs: "{n|calcul|calculs}",
    other: "Autre",
    land: "Surface terrestre (sol)",
    landNone: "Celle des données météo",
    landOwn: "Une source dédiée (ex. ERA5-Land)",
    landPrefix: "Nom de la source dans WPS",
    landPrefixInfo:
      "Préfixe des fichiers intermédiaires (fg_name). Lu après les données météo : ses champs remplacent les leurs.",
  },
});

const emptyGrib = (vtable: string): GribInput => ({ folder: "", pattern: "*", vtable, custom_vtable: "" });

const INPUT_WORDS = ["Input", "SST", "sea surface", "ERA5", "GFS", "usemonalb"];
// Window lengths that cut a week (168 h) evenly and stay within 72 h
const WEEK_FITS = [24, 42, 56];

const PRESETS = [6, 12, 24];
const GROUPINGS: Grouping[] = ["month", "quarter", "week", "window"];

/** The calculation windows: the drawing of the plan, then its settings only, on one line. */
function WindowsFold() {
  const t = useT(messages);
  const { draft, update } = useLoadedDraft();
  const plan = useWindowPlan(draft);
  const count = plan.data?.windows.length;
  const split = count !== undefined && count > 1;
  // The setting under the pointer, or being typed, is shown on the staircase
  const [marked, setMarked] = useState<Marked>(null);
  const marks = (name: Marked) => ({
    onPointerEnter: () => setMarked(name),
    onPointerLeave: (event: PointerEvent<HTMLElement>) => {
      if (!event.currentTarget.querySelector(":focus-visible")) setMarked(null);
    },
    onFocus: (event: FocusEvent<HTMLElement>) => {
      if (event.target.matches(":focus-visible")) setMarked(name);
    },
    onBlur: () => setMarked(null),
  });
  // By week, a window length that cuts a week evenly (else one short run a week)
  const length = draft.windows.useful_hours;
  const weekAdvice =
    split && draft.windows.grouping === "week" && 168 % length !== 0
      ? WEEK_FITS.reduce((best, h) => (Math.abs(h - length) < Math.abs(best - length) ? h : best), WEEK_FITS[0])
      : null;
  const spinUp = draft.spin_up_hours;
  const preset = PRESETS.includes(spinUp);
  const hinted = (label: string, hint: string) => (
    <Tooltip label={hint}>
      <span>{label}</span>
    </Tooltip>
  );
  return (
    <Fold
      title={t("windowsTitle")}
      value={count ?? "–"}
      unit={count !== undefined ? t("calcs", { n: count }) : undefined}
      ownValue
      lazy
    >
      <QueryView query={plan}>{(windows) => <WindowStairs plan={windows} marked={marked} />}</QueryView>
      <div className="ows-stairs-fields" data-split={split || undefined}>
        <div {...marks("length")}>
          <NumberField
            label={t("length")}
            info={t("lengthInfo")}
            unit="h"
            min={1}
            allowDecimal={false}
            field="windows.useful_hours"
            value={length}
            onValue={(h) =>
              update((c) => {
                c.windows.useful_hours = h;
              })
            }
          />
          {weekAdvice !== null && (
            <UnstyledButton
              className="ows-advice"
              onClick={() =>
                update((c) => {
                  c.windows.useful_hours = weekAdvice;
                })
              }
            >
              <GlyphArrowRight size={12} stroke={2} /> {t("weekFit", { best: weekAdvice })}
            </UnstyledButton>
          )}
        </div>
        <div {...marks("spin")}>
          <Input.Label component="div">
            <FieldLabel label={t("spinUp")} info={t("spinUpInfo")} />
          </Input.Label>
          <SegmentedControl
            fullWidth
            aria-label={t("spinUp")}
            data={[
              ...PRESETS.map((h) => ({ value: String(h), label: `${h} h` })),
              { value: "other", label: t("other") },
            ]}
            value={preset ? String(spinUp) : "other"}
            onChange={(value) =>
              update((c) => {
                c.spin_up_hours = value === "other" ? (preset ? 18 : c.spin_up_hours) : Number(value);
              })
            }
          />
          {!preset && (
            <NumberField
              className="ows-stairs-other"
              aria-label={t("spinUp")}
              unit="h"
              min={1}
              allowDecimal={false}
              value={spinUp}
              onValue={(h) =>
                update((c) => {
                  c.spin_up_hours = h;
                })
              }
            />
          )}
        </div>
        {split && (
          <>
            <div>
              <Input.Label component="div">{t("chain")}</Input.Label>
              <SegmentedControl
                fullWidth
                aria-label={t("chain")}
                value={draft.windows.restart ? "chained" : "independent"}
                onChange={(value) =>
                  update((c) => {
                    c.windows.restart = value === "chained";
                  })
                }
                data={[
                  { value: "independent", label: hinted(t("independent"), t("independentHint")) },
                  { value: "chained", label: hinted(t("chained"), t("chainedHint")) },
                ]}
              />
            </div>
            <Select
              label={<FieldLabel label={t("storeBy")} info={t("storeByInfo")} />}
              allowDeselect={false}
              value={draft.windows.grouping}
              onChange={(value) =>
                value &&
                update((c) => {
                  c.windows.grouping = value;
                })
              }
              data={GROUPINGS.map((g) => ({ value: g, label: t(g) }))}
            />
          </>
        )}
      </div>
    </Fold>
  );
}

export default function DataPage() {
  const t = useT(messages);
  const ts = useT(sectionMessages);
  const f = useFormat();
  const { draft, update, issues } = useLoadedDraft();
  const settings = useSettings();

  const hours = hoursBetween(draft.period.start, draft.period.end);
  const boundaryHours = draft.period.interval_seconds / 3600;
  const relevant = issues.filter((i) => !i.field && INPUT_WORDS.some((w) => i.message.includes(w)));
  const periodIssue = useFieldIssue("period");
  const sourceIssue = useFieldIssue("input_source");
  // The name of a source, short enough to stand in large type
  const short = (source: InputSource) => (source === "grib" ? t("ownShort") : source.toUpperCase());

  return (
    <Page title={ts("project.data")} about={ABOUT}>
      <Fold title={t("period")} value={Number.isFinite(hours) && hours > 0 ? f.number(hours, 0) : "–"} unit="h">
        <Stack gap="xl">
          <SimpleGrid cols={{ base: 1, sm: 2, xl: 3 }} spacing="xl">
            <DateField
              label={t("start")}
              value={draft.period.start}
              onChange={(value) =>
                update((c) => {
                  c.period.start = value;
                })
              }
            />
            <DateField
              label={t("end")}
              error={periodIssue?.text}
              value={draft.period.end}
              onChange={(value) =>
                update((c) => {
                  c.period.end = value;
                })
              }
            />
            <NumberField
              label={t("interval")}
              info={t("intervalInfo")}
              unit="h"
              min={1}
              value={boundaryHours}
              onValue={(v) =>
                update((c) => {
                  c.period.interval_seconds = Math.round(v * 3600);
                })
              }
            />
          </SimpleGrid>
        </Stack>
      </Fold>

      <WindowsFold />

      <Fold title={t("source")} value={short(draft.input_source)}>
        <Stack gap="lg">
          <SegmentedControl
            value={draft.input_source}
            onChange={(value) =>
              update((c) => {
                c.input_source = value;
                if (value === "grib" && !c.grib) c.grib = emptyGrib("Vtable.ECMWF");
              })
            }
            data={[
              { value: "gfs", label: t("gfs") },
              { value: "era5", label: t("era5") },
              { value: "grib", label: t("grib") },
            ]}
            fullWidth
            maw={560}
          />
          {sourceIssue && (
            <Text size="xs" c={sourceIssue.severity === "error" ? "red" : "orange"} mt={-8}>
              {sourceIssue.text}
            </Text>
          )}
          {draft.input_source === "era5" && (
            <Stack gap="xs">
              {settings.data && (
                <Group gap={6}>
                  <IconKey
                    size={16}
                    color={
                      settings.data.cds_key_configured ? "var(--mantine-color-teal-6)" : "var(--mantine-color-orange-6)"
                    }
                  />
                  <Text size="sm">{settings.data.cds_key_configured ? t("cdsOk") : t("cdsMissing")}</Text>
                  {!settings.data.cds_key_configured && (
                    <Anchor href={href("settings")} size="sm">
                      {t("settings")}
                    </Anchor>
                  )}
                </Group>
              )}
            </Stack>
          )}
          {draft.input_source === "grib" && draft.grib && (
            <Stack>
              <OwnFiles
                value={draft.grib}
                defaultVtable="Vtable.ECMWF"
                onChange={(value) =>
                  update((c) => {
                    c.grib = value;
                  })
                }
              />
              <Examination
                role="atmosphere"
                onUseVtable={(name) =>
                  update((c) => {
                    if (c.grib) c.grib.vtable = name;
                  })
                }
              />
            </Stack>
          )}
        </Stack>
      </Fold>

      <Fold title={t("sst")} value={draft.sea_surface.source === "grib" ? t("ownShort") : short(draft.input_source)}>
        <Stack gap="lg">
          <SegmentedControl
            value={draft.sea_surface.source}
            onChange={(value) =>
              update((c) => {
                c.sea_surface.source = value;
                if (value === "grib" && !c.sea_surface.grib) c.sea_surface.grib = emptyGrib("Vtable.SST");
              })
            }
            data={[
              { value: "input", label: t("fromInput") },
              { value: "grib", label: t("separate") },
            ]}
            fullWidth
            maw={560}
          />
          {draft.sea_surface.source === "grib" && draft.sea_surface.grib && (
            <Box>
              <Stack>
                <OwnFiles
                  value={draft.sea_surface.grib}
                  defaultVtable="Vtable.SST"
                  onChange={(value) =>
                    update((c) => {
                      c.sea_surface.grib = value;
                    })
                  }
                />
                <Examination
                  role="sst"
                  onUseVtable={(name) =>
                    update((c) => {
                      if (c.sea_surface.grib) c.sea_surface.grib.vtable = name;
                    })
                  }
                />
              </Stack>
            </Box>
          )}
          <Group align="flex-end" gap="lg">
            <Switch
              label={<FieldLabel label={t("update")} info={t("updateInfo")} />}
              checked={draft.sea_surface.update}
              onChange={(e) => {
                const on = e.currentTarget.checked;
                update((c) => {
                  c.sea_surface.update = on;
                });
              }}
            />
            {draft.sea_surface.update && (
              <NumberField
                label={t("updateEvery")}
                info={t("updateEveryInfo")}
                unit="min"
                placeholder={String(draft.period.interval_seconds / 60)}
                min={1}
                w={200}
                field="sea_surface.update_interval_minutes"
                value={draft.sea_surface.update_interval_minutes}
                onValue={(v) =>
                  update((c) => {
                    c.sea_surface.update_interval_minutes = v;
                  })
                }
                onClear={() =>
                  update((c) => {
                    c.sea_surface.update_interval_minutes = null;
                  })
                }
              />
            )}
          </Group>
        </Stack>
      </Fold>

      <Fold title={t("land")} value={draft.land ? draft.land.prefix || "–" : short(draft.input_source)}>
        <Stack gap="lg">
          <SegmentedControl
            value={draft.land ? "own" : "none"}
            onChange={(value) =>
              update((c) => {
                c.land = value === "own" ? { ...emptyGrib("Vtable.ECMWF"), prefix: "ERA5LAND" } : null;
              })
            }
            data={[
              { value: "none", label: t("landNone") },
              { value: "own", label: t("landOwn") },
            ]}
            fullWidth
            maw={560}
          />
          {draft.land && (
            <Stack>
              <TextInput
                label={<FieldLabel label={t("landPrefix")} info={t("landPrefixInfo")} />}
                value={draft.land.prefix}
                maw={240}
                onChange={(e) => {
                  const prefix = e.currentTarget.value.replace(/[^A-Za-z0-9_]/g, "").slice(0, 16);
                  update((c) => {
                    if (c.land) c.land.prefix = prefix;
                  });
                }}
              />
              <OwnFiles
                value={draft.land}
                defaultVtable="Vtable.ECMWF"
                onChange={(value) =>
                  update((c) => {
                    if (c.land) c.land = { ...value, prefix: c.land.prefix };
                  })
                }
              />
            </Stack>
          )}
        </Stack>
      </Fold>

      {relevant.length > 0 && (
        <Fold title={t("issues")} value={relevant.length}>
          <Alert color={relevant.some((i) => i.severity === "error") ? "red" : "orange"} icon={<GlyphInfo size={18} />}>
            <List spacing={4} size="sm">
              {relevant.map((issue, i) => (
                <List.Item key={i} icon={SEVERITY_ICONS[issue.severity]}>
                  {issue.message}
                </List.Item>
              ))}
            </List>
          </Alert>
        </Fold>
      )}
    </Page>
  );
}
