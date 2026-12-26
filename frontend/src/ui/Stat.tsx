import { CloseButton, Group, SimpleGrid, Text, Tooltip } from "@mantine/core";
import { createContext, type CSSProperties, type KeyboardEvent, type ReactNode, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";

import type { RunState } from "../api/types";
import { common } from "../i18n/common";
import { useT } from "../i18n";
import { EASE_GROW, prefersReducedMotion } from "../motion";
import { boxOf, GROW, overButton } from "./Morph";
import { SwapText } from "./Motion";
import { GlyphInfo } from "./icons";

interface StatProps {
  label: ReactNode;
  value: ReactNode;
  /** Written after the label ("Energy · MWh"), or after the value when it is not a text */
  unit?: ReactNode;
  /** One line under the value: reference, method, caveat */
  hint?: ReactNode;
  /** Longer explanation in a tooltip */
  info?: ReactNode;
  tone?: "default" | "good" | "bad" | "muted";
  /** A step of the work done: a line fills under the tile, in the order of the work (`order`) */
  filled?: boolean;
  /** Place of the tile in its band: the fill and the change of value follow it */
  order?: number;
  /** What the tile becomes when pressed (its chart): a card over the band, closed by its cross, a
      click on it or beside it, or Escape */
  opens?: () => ReactNode;
}

/** A tile pressed: the card it grows into, over its band */
type Opening = { node: HTMLElement; props: StatProps };
const Opener = createContext<((opening: Opening) => void) | null>(null);

const toneColor = { default: undefined, good: "teal.7", bad: "ember.7", muted: "dimmed" } as const;

/**
 * A key figure, one cell of its band: the label and its unit in small type, the value in large
 * type, swapped character by character when it changes; how to read it under it.
 */
export function Stat(props: StatProps) {
  const { label, value, unit, hint, info, tone = "default", filled, order = 0, opens } = props;
  const open = useContext(Opener);
  const textUnit = typeof unit === "string" || typeof unit === "number";
  const text = typeof value === "string" || typeof value === "number";
  const press = opens && open ? (node: HTMLElement) => open({ node, props }) : null;
  const pressable = press && {
    role: "button",
    tabIndex: 0,
    "aria-haspopup": "dialog" as const,
    onClick: (event: { currentTarget: HTMLElement }) => press(event.currentTarget),
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      press(event.currentTarget);
    },
  };
  return (
    <div className="ows-stat" data-filled={filled || undefined} style={{ "--k": order } as CSSProperties} {...pressable}>
      <StatHead label={label} unit={textUnit ? unit : undefined} info={info} />
      <Group gap={6} align="baseline" wrap="nowrap">
        <Text component="div" c={toneColor[tone]} className="ows-num ows-stat-value" data-text={text || undefined}>
          {text ? <SwapText text={String(value)} delay={order * 60} /> : value}
        </Text>
        {unit && !textUnit && unit}
      </Group>
      {hint && (
        <Text size="xs" c="dimmed" className="ows-stat-hint">
          {hint}
        </Text>
      )}
    </div>
  );
}

/** The label of a figure and its unit in small type, its explanation in a tooltip */
function StatHead({ label, unit, info }: Pick<StatProps, "label" | "unit" | "info">) {
  return (
    <Group gap={4} wrap="nowrap" className="ows-stat-head">
      <Text component="span" className="ows-stat-label">
        {label}
        {unit !== undefined && ` ·\u00a0${unit}`}
      </Text>
      {info && (
        <Tooltip label={info}>
          <GlyphInfo size={13} className="ows-info-icon" {...(typeof info === "string" ? { "aria-label": info } : { "aria-hidden": true })} />
        </Tooltip>
      )}
    </Group>
  );
}

/** Size of the value of an open card against the tile's (styles.css: 40 px, 24 px) */
const VALUE_SCALE = 24 / 40;
const SHUT = 220;

/**
 * The card a tile grows into, over its band, the way the windows grow out of their button
 * (ui/Morph.tsx): from the tile, its label and value staying where they are and growing, the others
 * fading, the band growing with it; its chart comes in between 15 % and 70 % of the way. It goes
 * back into its tile from where it stands, even halfway.
 */
