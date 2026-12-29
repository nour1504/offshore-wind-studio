import { Text } from "@mantine/core";
import { useRef } from "react";

import { useNamelistSchema } from "../../../api/cases";
import type {
  Case,
  NamelistFile,
  NamelistGroups,
  NamelistValue,
  OptionSchema,
  StructuredNamelists,
} from "../../../api/types";
import { type ProjectSection, sectionMessages } from "../../../app/sections";
import { useT } from "../../../i18n";
import { href } from "../../../router";
import { FoldGroup, FoldItem } from "../../../ui/Fold";
import { GlyphPlus } from "../../../ui/icons";
import { ErrorState, LoadingState } from "../../../ui/States";
import { AddOption } from "./AddOption";
import { ChoiceEditor, CHOICES, ChoiceValue, sameEverywhere } from "./ChoiceEditor";
import { type ChoiceName, DYNAMICS, managedBy, PHYSICS } from "./managed";
import { messages } from "./messages";
import { ManagedOptions, NamelistTable, NamelistTopic } from "./NamelistTable";
import { OptionEditor } from "./OptionEditor";

/** The value WRF will read: a priority value of the editor, the project's, the generated one, WRF's default. */
function settingValue(
  draft: Case,
  schema: ReturnType<typeof useNamelistSchema>["data"],
  g: "physics" | "dynamics",
  name: string,
  generated?: NamelistGroups,
) {
  return (
    draft.namelist_input[g]?.[name] ?? draft[g][name] ?? generated?.[g]?.[name] ?? schema?.groups[g]?.[name]?.default
  );
}

/**
 * Named settings of the physics or of the flow dynamics, as rows of the namelist table: menus of
 * named choices, yes or no, or the detailed editor for numbers.
 */
function SettingsGrid({
  group,
  names,
  draft,
  update,
  generated,
}: {
  group: "physics" | "dynamics";
  names: readonly ChoiceName[];
  draft: Case;
  update: (change: (c: Case) => void) => void;
  generated?: NamelistGroups;
}) {
  const t = useT(messages);
  const schema = useNamelistSchema();
  if (schema.isLoading) return <LoadingState />;
  if (schema.error) return <ErrorState error={schema.error} onRetry={() => void schema.refetch()} />;
  const domains = draft.grid.domains.length;
  return (
    <>
      {names.map((name) => {
        const optionSchema = schema.data?.groups[group]?.[name];
        const forced = draft.namelist_input[group]?.[name];
        const value = settingValue(draft, schema.data, group, name, generated);
        if (value === undefined) return null;
        if (name in CHOICES || typeof sameEverywhere(value, domains) === "boolean")
          return (
            <ChoiceEditor
              key={name}
              name={name}
              label={t(`labels.${name}`)}
              schema={optionSchema}
              value={value}
              domains={domains}
              forced={forced !== undefined}
              onChange={(next) =>
                update((c) => {
                  c[group][name] = next;
                })
              }
            />
          );
        return (
          <OptionEditor
            key={name}
            name={name}
            label={t(`labels.${name}`)}
            schema={optionSchema}
            domains={domains}
            value={value}
            onChange={(next) =>
              update((c) => {
                c[group][name] = next;
              })
            }
            onReset={() =>
              update((c) => {
                delete c[group][name];
              })
            }
          />
        );
      })}
    </>
  );
}

// The groups a wind study meets first, then the others in alphabetical order
const ORDER = [
  "time_control",
  "domains",
  "physics",
  "dynamics",
  "bdy_control",
  "share",
  "geogrid",
  "ungrib",
  "metgrid",
];
// The physics block opens on these topics, with named choices
const TOPICS = [
  {
    id: "turbulence",
    summary: "bl_pbl_physics",
    options: ["bl_pbl_physics", "sf_sfclay_physics", "bl_mynn_tkeadvect"],
  },
  { id: "clouds", summary: "mp_physics", options: ["mp_physics", "cu_physics"] },
  { id: "radiation", summary: "ra_lw_physics", options: ["ra_lw_physics", "ra_sw_physics", "radt"] },
  { id: "ground", summary: "sf_surface_physics", options: ["sf_surface_physics"] },
] as const;

