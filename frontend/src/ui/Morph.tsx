/**
 * A dialog that grows out of its button and shrinks back into it; the usual short entrance when the
 * button is out of sight, none with reduced motion. The dialog takes input at once.
 *
 *   const morph = useMorphingDialog();
 *   <Button ref={morph.trigger} onClick={morph.open}>…</Button>
 *   <Modal {...morph.modalProps} title="…">…</Modal>
 *
 * Opened by the page's own state: `const morph = useMorph(opened)`, then `{...morph.dialog}`.
 * The same movements serve what grows out of a tile (ui/Stat.tsx) and a mark that flies from a line
 * to its place on a map (flyMark).
 */
import type { MantineTransition } from "@mantine/core";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { DURATION, EASE_GROW, EASE_OUT, holdScenes, prefersReducedMotion } from "../motion";

export const GROW = 340;
const SHRINK = DURATION.state;
const LEAVE = "cubic-bezier(0.45, 0, 0.9, 0.55)";
/** Room left around the dialog, at the end of the growth, for its shadow */
const ROOM = 64;
// Mantine keeps the dialog hidden until the movement starts, then shown: the movement is played here
const HELD: MantineTransition = { in: { opacity: 1 }, out: { opacity: 0 }, transitionProperty: "none" };

export type Box = { left: number; top: number; width: number; height: number; radius: number };

const radiusOf = (node: HTMLElement) => parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0;

/** The button's box, if it can be seen (not in a closed menu) */
export function boxOf(node: HTMLElement | null): Box | null {
  if (!node?.isConnected || getComputedStyle(node).visibility === "hidden") return null;
  const r = node.getBoundingClientRect();
  if (
    r.width < 1 ||
    r.height < 1 ||
    r.bottom < 0 ||
    r.right < 0 ||
    r.top > window.innerHeight ||
    r.left > window.innerWidth
  )
    return null;
  return { left: r.left, top: r.top, width: r.width, height: r.height, radius: radiusOf(node) };
}

/** The part of the dialog shown over the button: its corner, the button's size, moved onto it */
export function overButton(end: DOMRect, button: Box) {
  const width = Math.min(button.width, end.width);
  const height = Math.min(button.height, end.height);
  return {
    clipPath: `inset(0px ${end.width - width}px ${end.height - height}px 0px round ${button.radius}px)`,
    transform: `translate(${button.left - end.left}px, ${button.top - end.top}px)`,
  };
}

const surfaceOf = (root: HTMLElement | null) => root?.querySelector<HTMLElement>(".mantine-Modal-content") ?? null;
const layersOf = (root: HTMLElement | null) =>
  Array.from(root?.querySelectorAll<HTMLElement>(".mantine-Modal-content, .mantine-Modal-overlay") ?? []);

const whole = (surface: HTMLElement) => `inset(${-ROOM}px round ${radiusOf(surface) + ROOM}px)`;

export function growWindow(surface: HTMLElement, button: Box | null): Animation[] {
  if (!button) {
    return [
      surface.animate(
        [
          { opacity: 0, transform: "translateY(8px) scale(0.98)", filter: "blur(6px)" },
          { opacity: 1, transform: "none", filter: "none" },
        ],
        { duration: DURATION.dialog, easing: EASE_OUT },
      ),
    ];
  }
  const start = overButton(surface.getBoundingClientRect(), button);
  return [
    surface.animate(
      [
        { opacity: 0, ...start },
        { opacity: 1, offset: 0.25 },
        { opacity: 1, clipPath: whole(surface), transform: "none" },
      ],
      { duration: GROW, easing: EASE_GROW },
    ),
    ...Array.from(surface.children, (node) =>
      node.animate([{ opacity: 0 }, { opacity: 0, offset: 0.15 }, { opacity: 1, offset: 0.7 }, { opacity: 1 }], {
        duration: GROW,
        easing: "linear",
      }),
    ),
  ];
}

function shrink(surface: HTMLElement, button: Box | null, playing: Animation[]): Animation[] {
  // From where the dialog stands, even halfway through its growth
  const now = getComputedStyle(surface);
  const from = {
    opacity: now.opacity,
    transform: now.transform,
    clipPath: now.clipPath === "none" ? whole(surface) : now.clipPath,
  };
  const inside = Array.from(surface.children, (node) => ({ node, opacity: getComputedStyle(node).opacity }));
  for (const animation of playing) animation.cancel();
  if (!button) {
    return [
      surface.animate(
        [
          { opacity: from.opacity, transform: from.transform, filter: "none" },
          { opacity: 0, transform: "translateY(8px) scale(0.98)", filter: "blur(6px)" },
        ],
        { duration: SHRINK, easing: "ease-in", fill: "forwards" },
      ),
    ];
  }
  return [
    surface.animate(
      [
        from,
        { opacity: from.opacity, offset: 0.55 },
        { opacity: 0, ...overButton(surface.getBoundingClientRect(), button) },
      ],
      { duration: SHRINK, easing: LEAVE, fill: "forwards" },
    ),
    ...inside.map(({ node, opacity }) =>
      node.animate([{ opacity }, { opacity: 0, offset: 0.45 }, { opacity: 0 }], {
        duration: SHRINK,
        easing: "linear",
        fill: "forwards",
      }),
    ),
  ];
}