function StatCard({ opening, onClosed }: { opening: Opening; onClosed: () => void }) {
  const tc = useT(common);
  const card = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const { node: tile, props } = opening;
  const { label, value, unit, info } = props;
  const textUnit = typeof unit === "string" || typeof unit === "number";
  const ms = (duration: number) => (prefersReducedMotion() ? 1 : duration);
  const parts = useCallback(() => {
    const surface = card.current!;
    const band = surface.parentElement!;
    return {
      surface,
      band,
      value: surface.querySelector<HTMLElement>(".ows-stat-card-value")!,
      inside: [...surface.querySelectorAll<HTMLElement>(".ows-stat-card-body, .ows-stat-card-close")],
      others: [...band.children].filter((node): node is HTMLElement => node instanceof HTMLElement && node.matches(".ows-stat") && node !== tile),
    };
  }, [tile]);

  useLayoutEffect(() => {
    const { surface, band, value, inside, others } = parts();
    const start = boxOf(tile);
    const end = surface.getBoundingClientRect();
    const from = band.getBoundingClientRect().height;
    const to = surface.offsetHeight + band.offsetHeight - band.clientHeight;
    tile.style.visibility = "hidden";
    const grow = { duration: ms(GROW), easing: EASE_GROW, fill: "both" as const };
    if (start) surface.animate([overButton(end, start), { clipPath: "inset(0px 0px 0px 0px round 0px)", transform: "none" }], grow);
    value.animate([{ transform: `scale(${VALUE_SCALE})` }, { transform: "none" }], grow);
    band.animate([{ height: `${from}px` }, { height: `${to}px` }], grow);
    for (const node of others) node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms(120), fill: "forwards" });
    for (const node of inside) node.animate([{ opacity: 0 }, { opacity: 0, offset: 0.15 }, { opacity: 1, offset: 0.7 }, { opacity: 1 }], { duration: ms(GROW), fill: "both" });
    surface.querySelector<HTMLElement>(".ows-stat-card-close")?.focus({ preventScroll: true });
    return () => { tile.style.visibility = ""; };
  }, [parts, tile]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const { surface, band, value, inside, others } = parts();
    // Where everything stands now, then the natural places, read before anything is drawn again
    const now = getComputedStyle(surface);
    const from = { clipPath: now.clipPath === "none" ? "inset(0px 0px 0px 0px round 0px)" : now.clipPath, transform: now.transform };
    const valueFrom = getComputedStyle(value).transform;
    const faded = inside.map((node) => [node, getComputedStyle(node).opacity] as const);
    const shown = others.map((node) => [node, getComputedStyle(node).opacity] as const);
    const height = band.getBoundingClientRect().height;
    for (const node of [surface, band, ...others]) node.getAnimations({ subtree: node === surface }).forEach((animation) => animation.cancel());
    const back = { duration: ms(SHUT), easing: EASE_GROW, fill: "forwards" as const };
    const start = boxOf(tile);
    const end = surface.getBoundingClientRect();
    const natural = band.getBoundingClientRect().height;
    surface.animate([from, start ? overButton(end, start) : { opacity: 0 }], back);
    value.animate([{ transform: valueFrom === "none" ? "none" : valueFrom }, { transform: `scale(${VALUE_SCALE})` }], back);
    band.animate([{ height: `${height}px` }, { height: `${natural}px` }], back);
    for (const [node, opacity] of faded) node.animate([{ opacity }, { opacity: 0, offset: 0.4 }, { opacity: 0 }], back);
    for (const [node, opacity] of shown) node.animate([{ opacity }, { opacity, offset: 0.5 }, { opacity: 1 }], { duration: ms(SHUT), fill: "forwards" });
    window.setTimeout(() => {
      for (const node of [band, ...others]) node.getAnimations().forEach((animation) => animation.cancel());
      tile.style.visibility = "";
      tile.focus({ preventScroll: true });
      onClosed();
    }, ms(SHUT));
  }, [parts, tile, onClosed]);

  // Escape, or a press beside the card
  useEffect(() => {
    const key = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") close(); };
    const beside = (event: PointerEvent) => { if (!card.current?.contains(event.target as Node)) close(); };
    window.addEventListener("keydown", key);
    document.addEventListener("pointerdown", beside, true);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", beside, true);
    };
  }, [close]);

  return (
    <div ref={card} className="ows-stat-card" role="dialog" aria-label={typeof label === "string" ? label : undefined} onClick={close}>
      <StatHead label={label} unit={textUnit ? unit : undefined} info={info} />
      <div className="ows-stat-card-value ows-num">
        {value}
        {unit && !textUnit && unit}
      </div>
      <CloseButton className="ows-stat-card-close" aria-label={tc("close")} />
      <div className="ows-stat-card-body">{props.opens?.()}</div>
    </div>
  );
}

