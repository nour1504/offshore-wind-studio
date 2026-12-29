/**
 * Beside the map, the farm chosen in a list like the turbine types: its turbines (figures, simulated
 * or not, the two ways to add), what names and marks it, its notes. Removing it at the foot.
 */
import { ActionIcon, Button, Paper, SegmentedControl, Stack, Switch, Text, TextInput } from "@mantine/core";
import { IconClick, IconX } from "@tabler/icons-react";
import { type FormEvent, useEffect, useState } from "react";

import type { Case, Farm } from "../../../api/types";
import { useFormat, useT } from "../../../i18n";
import { useComes } from "../../../pageChange";
import { href } from "../../../router";
import { GlyphArrowRight, GlyphPlus, GlyphTrash, GlyphTurbines } from "../../../ui/icons";
import { Confirm, FieldLabel } from "../../../ui/Inputs";
import { ListSelect } from "../../../ui/ListSelect";
import { farmAppearance } from "../../../ui/map/farms";
import { FarmSymbolMark } from "../../../ui/map/FarmSymbolMark";
import { EmptyState } from "../../../ui/States";
import { FarmLook } from "./FarmLook";
import { farmMessages } from "./messages";
import { FARM_ID_PATTERN, powerDigits, summarize, type TypeInfo } from "./model";

type Tab = "turbines" | "farm" | "notes";

interface Props {
  caseId: string;
  draft: Case;
  farm: Farm | undefined;
  types: Map<number, TypeInfo>;
  /** The project has no turbine type yet: a turbine cannot be placed without one */
  untyped: boolean;
  picking: boolean;
  onPicking: (on: boolean) => void;
  onImport: () => void;
  onChoose: (id: string) => void;
  update: (change: (c: Case) => void) => void;
}

export function FarmPanel({
  caseId,
  draft,
  farm,
  types,
  untyped,
  picking,
  onPicking,
  onImport,
  onChoose,
  update,
}: Props) {
  const t = useT(farmMessages);
  const f = useFormat();
  const [tab, setTab] = useState<Tab>("turbines");
  const shown = `${farm?.id}:${tab}`,
    body = useComes<HTMLDivElement>(shown);
  if (!farm)
    return (
      <div className="ows-farm-panel">
        <EmptyState icon={<GlyphTurbines size={26} stroke={1.5} />} title={t("list.emptyTitle")}>
          {t("page.noFarm")}
        </EmptyState>
      </div>
    );

  const index = draft.farms.findIndex((item) => item.id === farm.id);
  const editFarm = (change: (item: Farm) => void) =>
    update((c) => {
      const item = c.farms[index];
      if (item) change(item);
    });
  const power = (item: Farm) => {
    const mw = summarize(item, types).installedMw;
    return f.number(mw, powerDigits(mw));
  };

  return (
    <div className="ows-farm-panel ows-farm-fields">
      <ListSelect
        label={t("page.farm")}
        value={farm.id}
        onChange={onChoose}
        items={draft.farms.map((item, i) => ({
          key: item.id,
          name: item.name || item.id,
          mark: <FarmSymbolMark {...farmAppearance(item, i)} size={16} />,
          detail: `${t("turbines.selected", { n: item.turbines.length })} · ${power(item)} MW`,
        }))}
      />
      <SegmentedControl
        fullWidth
        value={tab}
        onChange={(value) => setTab(value)}
        data={(["turbines", "farm", "notes"] as const).map((value) => ({ value, label: t(`panel.${value}`) }))}
      />
      <div key={shown} ref={body} className="ows-farm-body">
        {tab === "turbines" && (
          <>
            <div className="ows-farm-figures">
              <div>
                <strong>{f.number(farm.turbines.length, 0)}</strong>
                <span>{t("panel.count", { n: farm.turbines.length })}</span>
              </div>
              <div>
                <strong>{power(farm)}</strong>
                <span>MW</span>
              </div>
            </div>
            <label className="ows-farm-line">
              <span>{t("page.simulated")}</span>
              <Switch
                aria-label={t("list.simulate", { name: farm.name })}
                checked={farm.enabled}
                onChange={(event) => {
                  const enabled = event.currentTarget.checked;
                  editFarm((item) => {
                    item.enabled = enabled;
                  });
                }}
              />
            </label>
            {untyped ? (
              <Paper withBorder p="lg">
                <Stack gap="sm" align="flex-start">
                  <Text size="sm">{t("page.needType")}</Text>
                  <Button
                    variant="default"
                    component="a"
                    href={href(`projects/${encodeURIComponent(caseId)}/turbines`)}
                    rightSection={<GlyphArrowRight size={16} />}
                  >
                    {t("page.goTypes")}
                  </Button>
                </Stack>
              </Paper>
            ) : (
              <Stack gap={10}>
                <Button fullWidth leftSection={<GlyphPlus size={17} stroke={2} />} onClick={onImport}>
                  {t("page.add")}
                </Button>
                <Button
                  fullWidth
                  variant="default"
                  aria-pressed={picking}
                  data-on={picking || undefined}
                  leftSection={<IconClick size={17} stroke={1.8} />}
                  onClick={() => onPicking(!picking)}
                >
                  {t("page.place")}
                </Button>
              </Stack>
            )}
          </>
        )}
        {tab === "farm" && (
          <>
            <TextInput
              label={t("dialog.name")}
              maxLength={80}
              value={farm.name}
              error={!farm.name.trim() ? t("dialog.nameRequired") : undefined}
              onChange={(event) => {
                const value = event.currentTarget.value;
                editFarm((item) => {
                  item.name = value;
                });
              }}
            />
            <IdField
              farm={farm}
              farms={draft.farms}
              onCommit={(value) => {
                editFarm((item) => {
                  item.id = value;
                });
                onChoose(value);
              }}
            />
            <FarmLook
              value={farm.appearance}
              index={index}
              onChange={(appearance) =>
                editFarm((item) => {
                  item.appearance = appearance;
                })
              }
            />
          </>
        )}
        {tab === "notes" && <Notes farm={farm} onChange={editFarm} />}
      </div>
      <div className="ows-farm-end">
        <Confirm
          title={t("list.delete")}
          text={farm.turbines.length ? t("list.deleteText", { n: farm.turbines.length }) : undefined}
          color="red"
          onConfirm={() =>
            update((c) => {
              c.farms = c.farms.filter((entry) => entry.id !== farm.id);
            })
          }
        >
          {(open) => (
            <Button size="sm" variant="subtle" color="red" leftSection={<GlyphTrash size={16} />} onClick={open}>
              {t("list.delete")}
            </Button>
          )}
        </Confirm>
      </div>
    </div>
  );
}

