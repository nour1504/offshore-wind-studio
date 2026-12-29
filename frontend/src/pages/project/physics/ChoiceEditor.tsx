/**
 * The main physics choices as menus of named options instead of WRF's numbers. One choice
 * applies to every domain; options set differently per domain keep one menu per domain.
 */
import { Group, SegmentedControl, Select, type SelectProps, Text } from "@mantine/core";
import type { ReactNode } from "react";

import type { NamelistValue, OptionSchema } from "../../../api/types";
import { defineMessages, useLang, useT } from "../../../i18n";
import { GlyphFold } from "../../../ui/icons";
import { Term, type TermId } from "../../../ui/Term";
import { messages } from "./messages";
import { NamelistRow, OptionInfo } from "./NamelistTable";

/** The usual WRF 4.8 values of each option, in the order shown. */
export const CHOICES: Record<string, number[]> = {
  mp_physics: [0, 3, 4, 6, 8, 10, 16, 28],
  ra_lw_physics: [0, 1, 4, 5],
  ra_sw_physics: [0, 1, 2, 4, 5],
  sf_sfclay_physics: [1, 2, 5, 91],
  sf_surface_physics: [0, 1, 2, 3, 4, 5, 7, 8],
  bl_pbl_physics: [0, 1, 2, 5, 7, 8, 11],
  cu_physics: [0, 1, 2, 3, 5, 6, 11, 16],
  diff_opt: [0, 1, 2],
  km_opt: [1, 2, 3, 4],
  damp_opt: [0, 1, 2, 3],
  w_damping: [0, 1],
};

const TERMS: Record<string, TermId> = {
  mp_physics: "microphysics",
  ra_lw_physics: "radiation",
  ra_sw_physics: "radiation",
  sf_surface_physics: "landSurface",
  bl_pbl_physics: "pbl",
  cu_physics: "cumulus",
};

