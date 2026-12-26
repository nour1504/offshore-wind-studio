/**
 * The choice of what a page shows below (a turbine type, a farm): a wide button with the name of
 * the chosen one, which opens a floating list (name, a line under it, a figure on the right, a tick
 * on the chosen one). A search field at the top beyond eight. Arrows, Enter and Escape work.
 */
import { Combobox, UnstyledButton, useCombobox } from "@mantine/core";
import { IconChevronDown } from "@tabler/icons-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { defineMessages, useT } from "../i18n";
import { GlyphCheck, GlyphSearch } from "./icons";

const messages = defineMessages({
  en: { search: "Search", none: "None" },
  fr: { search: "Rechercher", none: "Aucun" },
});

export interface ListItem {
  key: string;
  name: string;
  /** Before the name, in the button and in the list (the symbol of a farm) */
  mark?: ReactNode;
  /** Under the name */
  detail?: string;
  /** On the right of the line */
  aside?: string;
}

const SEARCH_FROM = 9;

export function ListSelect({ items, value, onChange, label, plain = false }: {
  items: ListItem[];
  value: string;
  onChange: (key: string) => void;
  label: string;
  /** Only the name in the button, not the detail */
  plain?: boolean;
}) {
  const t = useT(messages);
  const [search, setSearch] = useState("");
  const searchable = items.length >= SEARCH_FROM;
  const combobox = useCombobox({
    onDropdownClose: () => { combobox.resetSelectedOption(); setSearch(""); },
    onDropdownOpen: () => combobox.updateSelectedOptionIndex("active"),
  });
  // With a search field, typing goes there as soon as the list is shown (its transition mounts it
  // a few images after the click)
  const searchRef = useRef<HTMLInputElement>(null);
  const opened = combobox.dropdownOpened;
  useEffect(() => {
    if (!opened || !searchable) return;
    let raf = 0, tries = 0;
    const focus = () => {
      const input = searchRef.current;
      if (input && input.isConnected && input.offsetParent !== null) input.focus();
      else if (++tries < 40) raf = requestAnimationFrame(focus);
    };
    raf = requestAnimationFrame(focus);
    return () => cancelAnimationFrame(raf);
  }, [opened, searchable]);
  // What is typed lights the first match, for Enter to choose it
  useEffect(() => {
    if (search.trim()) combobox.selectFirstOption();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);
  const chosen = items.find((item) => item.key === value) ?? items[0];
  const needle = search.trim().toLocaleLowerCase();
  const shown = needle ? items.filter((item) => `${item.key} ${item.name} ${item.detail ?? ""}`.toLocaleLowerCase().includes(needle)) : items;

  return (
    <Combobox
      store={combobox}
      onOptionSubmit={(key) => { onChange(key); combobox.closeDropdown(); }}
      position="bottom-start"
      offset={8}
      width="target"
      classNames={{ dropdown: "ows-type-list" }}
    >
      <Combobox.Target targetType="button">
        <UnstyledButton className="ows-type-select" data-open={combobox.dropdownOpened || undefined} aria-label={label} onClick={() => combobox.toggleDropdown()}>
          {chosen?.mark}
          <span className="ows-type-select-name">{chosen?.name}</span>
          {!plain && chosen?.detail && <span className="ows-type-select-size">{chosen.detail}</span>}
          <span className="ows-type-select-gap" />
          <IconChevronDown className="ows-type-select-chevron" size={18} stroke={1.8} aria-hidden />
        </UnstyledButton>
      </Combobox.Target>
      <Combobox.Dropdown>
        {searchable && (
          <Combobox.Search
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
            placeholder={t("search")}
            leftSection={<GlyphSearch size={15} stroke={1.7} />}
            aria-label={t("search")}
            ref={searchRef}
          />
        )}
        <Combobox.Options className="ows-type-options">
          {shown.map((item) => (
            <Combobox.Option key={item.key} value={item.key} active={item.key === value} className="ows-type-option">
              <span className="ows-type-option-text">
                <span className="ows-type-option-name">{item.mark}{item.name}</span>
                {item.detail && <span className="ows-type-option-size">{item.detail}</span>}
              </span>
              <span className="ows-type-option-usage">{item.aside}</span>
              <span className="ows-type-option-tick">{item.key === value && <GlyphCheck size={17} stroke={2.2} aria-hidden />}</span>
            </Combobox.Option>
          ))}
          {!shown.length && <Combobox.Empty>{t("none")}</Combobox.Empty>}
        </Combobox.Options>
      </Combobox.Dropdown>
    </Combobox>
  );
}
