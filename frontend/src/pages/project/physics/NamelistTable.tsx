import { ActionIcon, Button, Tooltip } from "@mantine/core";
import type { CSSProperties, ReactNode } from "react";

import type { NamelistValue, OptionSchema } from "../../../api/types";
import { useLang, useT } from "../../../i18n";
import { GlyphArrowRight, GlyphInfo, GlyphLock, GlyphUndo } from "../../../ui/icons";
import { messages } from "./messages";
import { shortUnit } from "./units";
import { cleanDescription, formatNamelistValue } from "./values";

/**
 * The options of a namelist block as a table: one option per row, its name on the left, then
 * one column per domain (d01, d02…), aligned from one row to the next, and the undo button. A
 * value that applies to every domain spans their columns.
 */
export function NamelistTable({ domains, children }: { domains: number; children: ReactNode }) {
  const t = useT(messages);
  const count = Math.max(1, domains);
  const width = count > 2 ? 220 : 260;
  const style = {
    "--ows-nl-template": `minmax(0, 1fr) repeat(${count}, minmax(0, ${width}px)) 36px`,
    "--ows-nl-n": String(count),
  } as CSSProperties;
  return (
    <div className="ows-nl" style={style}>
      <div className="ows-nl-head" aria-hidden="true">
        <span>{t("option")}</span>
        {domains > 0 ? (
          Array.from({ length: count }, (_, index) => (
            <span key={index} className="ows-nl-dc">
              {t("domainShort", { n: String(index + 1).padStart(2, "0") })}
            </span>
          ))
        ) : (
          <span className="ows-nl-dc">{t("value")}</span>
        )}
        <span />
      </div>
      {children}
    </div>
  );
}

/** What the option does, under the pointer or the keyboard: its name, its description, WRF's default. */
export function OptionInfo({ name, schema, text }: { name: string; schema?: OptionSchema; text?: string }) {
  const t = useT(messages);
  const description = cleanDescription(text ?? schema?.description ?? "");
  if (!description && !schema) return null;
  const label = (
    <span className="ows-nl-tip">
      <span className="ows-nl-tip-code">
        {name}
        {schema?.units?.trim() ? ` · ${schema.units.trim()}` : ""}
      </span>
      {description && <span>{description}</span>}
      {schema && (
        <span className="ows-nl-tip-default">{t("wrfDefault", { value: formatNamelistValue(schema.default) })}</span>
      )}
    </span>
  );
  return (
    <Tooltip label={label} multiline w={440} position="right" withinPortal>
      <span className="ows-nl-info" tabIndex={0} aria-label={t("about")}>
        <GlyphInfo size={14} aria-hidden />
      </span>
    </Tooltip>
  );
}

/** One row: the option (its name, or its label with the name under it), its cells, the undo button. */
export function NamelistRow({
  name,
  label,
  info,
  note,
  modified,
  onUndo,
  children,
}: {
  name: string;
  label?: ReactNode;
  info?: ReactNode;
  note?: ReactNode;
  modified?: boolean;
  onUndo?: () => void;
  children: ReactNode;
}) {
  const t = useT(messages);
  return (
    <div className="ows-nl-row" data-modified={modified || undefined}>
      <div className="ows-nl-name">
        <span className={label ? "ows-nl-label" : "ows-nl-label is-code"}>
          <span className="ows-nl-dot" aria-hidden="true" />
          <span className="ows-nl-text">{label ?? name}</span>
          {info}
        </span>
        {label && <span className="ows-nl-sub">{name}</span>}
        {note && <span className="ows-nl-note">{note}</span>}
      </div>
      {children}
      <div className="ows-nl-undo">
        {modified && onUndo && (
          <ActionIcon
            variant="subtle"
            color="gray"
            size={36}
            aria-label={t("undoMine")}
            title={t("undoMine")}
            onClick={onUndo}
          >
            <GlyphUndo size={17} />
          </ActionIcon>
        )}
      </div>
    </div>
  );
}

/** A heading inside the table ("Turbulence near the wind farms"), with its summary on the right. */
export function NamelistTopic({ title, summary, plain }: { title: ReactNode; summary?: ReactNode; plain?: boolean }) {
  return (
    <div className="ows-nl-topic">
      <h3>{title}</h3>
      {summary !== undefined && <span className={plain ? "ows-nl-sum is-plain" : "ows-nl-sum"}>{summary}</span>}
    </div>
  );
}

/** A value read only: a number with its short unit, yes/no in words, a text as the namelist writes it. */
function ReadValue({ value, unit }: { value: NamelistValue | undefined; unit?: string }) {
  const t = useT(messages);
  if (value === undefined || value === null) return <>–</>;
  if (typeof value === "boolean") return <>{t(value ? "yes" : "no")}</>;
  if (typeof value === "number")
    return (
      <>
        {value}
        {unit && <span className="ows-nl-u">{unit}</span>}
      </>
    );
  return <span className="ows-nl-mono">{formatNamelistValue(value)}</span>;
}

/**
 * The options another page sets, together at the end of the block and read only: where they are
 * set, how many, a button to that page, then each value per domain with its short unit.
 */
export function ManagedOptions({
  page,
  href,
  names,
  valueOf,
  schemaOf,
  domains,
}: {
  page: string;
  href: string;
  names: string[];
  valueOf: (name: string) => NamelistValue | undefined;
  schemaOf: (name: string) => OptionSchema | undefined;
  domains: number;
}) {
  const t = useT(messages);
  const { lang } = useLang();
  const count = Math.max(1, domains);
  return (
    <div className="ows-nl-managed">
      <div className="ows-nl-mhead">
        <GlyphLock size={16} className="ows-nl-lock" aria-hidden />
        <span>{t("setIn", { n: names.length, page })}</span>
        <span className="ows-nl-mcount">· {t("optionCount", { n: names.length })}</span>
        <Button
          component="a"
          href={href}
          variant="default"
          size="compact-md"
          rightSection={<GlyphArrowRight size={15} />}
          className="ows-nl-mlink"
        >
          {t("managedBy", { page })}
        </Button>
      </div>
      {names.map((name) => {
        const value = valueOf(name);
        const schema = schemaOf(name);
        const unit = shortUnit(schema?.units, lang);
        // One value per domain: as the schema says, or, without one (namelist.wps), a list of plain values
        const perDomain =
          Array.isArray(value) &&
          (schema ? schema.per_domain : value.length > 1 && value.length <= count) &&
          value.every((item) => item === null || typeof item !== "object");
        return (
          <div className="ows-nl-mrow" key={name}>
            <span className="ows-nl-mn">{name}</span>
            {perDomain ? (
              Array.from({ length: count }, (_, index) => (
                <span key={index} className="ows-nl-mv">
                  <ReadValue
                    value={
                      (value as NamelistValue[])[index] ??
                      (value as NamelistValue[])[(value as NamelistValue[]).length - 1]
                    }
                    unit={unit}
                  />
                </span>
              ))
            ) : (
              <span className="ows-nl-mv ows-nl-span">
                <ReadValue value={value} unit={unit} />
              </span>
            )}
            <span />
          </div>
        );
      })}
    </div>
  );
}