const choiceMessages = defineMessages({
  en: {
    differs: "Different per domain",
    domain: "Domain {n}",
    recommended: "recommended",
    farmsNeed: "needed by the wind farms",
    forced: "Priority value from the namelist editor.",
    enabled: "On",
    disabled: "Off",
    names: {
      mp_physics: {
        0: "None (no clouds)",
        3: "WSM3 (simple)",
        4: "WSM5",
        6: "WSM6",
        8: "Thompson",
        10: "Morrison",
        16: "WDM6",
        28: "Thompson with aerosols",
      },
      ra_lw_physics: { 0: "None", 1: "RRTM", 4: "RRTMG", 5: "Goddard" },
      ra_sw_physics: { 0: "None", 1: "Dudhia (simple)", 2: "Goddard", 4: "RRTMG", 5: "Goddard (new)" },
      sf_sfclay_physics: { 1: "Revised MM5", 2: "Eta (Janjić)", 5: "MYNN", 91: "Old MM5" },
      sf_surface_physics: {
        0: "None",
        1: "Thermal diffusion (simple)",
        2: "Noah",
        3: "RUC",
        4: "Noah-MP",
        5: "CLM4",
        7: "Pleim-Xiu",
        8: "SSiB",
      },
      bl_pbl_physics: { 0: "None", 1: "YSU", 2: "MYJ", 5: "MYNN", 7: "ACM2", 8: "BouLac", 11: "Shin-Hong" },
      cu_physics: {
        0: "Off (cells under ~4 km)",
        1: "Kain-Fritsch",
        2: "Betts-Miller-Janjić",
        3: "Grell-Freitas",
        5: "Grell 3D",
        6: "Tiedtke",
        11: "Multi-scale Kain-Fritsch",
        16: "New Tiedtke",
      },
      diff_opt: { 0: "None", 1: "Along model levels (simple)", 2: "In physical space (full)" },
      km_opt: { 1: "Constant", 2: "1.5-order TKE (3D)", 3: "Smagorinsky 3D", 4: "Smagorinsky horizontal" },
      damp_opt: {
        0: "None",
        1: "Diffusive layer",
        2: "Rayleigh (idealized cases)",
        3: "Implicit Rayleigh on vertical wind",
      },
      w_damping: { 0: "Off", 1: "On" },
    },
  },
  fr: {
    differs: "Différent selon les domaines",
    domain: "Domaine {n}",
    recommended: "conseillé",
    farmsNeed: "nécessaire aux parcs éoliens",
    forced: "Valeur prioritaire de l'éditeur des namelists.",
    enabled: "Activée",
    disabled: "Désactivée",
    names: {
      mp_physics: {
        0: "Aucune (pas de nuages)",
        3: "WSM3 (simple)",
        4: "WSM5",
        6: "WSM6",
        8: "Thompson",
        10: "Morrison",
        16: "WDM6",
        28: "Thompson avec aérosols",
      },
      ra_lw_physics: { 0: "Aucun", 1: "RRTM", 4: "RRTMG", 5: "Goddard" },
      ra_sw_physics: { 0: "Aucun", 1: "Dudhia (simple)", 2: "Goddard", 4: "RRTMG", 5: "Goddard (nouveau)" },
      sf_sfclay_physics: { 1: "MM5 révisé", 2: "Eta (Janjić)", 5: "MYNN", 91: "Ancien MM5" },
      sf_surface_physics: {
        0: "Aucun",
        1: "Diffusion thermique (simple)",
        2: "Noah",
        3: "RUC",
        4: "Noah-MP",
        5: "CLM4",
        7: "Pleim-Xiu",
        8: "SSiB",
      },
      bl_pbl_physics: { 0: "Aucune", 1: "YSU", 2: "MYJ", 5: "MYNN", 7: "ACM2", 8: "BouLac", 11: "Shin-Hong" },
      cu_physics: {
        0: "Désactivé (mailles < 4 km)",
        1: "Kain-Fritsch",
        2: "Betts-Miller-Janjić",
        3: "Grell-Freitas",
        5: "Grell 3D",
        6: "Tiedtke",
        11: "Kain-Fritsch multi-échelle",
        16: "Nouveau Tiedtke",
      },
      diff_opt: { 0: "Aucune", 1: "Le long des niveaux du modèle (simple)", 2: "Dans l'espace physique (complète)" },
      km_opt: { 1: "Constant", 2: "TKE d'ordre 1,5 (3D)", 3: "Smagorinsky 3D", 4: "Smagorinsky horizontal" },
      damp_opt: {
        0: "Aucun",
        1: "Couche diffusive",
        2: "Rayleigh (cas idéalisés)",
        3: "Rayleigh implicite sur le vent vertical",
      },
      w_damping: { 0: "Désactivé", 1: "Activé" },
    },
  },
});

const NOTES: Record<string, Record<number, "recommended" | "farmsNeed">> = {
  bl_pbl_physics: { 5: "farmsNeed" },
  sf_sfclay_physics: { 5: "recommended" },
  ra_lw_physics: { 4: "recommended" },
  ra_sw_physics: { 4: "recommended" },
  damp_opt: { 3: "recommended" },
  w_damping: { 1: "recommended" },
};

/** The names of the choices of an option by WRF's code, in the language of the interface. */
function useChoiceNames(name: string): Record<string, string> | undefined {
  const { lang } = useLang();
  return (choiceMessages[lang].names as Record<string, Record<string, string>>)[name.toLowerCase()];
}

/** Named choices of an option ("Thompson", WRF's code 8 shown beside it), or undefined when it has none. */
export function useChoiceData(name: string, present: NamelistValue[] = []) {
  const t = useT(choiceMessages),
    names = useChoiceNames(name),
    values = CHOICES[name.toLowerCase()],
    notes = NOTES[name.toLowerCase()];
  if (!values) return undefined;
  return [...new Set([...values, ...present.filter((v): v is number => typeof v === "number")])].map((v) => {
    const text = names?.[v] ?? String(v),
      note = notes?.[v];
    return { value: String(v), label: note ? `${text} · ${t(note)}` : text };
  });
}

/** A menu of named choices, WRF's code on the right of the field and of each choice. */
export function CodeSelect({ value, ...props }: SelectProps & { value: string | null }) {
  return (
    <Select
      {...props}
      value={value}
      allowDeselect={false}
      rightSection={
        <span className="ows-nl-choice-end">
          {value !== null && <span className="ows-nl-code">{value}</span>}
          <GlyphFold size={15} stroke={1.9} />
        </span>
      }
      rightSectionWidth={value !== null && value.length > 1 ? 72 : 62}
      rightSectionPointerEvents="none"
      renderOption={({ option }) => (
        <Group justify="space-between" wrap="nowrap" gap="md" w="100%">
          <span>{option.label}</span>
          <span className="ows-nl-code">{option.value}</span>
        </Group>
      )}
    />
  );
}

