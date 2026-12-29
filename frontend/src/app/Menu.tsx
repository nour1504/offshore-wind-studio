/**
 * The menu, hidden at first: the round button at the top left opens it over the page, which stays
 * visible behind a light blur. One column that scrolls: the main pages in large, the open project,
 * its pages in three groups; at the top the language and the display, at the bottom the search,
 * help, settings and quit. A choice glides the highlight to it, the menu closes, then the page
 * changes with its usual transition (it starts once the menu is gone, so that the transition never
 * shows a menu half closed).
 */
import { SegmentedControl, Select, Tooltip, useComputedColorScheme, useMantineColorScheme } from "@mantine/core";
import { useFocusTrap, useMergedRef } from "@mantine/hooks";
import { type MouseEvent, useCallback, useEffect, useId, useRef, useState } from "react";

import { useCases } from "../api/cases";
import { defineMessages, useLang, useT } from "../i18n";
import { prefersReducedMotion, withViewTransition } from "../motion";
import { href, navigate, prepare, stay } from "../router";
import { BrowserSession } from "../ui/BrowserSession";
import { CommandPalette } from "../ui/CommandPalette";
import { Glide, useGlide } from "../ui/Glide";
import { type Glyph, GlyphChoose, GlyphMenu, GlyphProject } from "../ui/icons";
import { NavSnake } from "../ui/NavSnake";
import { GLOBAL_SECTIONS, PROJECT_SECTIONS, sectionMessages } from "./sections";

const messages = defineMessages({
  en: {
    open: "Open the menu",
    close: "Close the menu",
    navigation: "Navigation",
    project: "Project",
    switchProject: "Switch project",
    theme: "Light or dark display",
    language: "Language",
  },
  fr: {
    open: "Ouvrir le menu",
    close: "Fermer le menu",
    navigation: "Navigation",
    project: "Projet",
    switchProject: "Changer de projet",
    theme: "Affichage clair ou sombre",
    language: "Langue",
  },
});

/** The highlight reaches the entry, then the menu closes; the page changes once it has gone
    (the veil fades in 240 ms after 60 ms, the column has left by then). */
const CLOSE_AFTER = 240;
const GONE_AFTER = 300;
/** The large entries of the menu */
const BIG = new Set(["global:projects", "global:compute", "global:observations"]);

/** The sun and the moon turn into each other: the disc swells and is bitten into as the rays go in. */
function SunMoon({ moon, size = 17 }: { moon: boolean; size?: number }) {
  const mask = `ows-bite-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg
      className="ows-sunmoon"
      data-moon={moon || undefined}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <mask id={mask}>
        <rect width="24" height="24" fill="#fff" />
        <circle className="ows-sunmoon-bite" r="6" fill="#000" />
      </mask>
      <circle className="ows-sunmoon-disc" cx="12" cy="12" fill="currentColor" mask={`url(#${mask})`} />
      <g className="ows-sunmoon-rays" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
        {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
          <line key={angle} x1="12" y1="2.6" x2="12" y2="4.6" transform={`rotate(${angle} 12 12)`} />
        ))}
      </g>
    </svg>
  );
}

function ColorSchemeToggle() {
  const { setColorScheme } = useMantineColorScheme();
  const computed = useComputedColorScheme("light");
  const t = useT(messages);
  // The new look spreads in a circle from the button (a view transition, see styles.css)
  const toggle = (event: MouseEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const root = document.documentElement.style;
    withViewTransition("theme", () => {
      root.setProperty("--ows-reveal-x", `${x}px`);
      root.setProperty("--ows-reveal-y", `${y}px`);
      root.setProperty(
        "--ows-reveal-r",
        `${Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))}px`,
      );
      setColorScheme(computed === "dark" ? "light" : "dark");
    });
  };
  return (
    <Tooltip label={t("theme")}>
      <button type="button" className="ows-menu-round" aria-label={t("theme")} onClick={toggle}>
        <SunMoon moon={computed !== "dark"} size={22} />
      </button>
    </Tooltip>
  );
}

function LanguageSwitch() {
  const { lang, setLang } = useLang();
  const t = useT(messages);
  return (
    <SegmentedControl
      className="ows-menu-lang"
      aria-label={t("language")}
      value={lang}
      onChange={(value) => setLang(value)}
      data={[
        { value: "fr", label: "FR" },
        { value: "en", label: "EN" },
      ]}
    />
  );
}

