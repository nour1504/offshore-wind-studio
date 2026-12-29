/**
 * Go anywhere from the keyboard (Ctrl+K, as in Raycast or Linear): every page of the open
 * project, the general pages, the other projects and a few display actions. Only a shortcut:
 * every destination stays where it is in the menu. Tab on a project lists its pages under its
 * name; Enter still opens it.
 */
import {
  Box,
  Group,
  Kbd,
  Modal,
  ScrollArea,
  Text,
  TextInput,
  UnstyledButton,
  useComputedColorScheme,
  useMantineColorScheme,
} from "@mantine/core";
import { useHotkeys, useMergedRef, useOs } from "@mantine/hooks";
import { IconLanguage } from "@tabler/icons-react";
import { type ComponentType, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { useCases } from "../api/cases";
import { GLOBAL_SECTIONS, PROJECT_SECTIONS, sectionMessages } from "../app/sections";
import { defineMessages, useLang, useT } from "../i18n";
import { common } from "../i18n/common";
import { navigate } from "../router";
import { Glide, useGlide } from "./Glide";
import { GlyphArrowRight, GlyphFolder, GlyphMoon, GlyphSearch, GlyphSun } from "./icons";
import { useMorphingDialog } from "./Morph";
import { useVanish } from "./vanish";

const messages = defineMessages({
  en: {
    title: "Go to",
    placeholder: "A page, a project, an action…",
    groups: { project: "This project", general: "General", projects: "Projects", actions: "Display" },
    dark: "Switch to dark display",
    light: "Switch to light display",
    language: "Interface in French",
    none: "Nothing matches.",
    keys: "to choose",
    enter: "to open",
    escape: "to close",
    pages: "project pages",
    back: "back",
  },
  fr: {
    title: "Aller à",
    placeholder: "Une page, un projet, une action…",
    groups: { project: "Ce projet", general: "Général", projects: "Projets", actions: "Affichage" },
    dark: "Passer en affichage sombre",
    light: "Passer en affichage clair",
    language: "Interface en anglais",
    none: "Aucun résultat.",
    keys: "pour choisir",
    enter: "pour ouvrir",
    escape: "pour fermer",
    pages: "pages du projet",
    back: "retour",
  },
});

interface Item {
  key: string;
  group: "scope" | "project" | "general" | "projects" | "actions";
  label: string;
  /** For a project: its id, to list its pages */
  project?: string;
  detail?: string;
  icon: ComponentType<{ size?: number; stroke?: number }>;
  run: () => void;
}

/** Lower case without accents, so that "periode" finds "Période". */
const plain = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** The green pill at the bottom of the menu, and Ctrl+K anywhere; `onOpen`: told as the palette opens. */
export function CommandPalette({ caseId, onOpen }: { caseId: string | null; onOpen?: () => void }) {
  const t = useT(messages);
  const tc = useT(common);
  const ts = useT(sectionMessages);
  const os = useOs();
  const morph = useMorphingDialog();
  const cases = useCases();
  const { lang, setLang } = useLang();
  const { setColorScheme } = useMantineColorScheme();
  const scheme = useComputedColorScheme("light");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  // The project whose pages are listed, its name written before the text typed
  const [scope, setScope] = useState<{ id: string; name: string } | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const chip = useRef<HTMLButtonElement>(null);
  const [chipWidth, setChipWidth] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const fieldRef = useMergedRef(field, useVanish());
  const glide = useGlide();

  const open = () => {
    onOpen?.();
    morph.open();
  };
  useHotkeys([["mod+K", () => (morph.opened ? morph.close() : open())]], []);

  const items = useMemo<Item[]>(() => {
    if (scope) {
      return PROJECT_SECTIONS.map((section) => ({
        key: `s:${section.key}`,
        group: "scope" as const,
        label: ts(`project.${section.key}`),
        detail: ts(`groups.${section.group}`),
        icon: section.glyph,
        run: () => navigate(`projects/${scope.id}/${section.key}`),
      }));
    }
    const all: Item[] = [];
    if (caseId) {
      for (const section of PROJECT_SECTIONS) {
        all.push({
          key: `p:${section.key}`,
          group: "project",
          label: ts(`project.${section.key}`),
          detail: ts(`groups.${section.group}`),
          icon: section.glyph,
          run: () => navigate(`projects/${caseId}/${section.key}`),
        });
      }
    }
    for (const section of GLOBAL_SECTIONS) {
      all.push({
        key: `g:${section.key}`,
        group: "general",
        label: ts(`global.${section.key}`),
        icon: section.glyph,
        run: () => navigate(section.key),
      });
    }
    for (const item of cases.data ?? []) {
      if (item.id === caseId) continue;
      all.push({
        key: `c:${item.id}`,
        group: "projects",
        project: item.id,
        label: item.name,
        detail: item.id,
        icon: GlyphFolder,
        run: () => navigate(`projects/${item.id}/overview`),
      });
    }
    all.push({
      key: "a:scheme",
      group: "actions",
      label: t(scheme === "dark" ? "light" : "dark"),
      icon: scheme === "dark" ? GlyphSun : GlyphMoon,
      run: () => setColorScheme(scheme === "dark" ? "light" : "dark"),
    });
    all.push({
      key: "a:lang",
      group: "actions",
      label: t("language"),
      detail: lang === "fr" ? "EN" : "FR",
      icon: IconLanguage,
      run: () => setLang(lang === "fr" ? "en" : "fr"),
    });
    return all;
  }, [scope, caseId, cases.data, ts, t, scheme, setColorScheme, lang, setLang]);

  const shown = useMemo(() => {
    const words = plain(query).split(/\s+/).filter(Boolean);
    return words.length
      ? items.filter((item) => words.every((word) => plain(`${item.label} ${item.detail ?? ""}`).includes(word)))
      : items;
  }, [items, query]);
  const current = shown[Math.min(active, shown.length - 1)];

  useEffect(() => setActive(0), [query, scope]);
  useEffect(() => {
    if (!morph.opened) {
      setQuery("");
      setScope(null);
    }
  }, [morph.opened]);
  useLayoutEffect(() => setChipWidth(scope && chip.current ? chip.current.offsetWidth : 0), [scope]);
  useEffect(() => {
    if (current)
      list.current?.querySelector(`[data-key="${CSS.escape(current.key)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current]);

  // The palette disappears at once, then the page changes with its own transition
  const choose = (item: Item | undefined) => {
    if (!item) return;
    morph.dismiss();
    window.setTimeout(item.run, 0);
  };

  const groups = (["scope", "project", "general", "projects", "actions"] as const).filter((group) =>
    shown.some((item) => item.group === group),
  );

  return (
    <>
      <UnstyledButton
        ref={morph.trigger}
        onClick={open}
        className="ows-search-button"
        title={`${os === "macos" ? "⌘" : "Ctrl"} K`}
        aria-keyshortcuts="Control+K"
      >
        <GlyphSearch size={21} stroke={1.8} />
        <span>{tc("search")}</span>
      </UnstyledButton>
      <Modal
        {...morph.modalProps}
        withCloseButton={false}
        size={560}
        yOffset="12vh"
        centered={false}
        padding={0}
        aria-label={t("title")}
        className="ows-palette"
      >
        <TextInput
          data-autofocus
          variant="unstyled"
          size="md"
          px="md"
          py={6}
          ref={fieldRef}
          leftSection={
            <span className="ows-palette-lead">
              <GlyphSearch size={18} />
              {scope && (
                <button
                  ref={chip}
                  key={scope.id}
                  type="button"
                  tabIndex={-1}
                  className="ows-palette-chip"
                  onClick={() => {
                    setScope(null);
                    field.current?.focus();
                  }}
                  aria-label={`${scope.name}, ${t("back")}`}
                >
                  <span className="ows-palette-chip-name">{scope.name}</span>
                  <span aria-hidden="true">›</span>
                </button>
              )}
            </span>
          }
          leftSectionWidth={scope ? 46 + chipWidth : 42}
          leftSectionPointerEvents={scope ? "auto" : "none"}
          placeholder={t("placeholder")}
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActive((index) => Math.min(index + 1, shown.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((index) => Math.max(index - 1, 0));
            } else if (event.key === "Enter") {
              event.preventDefault();
              choose(current);
            } else if (event.key === "Tab" && !event.shiftKey && !scope && current?.project) {
              event.preventDefault();
              setScope({ id: current.project, name: current.label });
              setQuery("");
            } else if (event.key === "Backspace" && scope && !query) {
              event.preventDefault();
              setScope(null);
            }
          }}
          aria-controls="ows-palette-list"
          aria-activedescendant={current ? `ows-palette-${current.key}` : undefined}
          className="ows-palette-input"
        />
        <ScrollArea.Autosize mah="50vh" type="scroll">
          <Box ref={list} p={6} id="ows-palette-list" role="listbox">
            <Box
              key={scope?.id ?? ""}
              ref={glide.parent}
              pos="relative"
              className="ows-palette-pane"
              data-way={scope ? "in" : undefined}
            >
              <Glide glide={glide} active={current?.key} duration={140} />
              {shown.length === 0 && (
                <Text size="sm" c="dimmed" ta="center" py="lg">
                  {t("none")}
                </Text>
              )}
              {groups.map((group) => (
                <Box key={group} mb={4}>
                  {group !== "scope" && (
                    <Text size="xs" c="dimmed" fw={600} px="sm" pt={8} pb={4}>
                      {t(`groups.${group}`)}
                    </Text>
                  )}
                  {shown
                    .filter((item) => item.group === group)
                    .map((item) => {
                      const index = shown.indexOf(item);
                      return (
                        <UnstyledButton
                          key={item.key}
                          ref={glide.item(item.key)}
                          id={`ows-palette-${item.key}`}
                          data-key={item.key}
                          role="option"
                          aria-selected={item === current}
                          className="ows-palette-item"
                          style={{ "--i": Math.min(index, 14) }}
                          data-active={item === current || undefined}
                          onMouseMove={() => index !== active && setActive(index)}
                          onClick={() => choose(item)}
                          tabIndex={-1}
                        >
                          <item.icon size={18} stroke={1.6} />
                          <Text size="sm" fw={500} style={{ flex: 1 }} truncate>
                            {item.label}
                          </Text>
                          {item.detail && (
                            <Text size="xs" c="dimmed">
                              {item.detail}
                            </Text>
                          )}
                          <GlyphArrowRight size={14} className="ows-palette-arrow" />
                        </UnstyledButton>
                      );
                    })}
                </Box>
              ))}
            </Box>
          </Box>
        </ScrollArea.Autosize>
        <Group gap="md" px="md" py={8} className="ows-palette-foot">
          <Text size="xs" c="dimmed">
            <Kbd size="xs">↑</Kbd> <Kbd size="xs">↓</Kbd> {t("keys")}
          </Text>
          <Text size="xs" c="dimmed">
            <Kbd size="xs">↵</Kbd> {t("enter")}
          </Text>
          <Text size="xs" c="dimmed">
            <Kbd size="xs">Esc</Kbd> {t("escape")}
          </Text>
          {!scope && current?.project && (
            <Text size="xs" c="dimmed">
              <Kbd size="xs">Tab</Kbd> {t("pages")}
            </Text>
          )}
          {scope && (
            <Text size="xs" c="dimmed">
              <Kbd size="xs">⌫</Kbd> {t("back")}
            </Text>
          )}
        </Group>
      </Modal>
    </>
  );
}