type Structured = { data?: StructuredNamelists; error: unknown; isLoading: boolean; refetch: () => unknown };

/**
 * namelist.input or namelist.wps, block by block (&physics, &dynamics…), every block folded at
 * first, each one a table (one option per row, one column per domain). Physics and dynamics open
 * on their named settings; the other blocks list the options the project sets; the options
 * another page sets come last, read only. "Add an option" at the bottom adds any other
 * documented option.
 */
export function NamelistEditor({
  caseId,
  draft,
  update,
  structured,
  file,
}: {
  caseId: string;
  draft: Case;
  update: (change: (c: Case) => void) => void;
  structured: Structured;
  file: NamelistFile;
}) {
  const t = useT(messages);
  const ts = useT(sectionMessages);
  const schema = useNamelistSchema();
  // While a change is being read again (a few hundred ms after each key), the editor keeps the
  // previous reading: it stays in place, and the field being typed in keeps its focus
  const last = useRef<StructuredNamelists | undefined>(undefined);
  if (structured.data) last.current = structured.data;
  const data = structured.data ?? last.current;
  const key = file === "namelist.input" ? "namelist_input" : "namelist_wps";
  const input = file === "namelist.input";
  const content = data?.[file];
  const generated = data?.["namelist.input"].generated;
  const docs: Record<string, Record<string, OptionSchema>> = input ? (schema.data?.groups ?? {}) : {};
  const order = (a: string, b: string) =>
    (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99) || a.localeCompare(b);
  const groupLabel = (g: string) =>
    /^wrfvar/.test(g)
      ? `${t("assimilation")} ${g.slice(6)}`
      : (messages.en.groups as Record<string, string>)[g]
        ? t(`groups.${g}` as never)
        : `&${g}`;
  const override = (g: string, name: string, value: NamelistValue | undefined) =>
    update((c) => {
      if (value === undefined) {
        delete c[key][g]?.[name];
        if (c[key][g] && !Object.keys(c[key][g]).length) delete c[key][g];
      } else c[key][g] = { ...c[key][g], [name]: value };
    });
  const inProject = (g: string, name: string) =>
    content?.generated[g]?.[name] !== undefined || name in (draft[key][g] ?? {});
  const projectOptions = (g: string) =>
    [...new Set([...Object.keys(content?.generated[g] ?? {}), ...Object.keys(draft[key][g] ?? {})])].sort();
  const groups = [
    ...new Set([
      ...Object.keys(content?.generated ?? {}),
      ...Object.keys(draft[key]),
      ...(input ? ["physics", "dynamics"] : []),
    ]),
  ]
    .filter((g) => (input && (g === "physics" || g === "dynamics")) || projectOptions(g).length > 0)
    .sort(order);
  const allGroups = [...new Set([...groups, ...Object.keys(docs)])].sort(order);
  const domains = draft.grid.domains.length;

  const owned = (group: string, name: string) => {
    const owner = managedBy(file, group, name);
    return owner === null || owner === "above" ? null : owner;
  };
  const rows = (group: string, names: string[]) =>
    names.map((name) => {
      const optionSchema = docs[group]?.[name];
      const value = draft[key][group]?.[name] ?? content?.final[group]?.[name] ?? optionSchema?.default ?? "";
      return (
        <OptionEditor
          key={`${file}.${group}.${name}`}
          name={name}
          value={value}
          schema={optionSchema}
          domains={domains}
          overridden={name in (draft[key][group] ?? {})}
          onChange={(next) => override(group, name, next)}
          onReset={() => override(group, name, undefined)}
        />
      );
    });
  // The options other pages set, by page, in the order they first come
  const managed = (group: string, names: string[]) => {
    const pages = new Map<ProjectSection, string[]>();
    for (const name of names) {
      const owner = owned(group, name);
      if (owner) pages.set(owner, [...(pages.get(owner) ?? []), name]);
    }
    return [...pages].map(([page, list]) => (
      <ManagedOptions
        key={page}
        page={ts(`project.${page}`)}
        href={href(`projects/${encodeURIComponent(caseId)}/${page}`)}
        names={list}
        domains={domains}
        valueOf={(name) => content?.final[group.toLowerCase()]?.[name.toLowerCase()] ?? docs[group]?.[name]?.default}
        schemaOf={(name) => docs[group]?.[name]}
      />
    ));
  };
  const editable = (group: string, names: string[]) => names.filter((name) => !owned(group, name));
  const others = (group: string, rest: string[]) => {
    const mine = editable(group, rest);
    return mine.length ? (
      <>
        <NamelistTopic title={t("otherOptions")} summary={t("optionCount", { n: mine.length })} plain />
        {rows(group, mine)}
      </>
    ) : null;
  };
  const blockBody = (group: string) => {
    const names = projectOptions(group);
    if (input && group === "physics") {
      const rest = names.filter((name) => !(PHYSICS as readonly string[]).includes(name));
      return (
        <NamelistTable domains={domains}>
          {TOPICS.map((topic) => {
            const summary = settingValue(draft, schema.data, "physics", topic.summary, generated);
            return (
              <div key={topic.id} className="ows-nl-part">
                <NamelistTopic
                  title={t(`topics.${topic.id}.title`)}
                  summary={
                    summary !== undefined ? (
                      <ChoiceValue name={topic.summary} value={summary} domains={domains} />
                    ) : undefined
                  }
                />
                <SettingsGrid
                  group="physics"
                  names={topic.options}
                  draft={draft}
                  update={update}
                  generated={generated}
                />
              </div>
            );
          })}
          {others(group, rest)}
          {managed(group, rest)}
        </NamelistTable>
      );
    }
    if (input && group === "dynamics") {
      const rest = names.filter((name) => !(DYNAMICS as readonly string[]).includes(name));
      return (
        <NamelistTable domains={domains}>
          <div className="ows-nl-part">
            <NamelistTopic title={t("dynamicsMain")} />
            <SettingsGrid group="dynamics" names={DYNAMICS} draft={draft} update={update} generated={generated} />
          </div>
          {others(group, rest)}
          {managed(group, rest)}
        </NamelistTable>
      );
    }
    return (
      <NamelistTable domains={domains}>
        {rows(group, editable(group, names))}
        {managed(group, names)}
      </NamelistTable>
    );
  };

  if (structured.error && !data)
    return <ErrorState error={structured.error} onRetry={() => void structured.refetch()} />;
  if (!data || schema.isLoading) return <LoadingState />;
  return (
    <FoldGroup key={file} multiple>
      {groups.map((group) => (
        <FoldItem
          key={group}
          value={group}
          summary={t("optionCount", { n: projectOptions(group).length })}
          title={
            <>
              {groupLabel(group)}
              {groupLabel(group) !== `&${group}` && (
                <Text span ml={12} c="dimmed" className="ows-mono">
                  &{group}
                </Text>
              )}
            </>
          }
        >
          {blockBody(group)}
        </FoldItem>
      ))}
      <FoldItem
        value="add"
        title={
          <span className="ows-nl-add">
            <span className="ows-nl-plus" aria-hidden="true">
              <GlyphPlus size={15} />
            </span>
            {t("add")}
          </span>
        }
      >
        <AddOption
          file={file}
          caseId={caseId}
          groups={allGroups}
          groupLabel={groupLabel}
          docs={docs}
          isSet={inProject}
          domains={domains}
          onAdd={override}
        />
      </FoldItem>
    </FoldGroup>
  );
}