/** The open project, as a row of the menu that opens the list of projects. */
function ProjectSwitcher({ caseId, onPick }: { caseId: string; onPick: (id: string) => void }) {
  const cases = useCases();
  const t = useT(messages);
  return (
    <Select
      aria-label={t("switchProject")}
      searchable
      allowDeselect={false}
      value={caseId}
      data={(cases.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
      onChange={(value) => value && value !== caseId && onPick(value)}
      leftSection={<GlyphProject size={26} />}
      leftSectionWidth={59}
      rightSection={<GlyphChoose size={20} stroke={1.6} />}
      rightSectionWidth={52}
      rightSectionPointerEvents="none"
      withCheckIcon={false}
      comboboxProps={{ zIndex: 300, offset: 4 }}
      variant="unstyled"
      className="ows-menu-project ows-nav-link"
    />
  );
}

/** A round button of the capsule at the bottom (help, settings) */
function Round({
  label,
  glyph: Icon,
  active,
  onClick,
}: {
  label: string;
  glyph: Glyph;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <Tooltip label={label} position="top">
      <button
        type="button"
        className="ows-menu-round"
        aria-label={label}
        aria-current={active ? "page" : undefined}
        data-active={active || undefined}
        onClick={onClick}
      >
        <Icon size={23} />
      </button>
    </Tooltip>
  );
}

interface MenuProps {
  caseId: string | null;
  section: string;
  /** Told when the menu opens or closes (the page behind it is then out of reach) */
  onOpenChange: (open: boolean) => void;
}

export function Menu({ caseId, section, onOpenChange }: MenuProps) {
  const t = useT(messages);
  const ts = useT(sectionMessages);
  const [open, setOpen] = useState(false);
  // The entry just chosen: the highlight glides to it before the menu closes
  const [chosen, setChosen] = useState<string | null>(null);
  // Each opening starts a new hover highlight, without the last one's place
  const [round, setRound] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  const pending = useRef<string | null>(null);
  const trap = useFocusTrap(open);
  const rootRef = useMergedRef(root, trap);
  const glide = useGlide();
  const activeKey = caseId ? `project:${section}` : `global:${section}`;
  const shown = chosen ?? activeKey;

  useEffect(() => onOpenChange(open), [open, onOpenChange]);
  // Open, it says so on the page: the scenes under its veil pause (motion.ts, menuOpen)
  useEffect(() => {
    document.documentElement.toggleAttribute("data-ows-menu", open);
    return () => document.documentElement.removeAttribute("data-ows-menu");
  }, [open]);
  const later = useCallback((ms: number, run: () => void) => {
    if (ms <= 0) run();
    else timers.current.push(window.setTimeout(run, ms));
  }, []);
  const clear = useCallback(() => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
  }, []);

  const hide = useCallback(() => {
    clear();
    pending.current = null;
    button.current?.focus({ preventScroll: true });
    setOpen(false);
  }, [clear]);

  const show = () => {
    clear();
    // A page asked for just before: it comes now, the menu opens over it
    if (pending.current) {
      navigate(pending.current);
      pending.current = null;
    }
    setChosen(null);
    setRound((n) => n + 1);
    // The list back at the top, the active entry brought into view if it is out of it
    const node = list.current;
    const item = glide.nodes.get(activeKey);
    if (node) {
      node.scrollTop = 0;
      if (item) {
        const bottom = item.getBoundingClientRect().bottom - node.getBoundingClientRect().top;
        const limit = node.clientHeight - 132;
        if (bottom > limit) node.scrollTop = bottom - limit;
      }
    }
    setOpen(true);
  };

  /** Goes to a page: the highlight glides to its entry (if it has one), the menu closes, then the
      page changes. Nothing waits with reduced motion. */
  const go = (path: string, key: string | null) => {
    if (!open) return;
    // The last choice made is the one kept
    clear();
    pending.current = null;
    const reduced = prefersReducedMotion();
    if (key) setChosen(key);
    const same = key === activeKey;
    // The page gets ready while the menu closes
    if (same) stay();
    else {
      prepare(path);
      pending.current = path;
    }
    later(reduced || !key ? 0 : CLOSE_AFTER, () => {
      hide();
      if (same) return;
      pending.current = path;
      later(reduced ? 0 : GONE_AFTER, () => {
        pending.current = null;
        navigate(path);
      });
    });
  };

  // Escape closes, unless it closes something of the menu first (the list of projects)
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const target = event.target as HTMLElement | null;
      if (target && target !== document.body && !root.current?.contains(target)) return;
      if (target && target !== button.current && target.getAttribute("aria-expanded") === "true") return;
      hide();
    };
    // Before the list of projects closes itself on the same key
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [open, hide]);

  // The wheel scrolls the column only, never the page behind
  useEffect(() => {
    const node = root.current;
    if (!node || !open) return;
    const wheel = (event: WheelEvent) => {
      if (!list.current?.contains(event.target as Node)) event.preventDefault();
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [open]);

  const entry = (key: string, path: string, label: string, Icon: Glyph, size: "big" | "small") => {
    const active = key === activeKey;
    return (
      <a
        key={key}
        ref={glide.item(key)}
        href={href(path)}
        onClick={(event) => {
          event.preventDefault();
          go(path, key);
        }}
        className="ows-menu-item ows-nav-link"
        data-size={size}
        data-active={key === shown || undefined}
        aria-current={active ? "page" : undefined}
      >
        <Icon size={size === "big" ? 30 : 26} />
        <span>{label}</span>
      </a>
    );
  };

  const groups = ["prepare", "run", "analyse"] as const;
  const help = GLOBAL_SECTIONS.find((s) => s.key === "help");
  const settings = GLOBAL_SECTIONS.find((s) => s.key === "settings");

  return (
    <div ref={rootRef} className="ows-menu" data-open={open || undefined}>
      <button
        ref={button}
        type="button"
        className="ows-menu-button"
        aria-label={t(open ? "close" : "open")}
        aria-expanded={open}
        aria-controls="ows-menu-panel"
        onClick={() => (open ? hide() : show())}
      >
        <GlyphMenu size={22} stroke={1.8} />
      </button>
      <button type="button" className="ows-menu-veil" tabIndex={-1} aria-hidden="true" onClick={hide} />
      <nav id="ows-menu-panel" className="ows-menu-panel" aria-label={t("navigation")}>
        <div className="ows-menu-shade" aria-hidden="true" />
        <div className="ows-menu-top">
          <LanguageSwitch />
          <ColorSchemeToggle />
        </div>
        <div ref={list} className="ows-menu-list">
          <div ref={glide.parent} className="ows-menu-column">
            <NavSnake key={round} />
            <Glide
              glide={glide}
              active={shown}
              className={BIG.has(shown) ? "ows-nav-glide ows-menu-glide-big" : "ows-nav-glide"}
            />
            {GLOBAL_SECTIONS.filter((s) => s.key !== "settings" && s.key !== "help").map((s) =>
              entry(`global:${s.key}`, s.key, ts(`global.${s.key}`), s.glyph, "big"),
            )}
            {caseId && (
              <>
                <div className="ows-menu-group" data-space="16">
                  {t("project")}
                </div>
                <ProjectSwitcher caseId={caseId} onPick={(id) => go(`projects/${id}/overview`, null)} />
                {groups.map((group) => (
                  <div key={group} role="group" aria-label={ts(`groups.${group}`)}>
                    <div className="ows-menu-group" data-space={group === "prepare" ? "16" : "12"} aria-hidden="true">
                      {ts(`groups.${group}`)}
                    </div>
                    {PROJECT_SECTIONS.filter((s) => s.group === group).map((s) =>
                      entry(
                        `project:${s.key}`,
                        `projects/${caseId}/${s.key}`,
                        ts(`project.${s.key}`),
                        s.glyph,
                        "small",
                      ),
                    )}
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
        <div className="ows-menu-bottom">
          <CommandPalette
            caseId={caseId}
            onOpen={() => {
              if (open) hide();
            }}
          />
          <div className="ows-menu-capsule">
            {help && (
              <Round
                label={ts("global.help")}
                glyph={help.glyph}
                active={!caseId && section === "help"}
                onClick={() => go("help", null)}
              />
            )}
            {settings && (
              <Round
                label={ts("global.settings")}
                glyph={settings.glyph}
                active={!caseId && section === "settings"}
                onClick={() => go("settings", null)}
              />
            )}
            <BrowserSession
              onOpen={() => {
                if (open) hide();
              }}
            />
          </div>
        </div>
      </nav>
    </div>
  );
}
