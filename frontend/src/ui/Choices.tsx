/**
 * One among several, side by side (a type of turbine, a variable): the same soft track as the selectors, whose
 * white glides to the one clicked. In groups under their names, if they have some; a search when there are many.
 */
import { Input } from "@mantine/core";
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";

import { defineMessages, useT } from "../i18n";
import { common } from "../i18n/common";
import { DURATION } from "../motion";
import { Fold } from "./Fold";
import { Glide, useGlide } from "./Glide";
import { GlyphSearch } from "./icons";
import { SEARCH_FROM } from "./ListSelect";

const messages = defineMessages({
  en: { none: "None" },
  fr: { none: "Aucun résultat" },
});

interface Choice {
  key: string;
  name: ReactNode;
  /** Under the name */
  detail?: ReactNode;
  /** On its right */
  aside?: ReactNode;
  /** What the search looks in */
  words: string;
  group?: string;
}

interface Props {
  items: Choice[];
  value: string;
  onChange: (key: string) => void;
  label: string;
  /** The least width of one, in pixels */
  width?: number;
}

export function Choices({ items, value, onChange, label, width = 300 }: Props) {
  const t = useT(messages);
  const tc = useT(common);
  const glide = useGlide();
  const [search, setSearch] = useState("");
  const needle = search.trim().toLocaleLowerCase();
  const shown = needle
    ? items.filter(({ words }) => needle.split(/\s+/).every((word) => words.toLocaleLowerCase().includes(word)))
    : items;
  const groups = [...new Set(shown.map(({ group }) => group))];
  return (
    <div className="ows-choices" style={{ "--choice-w": `${width}px` } as CSSProperties}>
      {items.length >= SEARCH_FROM && (
        <Input
          type="search"
          className="ows-choices-search"
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && shown.length) onChange(shown[0].key);
          }}
          placeholder={tc("search")}
          aria-label={tc("search")}
          leftSection={<GlyphSearch size={16} stroke={1.7} />}
        />
      )}
      <div ref={glide.parent} className="ows-choices-list" role="group" aria-label={label}>
        <Glide
          glide={glide}
          active={shown.some(({ key }) => key === value) ? value : null}
          className="ows-choice-glide"
        />
        {groups
          .map((group) => ({ group, among: shown.filter((item) => item.group === group) }))
          .map(({ group, among }) => (
            <section key={group ?? ""}>
              {group && <h4 className="ows-choices-group">{group}</h4>}
              <div className="ows-choices-track" style={{ "--n": among.length } as CSSProperties}>
                {among.map((item) => (
                  <button
                    key={item.key}
                    ref={glide.item(item.key)}
                    type="button"
                    className="ows-choice-tile"
                    aria-pressed={item.key === value}
                    onClick={() => onChange(item.key)}
                  >
                    <span className="ows-choice-text">
                      <span className="ows-choice-name">{item.name}</span>
                      {item.detail && <span className="ows-choice-detail">{item.detail}</span>}
                    </span>
                    {item.aside && <span className="ows-choice-aside">{item.aside}</span>}
                  </button>
                ))}
              </div>
            </section>
          ))}
        {!shown.length && <p className="ows-choices-none">{t("none")}</p>}
      </div>
    </div>
  );
}

/**
 * A choice among several as a section that opens: closed, what is chosen on its right; open, all there is. It
 * closes once the white has reached the one clicked, as a list does.
 */
export function ChoiceFold({ title, aside, ...props }: Omit<Props, "label"> & { title: string; aside?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const chosen = props.items.find(({ key }) => key === props.value);
  return (
    <Fold
      title={title}
      open={open}
      onOpenChange={(next) => {
        window.clearTimeout(timer.current);
        setOpen(next);
      }}
      aside={
        chosen && (
          <>
            <b>{chosen.name}</b>
            <span>{aside ?? chosen.detail}</span>
          </>
        )
      }
    >
      <Choices
        {...props}
        label={title}
        onChange={(key) => {
          props.onChange(key);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setOpen(false), key === props.value ? 0 : DURATION.large);
        }}
      />
    </Fold>
  );
}