/** Yes or no, side by side. */
export function YesNo({
  value,
  onChange,
  disabled,
  label,
}: {
  value: boolean | null;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  label: string;
}) {
  const t = useT(messages);
  return (
    <SegmentedControl
      className="ows-nl-yn"
      fullWidth
      disabled={disabled}
      aria-label={label}
      value={value === true ? "true" : value === false ? "false" : ""}
      onChange={(next) => onChange(next === "true")}
      data={[
        { value: "true", label: t("yes") },
        { value: "false", label: t("no") },
      ]}
    />
  );
}

/** The single value of an option when every domain has the same, else undefined. */
export function sameEverywhere(value: NamelistValue, domains: number): number | boolean | undefined {
  const values = Array.isArray(value) ? value.slice(0, domains) : [value];
  const first = values[0];
  if (typeof first !== "number" && typeof first !== "boolean") return undefined;
  return values.every((item) => item === first) ? first : undefined;
}

/** Read-only summary of a closed topic, using the same labels as the actual selector. */
export function ChoiceValue({ name, value, domains }: { name: string; value: NamelistValue; domains: number }) {
  const t = useT(choiceMessages),
    names = useChoiceNames(name);
  const current = sameEverywhere(value, Math.max(1, domains));
  return (
    <Text size="sm" c="dimmed">
      {current === undefined
        ? t("differs")
        : typeof current === "boolean"
          ? t(current ? "enabled" : "disabled")
          : (names?.[String(current)] ?? String(current))}
    </Text>
  );
}

export function ChoiceEditor({
  name,
  label,
  schema,
  value,
  domains,
  forced,
  onChange,
}: {
  name: string;
  label: string;
  schema?: OptionSchema;
  value: NamelistValue;
  domains: number;
  forced: boolean;
  onChange: (value: NamelistValue) => void;
}) {
  const t = useT(choiceMessages);
  // A project without a domain yet: one choice, kept for every domain added later
  const count = Math.max(1, domains);
  const data = useChoiceData(name, Array.isArray(value) ? value.slice(0, count) : [value]);
  const current = sameEverywhere(value, count);
  const perDomain = Array.isArray(value) && domains > 0;
  const spread = (next: number | boolean): NamelistValue =>
    perDomain ? Array.from({ length: domains }, () => next) : next;
  const term = TERMS[name];
  const title = term ? <Term id={term}>{label}</Term> : label;
  // A term of the glossary explains itself: no second sign beside it
  const row = (cells: ReactNode) => (
    <NamelistRow
      name={name}
      label={title}
      info={term ? undefined : <OptionInfo name={name} schema={schema} />}
      note={forced ? t("forced") : undefined}
    >
      {cells}
    </NamelistRow>
  );
  if (typeof current === "boolean") {
    return row(
      <div className="ows-nl-span">
        <YesNo label={label} value={current} disabled={forced} onChange={(next) => onChange(spread(next))} />
      </div>,
    );
  }
  const perDomainValues = Array.from({ length: count }, (_, i) =>
    Array.isArray(value) ? (value[i] ?? value[value.length - 1]) : value,
  );
  if (current === undefined) {
    return row(
      perDomainValues.map((v, i) => (
        <div key={i}>
          <CodeSelect
            aria-label={`${label} · ${t("domain", { n: i + 1 })}`}
            data={data}
            value={String(v)}
            disabled={forced}
            onChange={(next) => {
              if (next === null) return;
              const updated = [...perDomainValues];
              updated[i] = Number(next);
              onChange(updated);
            }}
          />
        </div>
      )),
    );
  }
  return row(
    <div className="ows-nl-span">
      <CodeSelect
        data={data}
        value={String(current)}
        disabled={forced}
        aria-label={label}
        onChange={(next) => next !== null && onChange(spread(Number(next)))}
      />
    </div>,
  );
}