/** The farm's id, kept while typed and given to the farm once valid and free (Enter or leaving the field). */
function IdField({ farm, farms, onCommit }: { farm: Farm; farms: Farm[]; onCommit: (id: string) => void }) {
  const t = useT(farmMessages);
  const [value, setValue] = useState(farm.id);
  useEffect(() => setValue(farm.id), [farm.id]);
  const taken = farms.filter((item) => item.id === value).length > (value === farm.id ? 1 : 0);
  const error = !FARM_ID_PATTERN.test(value) ? t("dialog.idInvalid") : taken ? t("dialog.idTaken") : undefined;
  return (
    <TextInput
      label={<FieldLabel label={t("dialog.id")} info={t("dialog.idInfo")} />}
      value={value}
      error={error}
      spellCheck={false}
      className="ows-code-field"
      onChange={(event) => setValue(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
      onBlur={() => {
        if (value === farm.id) return;
        if (error) setValue(farm.id);
        else onCommit(value);
      }}
    />
  );
}

/** Free notes about the farm (operator, phase…): a line each, its value edited in place. */
function Notes({ farm, onChange }: { farm: Farm; onChange: (change: (item: Farm) => void) => void }) {
  const t = useT(farmMessages);
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");
  const entries = Object.entries(farm.properties);
  const name = key.trim();
  const add = (event: FormEvent) => {
    event.preventDefault();
    if (!name) return;
    onChange((item) => {
      item.properties[name] = value;
    });
    setKey("");
    setValue("");
  };
  return (
    <>
      {entries.length > 0 && (
        <div className="ows-notes">
          {entries.map(([note, text]) => (
            <div key={note} className="ows-note">
              <span className="ows-note-key" title={note}>
                {note}
              </span>
              <input
                className="ows-note-value"
                aria-label={note}
                value={text}
                onChange={(event) => {
                  const next = event.currentTarget.value;
                  onChange((item) => {
                    item.properties[note] = next;
                  });
                }}
              />
              <ActionIcon
                variant="subtle"
                color="gray"
                aria-label={t("details.remove", { key: note })}
                onClick={() =>
                  onChange((item) => {
                    delete item.properties[note];
                  })
                }
              >
                <IconX size={16} />
              </ActionIcon>
            </div>
          ))}
        </div>
      )}
      <form className="ows-note-add" onSubmit={add}>
        <TextInput
          aria-label={t("details.key")}
          placeholder={t("details.key")}
          value={key}
          onChange={(event) => setKey(event.currentTarget.value)}
        />
        <TextInput
          aria-label={t("details.value")}
          placeholder={t("details.value")}
          value={value}
          onChange={(event) => setValue(event.currentTarget.value)}
        />
        <Button type="submit" size="sm" variant="default" disabled={!name}>
          {t("details.add")}
        </Button>
      </form>
    </>
  );
}
