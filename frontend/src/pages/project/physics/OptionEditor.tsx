import { Stack, Text, Textarea, TextInput } from "@mantine/core";
import { type ReactNode, useEffect, useState } from "react";

import type { NamelistValue, OptionSchema, Scalar } from "../../../api/types";
import { useLang, useT } from "../../../i18n";
import { NumberField } from "../../../ui/Inputs";
import { CodeSelect, useChoiceData, YesNo } from "./ChoiceEditor";
import { messages } from "./messages";
import { NamelistRow, OptionInfo } from "./NamelistTable";
import { shortUnit } from "./units";
import { formatNamelistValue, parseNamelistValue, structuredNamelistValue, validNamelistJson } from "./values";

/** What kind of field suits an option: a yes/no, a list of named choices, a number or text. */
function fieldKind(
  schema: OptionSchema | undefined,
  value: NamelistValue | undefined,
  named: boolean,
): "logical" | "choice" | "integer" | "real" | "character" | "text" {
  const type = schema?.type.toLowerCase() ?? "";
  if (type.includes("logical") || (!type && typeof value === "boolean")) return "logical";
  if (named) return "choice";
  if (type.includes("integer")) return "integer";
  if (type.includes("real")) return "real";
  if (type.includes("char")) return "character";
  if (!type && typeof value === "number") return "real";
  return "text";
}

/** What is typed, until the option takes it; a value that comes from elsewhere replaces it. */
function useTyped(value: NamelistValue | null) {
  const [text, setText] = useState(formatNamelistValue(value));
  const [error, setError] = useState(false);
  useEffect(() => {
    setText(formatNamelistValue(value));
    setError(false);
  }, [value]);
  return { text, setText, error, setError };
}

/**
 * One value of a namelist option, with the field its type calls for. `onChange(null)` leaves a
 * domain unset (WRF then takes the default), when `clearable`.
 */
export function NamelistField({
  name,
  value,
  schema,
  label,
  ariaLabel,
  onChange,
  readOnly,
  clearable,
}: {
  name: string;
  value: Scalar | null;
  schema?: OptionSchema;
  label?: string;
  ariaLabel?: string;
  onChange: (value: Scalar | null) => void;
  readOnly?: boolean;
  clearable?: boolean;
}) {
  const t = useT(messages);
  const { lang } = useLang();
  const choices = useChoiceData(name, [value]);
  const kind = fieldKind(schema, value ?? undefined, Boolean(choices));
  const { text, setText, error, setError } = useTyped(value);
  if (kind === "logical") {
    const field = (
      <YesNo
        label={ariaLabel ?? label ?? name}
        disabled={readOnly}
        value={typeof value === "boolean" ? value : null}
        onChange={onChange}
      />
    );
    return label ? (
      <Stack gap={6}>
        <Text size="sm" fw={600}>
          {label}
        </Text>
        {field}
      </Stack>
    ) : (
      field
    );
  }
  if (kind === "choice" && choices) {
    return (
      <CodeSelect
        label={label}
        aria-label={ariaLabel ?? label ?? name}
        data={choices}
        value={value === null ? null : String(value)}
        disabled={readOnly}
        onChange={(next) => next !== null && onChange(Number(next))}
      />
    );
  }
  if (kind === "integer" || kind === "real") {
    return (
      <NumberField
        label={label}
        aria-label={ariaLabel ?? label ?? name}
        readOnly={readOnly}
        allowDecimal={kind === "real"}
        unit={shortUnit(schema?.units, lang)}
        value={typeof value === "number" ? value : null}
        onValue={onChange}
        onClear={clearable ? () => onChange(null) : undefined}
      />
    );
  }
  const commit = () => {
    if (readOnly) return;
    if (clearable && !text.trim()) {
      setError(false);
      onChange(null);
      return;
    }
    const parsed = kind === "character" ? text : parseNamelistValue(text, schema);
    const invalid = parsed === null || Array.isArray(parsed) || (typeof parsed === "object" && parsed !== null);
    setError(invalid);
    if (!invalid) onChange(parsed);
  };
  return (
    <TextInput
      label={label}
      aria-label={ariaLabel ?? label ?? name}
      readOnly={readOnly}
      value={text}
      error={error ? t("invalid") : undefined}
      onChange={(event) => setText(event.currentTarget.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit();
      }}
      className={kind === "character" ? undefined : "ows-code-field"}
    />
  );
}