/** The movement alone, for a dialog whose `opened` is decided elsewhere */
export function useMorph(opened: boolean) {
  const button = useRef<HTMLElement | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  const playing = useRef<Animation[]>([]);
  // Opened and not grown yet; closed at once (nothing to play)
  const waiting = useRef(false);
  const gone = useRef(false);
  const was = useRef(opened);

  const trigger = useCallback((node: HTMLElement | null) => {
    button.current = node;
  }, []);
  const ref = useCallback((node: HTMLDivElement | null) => {
    root.current = node;
    node?.setAttribute("data-morph", "");
  }, []);

  // Called by the overlay and by the dialog as they come in: played once
  const onEnter = useCallback(() => {
    const node = waiting.current ? surfaceOf(root.current) : null;
    if (!node) return;
    waiting.current = false;
    for (const animation of playing.current) animation.cancel();
    playing.current = prefersReducedMotion() ? [] : growWindow(node, boxOf(button.current));
  }, []);

  useLayoutEffect(() => {
    if (opened === was.current) return;
    was.current = opened;
    if (opened) {
      waiting.current = true;
      gone.current = false;
      for (const node of layersOf(root.current)) node.style.visibility = "";
      return;
    }
    waiting.current = false;
    const node = surfaceOf(root.current);
    if (node && !gone.current && !prefersReducedMotion())
      playing.current = shrink(node, boxOf(button.current), playing.current);
  }, [opened]);

  // What moves in the page waits under it
  useEffect(() => (opened ? holdScenes() : undefined), [opened]);

  /** Hides the dialog at once, before it closes (the page changes right after) */
  const hide = useCallback(() => {
    gone.current = true;
    for (const animation of playing.current) animation.cancel();
    playing.current = [];
    for (const node of layersOf(root.current)) node.style.visibility = "hidden";
  }, []);

  const dialog = useMemo(
    () => ({
      ref,
      transitionProps: {
        transition: HELD,
        duration: DURATION.dialog,
        exitDuration: SHRINK,
        timingFunction: EASE_OUT,
        onEnter,
      },
    }),
    [ref, onEnter],
  );
  return { trigger, hide, dialog };
}

export function useMorphingDialog() {
  const [opened, setOpened] = useState(false);
  const [instant, setInstant] = useState(false);
  const morph = useMorph(opened);
  const { hide } = morph;

  const open = useCallback(() => {
    setInstant(false);
    setOpened(true);
  }, []);

  const close = useCallback(() => setOpened(false), []);

  /** Closes at once, without any animation (before going to another page). */
  const dismiss = useCallback(() => {
    hide();
    setInstant(true);
    setOpened(false);
  }, [hide]);

  // At once: the page scrolls again right away (no zero exit, so the next opening still grows)
  const transitionProps = instant
    ? { ...morph.dialog.transitionProps, duration: 0, exitDuration: 1 }
    : morph.dialog.transitionProps;
  const modalProps = { opened, onClose: close, ref: morph.dialog.ref, transitionProps };
  return { opened, open, close, dismiss, trigger: morph.trigger, modalProps };
}

/** A box on the screen */
export type Place = { left: number; top: number; width: number; height: number };
/** Time of the flight of a mark, and of its way back */
const FLIGHT = 440;
const HOME = 300;

/**
 * The drawing of `mark` (its dots and squares) leaves it and settles on `places` (boxes on the
 * screen as it leaves), one place per piece in order, rising a little halfway; then it fades as what
 * it stands for lights up (`landed`). It is laid in the page, so that it lands in its place even if
 * the page scrolls meanwhile. `back()` brings it home from where it stands; `drop()` takes it away
 * at once (its line is gone).
 */
export function flyMark(mark: Element, places: Place[], landed: () => void) {
  const ms = (duration: number) => (prefersReducedMotion() ? 1 : duration);
  const x = window.scrollX,
    y = window.scrollY;
  const inPage = (r: Place) => ({
    left: `${r.left + x}px`,
    top: `${r.top + y}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
  });
  const layer = document.createElement("div");
  layer.className = "ows-flight";
  layer.setAttribute("aria-hidden", "true");
  const pieces = [...mark.querySelectorAll("circle, rect")].map((part, k) => {
    const from = part.getBoundingClientRect();
    const to = places[Math.min(k, places.length - 1)];
    const piece = document.createElement("span");
    piece.className = part.tagName === "rect" ? "ows-flight-box" : "ows-flight-dot";
    Object.assign(piece.style, inPage(from));
    layer.append(piece);
    const half = (a: number, b: number) => (a + b) / 2;
    const mid = {
      left: half(from.left, to.left),
      top: half(from.top, to.top) - 28,
      width: half(from.width, to.width),
      height: half(from.height, to.height),
    };
    return { piece, from, keys: [inPage(from), { ...inPage(mid), offset: 0.5 }, inPage(to)] };
  });
  document.body.append(layer);
  (mark as HTMLElement).style.opacity = "0.25";
  let gone = false;
  const flights = pieces.map(({ piece, keys }) =>
    piece.animate(keys, { duration: ms(FLIGHT), easing: EASE_GROW, fill: "forwards" }),
  );
  if (flights[0])
    flights[0].onfinish = () => {
      if (gone) return;
      layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms(160), fill: "forwards" });
      landed();
    };
  const drop = () => {
    gone = true;
    layer.remove();
    (mark as HTMLElement).style.opacity = "";
  };
  const back = () => {
    if (gone) return;
    gone = true;
    const opacity = getComputedStyle(layer).opacity;
    layer.getAnimations().forEach((animation) => animation.cancel());
    layer.animate([{ opacity }, { opacity: 1 }], { duration: ms(120), fill: "forwards" });
    const home = pieces.map(({ piece, from }) => {
      const now = getComputedStyle(piece);
      const at = { left: now.left, top: now.top, width: now.width, height: now.height };
      piece.getAnimations().forEach((animation) => animation.cancel());
      return piece.animate([at, inPage(from)], { duration: ms(HOME), easing: EASE_GROW, fill: "forwards" });
    });
    if (home[0]) home[0].onfinish = drop;
    else drop();
  };
  return { mark, back, drop };
}
