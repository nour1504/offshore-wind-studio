/**
 * The turbine types of the project, all in folds: the first to choose one, then those of the chosen type
 * (TypeFolds). A type added from the catalogue or created is chosen at once, its settings open. Type 1 without
 * its own definition is WRF's built-in turbine, shown like any type.
 */
import { Button } from "@mantine/core";
import { useState } from "react";

import { useBuiltInTurbine, useTurbineCatalog } from "../../api/turbines";
import type { TurbineType } from "../../api/types";
import { useLoadedDraft } from "../../app/CaseDraft";
import { sectionMessages } from "../../app/sections";
import { useFormat, useT } from "../../i18n";
import { ChoiceFold } from "../../ui/Choices";
import { GlyphPlus, GlyphPropeller } from "../../ui/icons";
import { Page, type PageAbout } from "../../ui/Page";
import { EmptyState, LoadingState } from "../../ui/States";
import { CatalogPicker } from "./turbines/CatalogPicker";
import { blankTurbine, nextTypeNumber, powerDigits, typeUsage } from "./turbines/curve";
import { messages } from "./turbines/messages";
import { MissingType, TypeFolds } from "./turbines/TypeCard";

/** The help of the page, opened from its emblem. */
const ABOUT: PageAbout = {
  fr: {
    text: "Les modèles d'éoliennes des parcs : leurs dimensions et leurs courbes. Chaque modèle devient un fichier wind‑turbine‑N.tbl pour WRF.",
  },
  en: {
    text: "The turbine models of the farms: their dimensions and their curves. Each model becomes a wind‑turbine‑N.tbl file for WRF.",
  },
};

export default function TurbinesPage() {
  const t = useT(messages);
  const ts = useT(sectionMessages);
  const f = useFormat();
  const { caseId, draft, update } = useLoadedDraft();
  const catalog = useTurbineCatalog();
  const builtIn = useBuiltInTurbine();
  const [picked, setPicked] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const usage = typeUsage(draft);
  const keys = [...new Set([...Object.keys(draft.turbine_types).map(Number), ...usage.keys()])].sort((a, b) => a - b);
  const chosen = picked !== null && keys.includes(picked) ? picked : keys[0];
  const countOf = (key: number) => (usage.get(key) ?? []).reduce((sum, row) => sum + row.count, 0);
  const modelOf = (key: number) => draft.turbine_types[String(key)] ?? (key === 1 ? builtIn.data?.turbine : undefined);
  const add = (value: TurbineType, explicit?: number) => {
    const n = explicit ?? nextTypeNumber(draft);
    update((c) => {
      c.turbine_types[String(n)] = structuredClone(value);
    });
    setPicked(n);
    setOpen(true);
    setCatalogOpen(false);
  };
  // Type 1 without its own definition is WRF's built-in turbine: shown like any type, and copied
  // into the project on its first change
  const edit = (key: number) => (change: (value: TurbineType) => void) =>
    update((c) => {
      const id = String(key);
      if (!c.turbine_types[id] && key === 1 && builtIn.data?.turbine)
        c.turbine_types[id] = structuredClone(builtIn.data.turbine);
      const value = c.turbine_types[id];
      if (value) change(value);
    });
  const items = keys.map((key) => {
    const model = modelOf(key);
    const count = countOf(key);
    const name = model ? model.name || t("unnamed") : t(key === 1 ? "builtIn.fallbackName" : "list.notDefined");
    const detail = model
      ? `${f.number(model.rated_power_mw, powerDigits(model.rated_power_mw))} MW · ${f.number(model.rotor_diameter_m, 0)} m`
      : "";
    return {
      key: String(key),
      name,
      detail,
      aside: count ? t("select.count", { n: count }) : t("select.unused"),
      words: `${key} ${name} ${detail}`,
    };
  });

  const body = () => {
    if (chosen === undefined)
      return (
        <EmptyState icon={<GlyphPropeller size={26} stroke={1.5} />} title={t("list.emptyTitle")}>
          {t("list.emptyText")}
        </EmptyState>
      );
    const stored = draft.turbine_types[String(chosen)];
    const model = modelOf(chosen);
    const count = countOf(chosen);
    if (!model) {
      return chosen === 1 ? (
        <LoadingState rows={4} />
      ) : (
        <MissingType
          number={chosen}
          count={count}
          onBlank={() => add(blankTurbine(t("blankName", { n: chosen })), chosen)}
        />
      );
    }
    return (
      <TypeFolds
        caseId={caseId}
        draft={draft}
        number={chosen}
        model={model}
        stored={Boolean(stored)}
        count={count}
        open={open}
        onOpenChange={setOpen}
        edit={edit(chosen)}
        update={update}
        onDuplicate={() => add({ ...structuredClone(model), name: t("copyName", { name: model.name }) })}
        onDelete={() =>
          update((c) => {
            delete c.turbine_types[String(chosen)];
          })
        }
      />
    );
  };

  return (
    <Page
      title={ts("project.turbines")}
      about={ABOUT}
      actions={
        <>
          <Button variant="default" onClick={() => setCatalogOpen(true)}>
            {t("catalog")}
          </Button>
          <Button
            leftSection={<GlyphPlus size={17} stroke={2} />}
            onClick={() => {
              const n = nextTypeNumber(draft);
              add(blankTurbine(t("blankName", { n })), n);
            }}
          >
            {t("newType")}
          </Button>
        </>
      }
    >
      {chosen !== undefined && (
        <ChoiceFold
          title={t("select.label")}
          items={items}
          value={String(chosen)}
          onChange={(key) => setPicked(Number(key))}
        />
      )}
      {body()}
      <CatalogPicker
        opened={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        catalog={catalog}
        onPick={(entry) => add(entry.turbine)}
      />
    </Page>
  );
}