/** A whole value typed as text: lists ("1, 2, 3") or structured values (JSON). */
function TextValue({
  value,
  schema,
  label,
  onChange,
  readOnly,
}: {
  value: NamelistValue;
  schema?: OptionSchema;
  label: string;
  onChange: (value: NamelistValue) => void;
  readOnly?: boolean;
}) {
  const t = useT(messages);
  const { text, setText, error, setError } = useTyped(value);
  const structured = structuredNamelistValue(value);
  // What is kept is written again in its own form, even when the value stays the same
  const keep = (next: NamelistValue) => {
    setText(formatNamelistValue(next));
    onChange(next);
  };
  const commit = () => {
    if (readOnly) return;
    if (structured) {
      try {
        const parsed: unknown = JSON.parse(text);
        if (!validNamelistJson(parsed)) {
          setError(true);
          return;
        }
        setError(false);
        keep(parsed);
      } catch {
        setError(true);
      }
      return;
    }
    const parsed = parseNamelistValue(text, schema);
    setError(parsed === null);
    if (parsed !== null) keep(parsed);
  };
  if (structured)
    return (
      <Textarea
        readOnly={readOnly}
        aria-label={label}
        value={text}
        minRows={3}
        autosize
        maxRows={12}
        error={error ? t("invalid") : undefined}
        onChange={(event) => setText(event.currentTarget.value)}
        onBlur={commit}
        className="ows-code-field"
      />
    );
  return (
    <TextInput
      readOnly={readOnly}
      aria-label={label}
      value={text}
      error={error ? t("invalid") : undefined}
      onChange={(event) => setText(event.currentTarget.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit();
      }}
      className="ows-code-field"
    />
  );
}

/**
 * One namelist option as a row of the table: its name and what it does, then its value, one
 * field per domain when it differs per domain, one field across the domains otherwise. A value
 * typed here by hand is marked and can always be undone.
 */
export function OptionEditor({
  name,
  value,
  schema,
  domains,
  label,
  overridden,
  onChange,
  onReset,
  readOnly,
}: {
  name: string;
  value: NamelistValue;
  schema?: OptionSchema;
  domains: number;
  label?: string;
  overridden?: boolean;
  onChange: (value: NamelistValue) => void;
  onReset: () => void;
  readOnly?: boolean;
}) {
  const t = useT(messages);
  // A project without a domain yet still shows one field, which applies to every domain
  const count = Math.max(1, domains);
  const perDomain =
    schema?.per_domain &&
    !structuredNamelistValue(value) &&
    (!Array.isArray(value) || value.every((item) => item === null || typeof item !== "object"));
  const values: (Scalar | null)[] = Array.from({ length: count }, (_, index) => {
    const item = Array.isArray(value)
      ? index < value.length
        ? value[index]
        : (schema?.default ?? value[0] ?? null)
      : value;
    return item === undefined || (typeof item === "object" && item !== null) ? null : item;
  });
  const scalar = !Array.isArray(value) && !structuredNamelistValue(value);
  const domainLabel = (index: number) =>
    `${label ?? name} · ${t("domainShort", { n: String(index + 1).padStart(2, "0") })}`;
  let cells: ReactNode;
  if (perDomain)
    cells = values.map((item, index) => (
      <div key={index}>
        <NamelistField
          name={name}
          schema={schema}
          readOnly={readOnly}
          clearable={domains > 0}
          value={item}
          ariaLabel={domains > 1 ? domainLabel(index) : (label ?? name)}
          onChange={(next) => {
            const updated = [...values];
            updated[index] = next;
            onChange(domains > 0 ? updated : next);
          }}
        />
      </div>
    ));
  else if (scalar)
    cells = (
      <div className="ows-nl-span">
        <NamelistField
          name={name}
          schema={schema}
          readOnly={readOnly}
          ariaLabel={label ?? name}
          value={value as Scalar | null}
          onChange={(next) => next !== null && onChange(next)}
        />
      </div>
    );
  else
    cells = (
      <div className="ows-nl-span">
        <TextValue
          readOnly={readOnly}
          value={value}
          schema={schema}
          label={structuredNamelistValue(value) ? `${label ?? name} (JSON)` : (label ?? name)}
          onChange={onChange}
        />
      </div>
    );
  return (
    <NamelistRow
      name={name}
      label={label}
      info={<OptionInfo name={name} schema={schema} />}
      modified={overridden}
      onUndo={onReset}
    >
      {cells}
    </NamelistRow>
  );
}