/** Sizes of the values of a band, the type scale from the key figure down to the text (styles.css). */
const FIT = ["20", "17", "14.5"] as const;

/** A value of the band has a word wider than its tile (the words of a value otherwise go on
 * several lines); its characters measured, not the value leaving (ui/Motion.tsx). A value that
 * is not a text (a switch, a run state) keeps its own size. */
function tooWide(band: HTMLElement): boolean {
  for (const value of band.querySelectorAll<HTMLElement>(".ows-stat-value")) {
    const chars = value.querySelector<HTMLElement>(".ows-swap-in");
    if (chars && chars.getBoundingClientRect().width > value.getBoundingClientRect().width + 0.5) return true;
  }
  return false;
}

/** Every value of the band at the largest size where each word fits its tile; a band out of sight
 * (a closed fold) keeps its size until it is seen. Gives the width it was fitted to. */
function fit(band: HTMLElement): number {
  const width = band.clientWidth;
  if (!width) return 0;
  delete band.dataset.fit;
  for (const size of FIT) {
    if (!tooWide(band)) break;
    band.dataset.fit = size;
  }
  return width;
}

/** Figures in one band; `cols` as many on wide screens, or a column count per breakpoint */
export function StatGrid({ children, cols = 4 }: { children: ReactNode; cols?: number | Partial<Record<"base" | "xs" | "sm" | "md" | "lg" | "xl", number>> }) {
  const band = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null);
  const fitted = useRef(0);
  // One tile open at a time: another press waits until it is back
  const [opening, setOpening] = useState<Opening | null>(null);
  const open = useCallback((next: Opening) => setOpening((now) => now ?? next), []);
  const closed = useCallback(() => setOpening(null), []);
  // New values: fitted before they are drawn
  useLayoutEffect(() => {
    const node = band.current;
    if (!node || node.textContent === shown.current) return;
    shown.current = node.textContent;
    fitted.current = fit(node);
  });
  // The band narrowed or widened (window, column, fold) or a font arrived: fitted again after the
  // observer's turn, a value going on more lines changing the band's height
  useEffect(() => {
    const node = band.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    let later = 0;
    const again = () => {
      window.clearTimeout(later);
      later = window.setTimeout(() => { fitted.current = fit(node); });
    };
    const sizes = new ResizeObserver(([entry]) => { if (Math.abs(entry.contentRect.width - fitted.current) >= 1) again(); });
    sizes.observe(node);
    document.fonts.addEventListener("loadingdone", again);
    return () => { sizes.disconnect(); window.clearTimeout(later); document.fonts.removeEventListener("loadingdone", again); };
  }, []);
  return (
    <Opener.Provider value={open}>
      <SimpleGrid ref={band} cols={typeof cols === "number" ? { base: 1, xs: 2, md: cols } : cols} spacing={0} className="ows-stat-grid">
        {children}
        {opening && <StatCard opening={opening} onClosed={closed} />}
      </SimpleGrid>
    </Opener.Provider>
  );
}

/** The state of a run as a word after a dot (green, beating while it runs; red when it failed). */
export function StateLine({ state, size = "sm" }: { state: RunState; size?: "xs" | "sm" | "md" }) {
  const t = useT(common);
  return (
    <span className="ows-state-line" data-size={size} data-state={state}>
      <span className="ows-state-dot" data-state={state} aria-hidden="true" />
      {t(`state.${state}`)}
    </span>
  );
}
