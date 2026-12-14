import { Box, Group, Stack, Title, UnstyledButton, VisuallyHidden } from "@mantine/core";
import { createContext, type CSSProperties, type ReactNode, type RefObject, useContext, useEffect, useRef, useState } from "react";

import { defineMessages, useT } from "../i18n";
import { prefersReducedMotion } from "../motion";
import { Emblem, type PageAbout } from "./Emblem";
import { HelpLink } from "./Help";
import type { Glyph } from "./icons";

export type { PageAbout } from "./Emblem";

/** The page being shown (from the menu): its key, which names the model of its emblem, and its
    drawn icon, beside the title. */
export const PageMarkContext = createContext<{ key: string; glyph: Glyph } | null>(null);

interface PageProps {
  className?: string;
  title: ReactNode;
  /** Buttons on the right of the title */
  actions?: ReactNode;
  /** The help of the page, opened from its emblem at the right of the head */
  about?: PageAbout;
  /** Wide pages (maps, tables) use the full width */
  fluid?: boolean;
  children: ReactNode;
}

/** A page title whose letters come out of a blur one after the other, once per title (page titles only); words never break. */
export function Letters({ text }: { text: string }) {
  let n = 0;
  return (
    <>
      <VisuallyHidden>{text}</VisuallyHidden>
      <span className="ows-letters" aria-hidden="true">
        {text.split(/(\s+)/).map((word, w) => /^\s+$/.test(word) ? word : (
          <span key={w} className="ows-letters-word">
            {[...word].map((letter) => <span key={n} style={{ "--i": n++ } as CSSProperties}>{letter}</span>)}
          </span>
        ))}
      </span>
    </>
  );
}

const messages = defineMessages({ en: { sections: "Sections" }, fr: { sections: "Sections" } });

/**
 * Long pages: one dash per section on the right edge, the current one drawn longer; a click goes
 * to the section, the name shows on hover. The current section is the one under the pointer (as
 * soon as it passes over a section), else, as the page scrolls, the last one whose top has passed
 * the upper third of the screen (the first one at the top of the page, the last one at its bottom). Shown from four
 * sections, on wide screens.
 */
function SectionDashes({ content }: { content: RefObject<HTMLDivElement | null> }) {
  const t = useT(messages);
  const [sections, setSections] = useState<{ node: HTMLElement; title: string }[]>([]);
  const [seen, setSeen] = useState(0);
  useEffect(() => {
    const root = content.current;
    if (!root) return;
    const read = () => {
      const found = [...root.querySelectorAll<HTMLElement>(":scope > .ows-disclosure, :scope > * > .ows-disclosure, :scope > .ows-section")]
        .map((node) => ({ node, title: node.querySelector(".ows-disclosure-title, h3")?.textContent?.trim() ?? "" }))
        .filter((s) => s.title);
      setSections((previous) => previous.length === found.length && previous.every((p, k) => p.node === found[k].node && p.title === found[k].title) ? previous : found);
    };
    read();
    const changes = new MutationObserver(read);
    changes.observe(root, { childList: true, subtree: false });
    return () => changes.disconnect();
  }, [content]);
  useEffect(() => {
    const root = content.current;
    if (sections.length < 4 || !root) return;
    let frame = 0;
    // By the scroll: the last section whose top passed the line, the last one at the bottom
    const byScroll = () => {
      frame = 0;
      const top = document.querySelector(".ows-topbar")?.getBoundingClientRect().bottom ?? 0;
      const line = top + (window.innerHeight - top) / 3;
      let at = 0;
      // At the top of the page, the first one
      if (window.scrollY > 4) sections.forEach((s, k) => { if (s.node.getBoundingClientRect().top <= line) at = k; });
      const page = document.scrollingElement ?? document.documentElement;
      if (page.scrollHeight > window.innerHeight + 4 && window.scrollY + window.innerHeight >= page.scrollHeight - 4) {
        sections.forEach((s, k) => { if (s.node.getBoundingClientRect().top < window.innerHeight) at = k; });
      }
      setSeen(at);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(byScroll); };
    // By the pointer (or the keyboard's focus): the section it is in
    const under = (event: Event) => {
      const at = sections.findIndex((s) => s.node.contains(event.target as Node));
      if (at >= 0) setSeen(at);
    };
    byScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    root.addEventListener("pointerover", under);
    root.addEventListener("focusin", under);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      root.removeEventListener("pointerover", under);
      root.removeEventListener("focusin", under);
    };
  }, [sections, content]);
  if (sections.length < 4) return null;
  return (
    <nav className="ows-dashes" aria-label={t("sections")}>
      {sections.map((s, k) => (
        <UnstyledButton key={k} className="ows-dash" data-active={k === seen || undefined} aria-label={s.title} onClick={() => s.node.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" })}>
          <span className="ows-dash-line" />
          <span className="ows-dash-name">{s.title}</span>
        </UnstyledButton>
      ))}
    </nav>
  );
}

/** The frame of every page: icon, title, actions and the emblem, then the content. They come out
    of a blur in beats, the title letter by letter. No sentence under the title, by design. */
export function Page({ title, actions, about, fluid, children, className }: PageProps) {
  const mark = useContext(PageMarkContext);
  const Icon = mark?.glyph;
  const content = useRef<HTMLDivElement>(null);
  return (
    <Box className={["ows-page", className].filter(Boolean).join(" ")} maw={fluid ? undefined : "var(--ows-page-max)"} mx="auto" w="100%">
      <Group justify="space-between" align="flex-start" mb={about && mark ? 32 : 24} gap="md" wrap="wrap" className="ows-page-head">
        <Group gap="md" wrap="nowrap" align="flex-start" style={{ flex: "1 1 320px", minWidth: 0 }}>
          {Icon && (
            <span className="ows-page-icon" aria-hidden="true">
              <Icon size={22} stroke={1.6} />
            </span>
          )}
          <Stack gap={4} style={{ minWidth: 0 }}>
            <Title order={1}>{typeof title === "string" ? <Letters key={title} text={title} /> : title}</Title>
          </Stack>
        </Group>
        {(actions || (about && mark)) && (
          <Group gap="md" wrap="nowrap" align="center" className="ows-page-end">
            {actions && (
              <Group gap="xs" wrap="wrap" className="ows-page-actions">
                {actions}
              </Group>
            )}
            {about && mark && <Emblem model={mark.key} glyph={mark.glyph} about={about} />}
          </Group>
        )}
      </Group>
      <Stack ref={content} gap="xl" className="ows-page-content">{children}</Stack>
      <SectionDashes content={content} />
    </Box>
  );
}

interface SectionProps {
  className?: string;
  title?: ReactNode;
  actions?: ReactNode;
  help?: string;
  children: ReactNode;
  /** No inner padding: for tables and maps that reach the border */
  flush?: boolean;
}

/** An open section: structure comes from type and spacing, rather than nested cards. */
export function Section({ title, actions, help, children, flush, className }: SectionProps) {
  return (
    <Box component="section" className={["ows-section", flush && "ows-section-flush", className].filter(Boolean).join(" ")}>
      {(title || actions) && (
        <Group justify="space-between" align="flex-start" gap="sm" pb="md" wrap="wrap" className="ows-section-head">
          <Stack gap={2} style={{ flex: "1 1 240px", minWidth: 0 }}>
            {title && (
              <Group gap={6} wrap="nowrap">
                <Title order={3}>{title}</Title>
                {help && <HelpLink topic={help} size={16} />}
              </Group>
            )}
          </Stack>
          {actions && <Group gap="xs">{actions}</Group>}
        </Group>
      )}
      {children}
    </Box>
  );
}
