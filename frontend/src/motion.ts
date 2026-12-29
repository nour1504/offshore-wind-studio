/**
 * Shared durations and curves, and the transitions of floating layers (menus, lists, tooltips,
 * dialogs), pages and theme: short, never delaying a result, transform and opacity where possible,
 * nothing with prefers-reduced-motion. Same values in styles.css (--ows-ease-*, --ows-dur-*).
 */
import type { MantineTransition } from "@mantine/core";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

/** Durations in ms: micro-interactions, state changes, menus, dialogs and panels, larger moves. */
export const DURATION = { micro: 120, state: 160, menu: 190, dialog: 240, large: 320 } as const;

/** Fast start, long soft landing: objects arriving (the curve's points, for motion/react, then as CSS). */
export const EASE_OUT_POINTS = [0.16, 1, 0.3, 1] as const;
export const EASE_OUT = `cubic-bezier(${EASE_OUT_POINTS.join(", ")})`;

/** A surface growing out of what opened it (a window from its button, a value from its summary). */
export const EASE_GROW = "cubic-bezier(0.2, 0.9, 0.25, 1)";

/** The pill of tabs and selectors: the edge on the side of the move leaves first and overshoots a
    little, the other one follows late. */
export const PILL = {
  slow: "460ms cubic-bezier(0.3, 1.25, 0.4, 1)",
  fast: "260ms cubic-bezier(0.3, 1.3, 0.5, 1)",
} as const;

/** Transition of a pill whose edges `start` and `end` move `forward` (> 0: right or down). */
export const pillTransition = (forward: number, start = "left", end = "right") =>
  forward > 0 ? `${start} ${PILL.slow}, ${end} ${PILL.fast}` : `${start} ${PILL.fast}, ${end} ${PILL.slow}`;

/** The same curve for MapLibre camera moves (fitBounds, flyTo): t in [0, 1]. */
export const easeOutMap = (t: number) => 1 - Math.pow(1 - t, 4);

/** A value kept between two bounds. */
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** From a to b, at the part k of the way. */
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** 0 before a, 1 after b, a smooth S between them. */
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Springs of the `motion` library: soft for large objects (cards, panels), snappy for small
    ones (indicators, pills), bouncy for what arrives and settles (the card in the centre). */
export const SPRING = {
  soft: { type: "spring", stiffness: 170, damping: 26, mass: 1 },
  snappy: { type: "spring", stiffness: 420, damping: 34, mass: 0.7 },
  bouncy: { type: "spring", stiffness: 260, damping: 17, mass: 0.9 },
} as const;

/** True while the menu is open: it covers the page with a blurred veil, which the browser would
    blur again at every image of a scene drawing under it (the menu then stuttered or froze). */
export const menuOpen = () => document.documentElement.hasAttribute("data-ows-menu");

/** The same for the windows, whose veil is blurred too: held while one is open (ui/Morph.tsx). */
let windows = 0;
export function holdScenes(): () => void {
  document.documentElement.toggleAttribute("data-ows-window", ++windows > 0);
  return () => void document.documentElement.toggleAttribute("data-ows-window", --windows > 0);
}

/** True while the menu, a window or the opening at launch (app/opening.ts) covers the page;
    `COVERS` are the attributes that say so. */
export const COVERS = ["data-ows-menu", "data-ows-window", "data-ows-opening"];
export const covered = () => COVERS.some((name) => document.documentElement.hasAttribute(name));

/** True while the page is shown, the element on screen (less `margin`) and nothing open over it:
    backgrounds pause otherwise. */
export function watchVisible(element: Element, change: (visible: boolean) => void, margin = "0px"): () => void {
  let onScreen = true;
  const update = () => change(onScreen && document.visibilityState === "visible" && !covered());
  const observer = new IntersectionObserver(
    (entries) => {
      onScreen = entries.some((entry) => entry.isIntersecting);
      update();
    },
    { rootMargin: margin },
  );
  observer.observe(element);
  const covers = new MutationObserver(update);
  covers.observe(document.documentElement, { attributes: true, attributeFilter: COVERS });
  document.addEventListener("visibilitychange", update);
  return () => {
    observer.disconnect();
    covers.disconnect();
    document.removeEventListener("visibilitychange", update);
  };
}

/** What moves has the window to itself: the glass behind the pages (pages/home/scene.ts) and the maps
    (ui/map/stage.ts) hold still for this long, in ms, then go on where they were. */
let still = 0;
export const holdStill = (ms: number) => {
  still = Math.max(still, performance.now() + ms);
};
export const stillFor = () => Math.max(0, still - performance.now());
export const isStill = () => stillFor() > 0;

/** Calls `draw` at the first image of the screen from `due` on (performance.now()), at the next one without it: the
    browser is left alone until then. The undo drops it. */
export function atImage(draw: FrameRequestCallback, due = 0): () => void {
  let timer = 0,
    raf = 0;
  const ask = () => {
    // Woken a little before the time, the image comes with the screen's next refresh
    const wait = due - performance.now() - 2;
    if (wait > 4) timer = window.setTimeout(ask, wait);
    else raf = requestAnimationFrame((now) => (now < due - 3 ? ask() : draw(now)));
  };
  ask();
  return () => {
    window.clearTimeout(timer);
    cancelAnimationFrame(raf);
  };
}

/** What moves slowly by itself (the glass behind the pages, the emblem of a title) is drawn 30 times a second, all of
    it in the same images: the browser puts the page together once for all. */
const slow = new Set<FrameRequestCallback>();
let turn: (() => void) | null = null;
let turned = 0;
export function atSlowImage(draw: FrameRequestCallback): () => void {
  slow.add(draw);
  turn ??= atImage(
    (now) => {
      turn = null;
      turned = now;
      const all = [...slow];
      slow.clear();
      for (const each of all) each(now);
    },
    turned + 1000 / 30,
  );
  return () => void slow.delete(draw);
}

/** Menus and lists: a short drop from their trigger, slightly scaled. */
export const dropIn: MantineTransition = {
  in: { opacity: 1, transform: "translateY(0) scale(1)" },
  out: { opacity: 0, transform: "translateY(-4px) scale(0.97)" },
  common: { transformOrigin: "top" },
  transitionProperty: "transform, opacity",
};

/** Menus open as a circle spreading from their top edge, under the button that opened them. */
export const radialIn: MantineTransition = {
  in: { opacity: 1, clipPath: "circle(150% at 50% 0)" },
  out: { opacity: 0, clipPath: "circle(0% at 50% 0)" },
  transitionProperty: "clip-path, opacity",
};

/** Dialogs: they rise out of a blur to the middle of the screen and close into it (opened from a button, they grow
    out of it: ui/surfaces.ts). */
export const dialogIn: MantineTransition = {
  in: { opacity: 1, transform: "translateY(0) scale(1)", filter: "blur(0px)" },
  out: { opacity: 0, transform: "translateY(8px) scale(0.98)", filter: "blur(6px)" },
  transitionProperty: "transform, opacity, filter",
};

/** The setting, asked once (its answer follows it when it changes): the animations read it at
    every image, without a new query each time. */
const reducedMotion =
  typeof window !== "undefined" ? window.matchMedia?.("(prefers-reduced-motion: reduce)") : undefined;

export function prefersReducedMotion(): boolean {
  return reducedMotion?.matches === true;
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => {
    finished: Promise<void>;
    ready: Promise<void>;
    skipTransition?: () => void;
  };
};

/** The transition that plays now: a later one takes its place. */
let playing = 0;

/**
 * Runs a DOM change as a view transition when the browser can (WebView2 and Edge can), with a
 * class on <html> naming its kind so that styles.css animates it; otherwise applies it at once.
 * The browser captures the old picture, applies the change immediately, then animates between the
 * two. `changed` runs on the new page, before it is first drawn; `ready` once the pictures of the old
 * one are over it; `after` once all is over. An `update` that changes nothing in the end returns
 * false: nothing is animated.
 */
export function withViewTransition(
  kind: "page" | "theme" | "words" | "part",
  update: () => void | false,
  { changed, ready, after }: { changed?: () => void; ready?: () => void; after?: () => void } = {},
): void {
  const doc = document as ViewTransitionDocument;
  if (!canViewTransition()) {
    if (changed) flushSync(update);
    else update();
    changed?.();
    after?.();
    return;
  }
  const root = document.documentElement;
  const mine = ++playing;
  root.classList.remove("ows-vt-page", "ows-vt-theme", "ows-vt-words", "ows-vt-part");
  root.classList.add(`ows-vt-${kind}`);
  // The browser applies the change only once it has drawn the old picture. A window that draws
  // nothing (hidden behind another one, being restored...) would leave the change pending: after
  // a short wait it is applied without animation. A slow computer that still draws has longer.
  let applied = false;
  let skip = () => {};
  const apply = () => {
    if (applied) return;
    applied = true;
    if (flushSync(update) === false) skip();
    changed?.();
  };
  let guard = 0;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    window.clearTimeout(guard);
    if (mine === playing) root.classList.remove(`ows-vt-${kind}`);
    after?.();
  };
  let draws = false;
  const frame = requestAnimationFrame(() => {
    draws = true;
  });
  try {
    const transition = doc.startViewTransition(apply);
    skip = () => transition.skipTransition?.();
    const late = (patient: boolean) => {
      if (applied) return;
      if (patient && draws) {
        guard = window.setTimeout(() => late(false), 1000);
        return;
      }
      cancelAnimationFrame(frame);
      skip();
      apply();
      finish();
    };
    guard = window.setTimeout(() => late(true), 200);
    // A skipped transition rejects ready: nothing to do, the change is applied anyway
    transition.ready.then(ready, () => undefined);
    void transition.finished.then(finish, finish);
  } catch {
    apply();
    finish();
  }
}

/**
 * Runs heavy work (a map being made) once the page has arrived: after the page's view transition,
 * and not before `from` + `settle` ms (the blocks of the page coming in), on the next frame. So the
 * arrival never stutters. Gives a function that cancels it.
 */
export function afterArrival(from: number, run: () => void, settle = 900): () => void {
  const root = document.documentElement;
  let timer = 0,
    frame = 0,
    over = false;
  const watch = new MutationObserver(() => wait());
  const wait = () => {
    if (over || root.classList.contains("ows-vt-page")) return;
    watch.disconnect();
    window.clearTimeout(timer);
    timer = window.setTimeout(
      () => {
        frame = requestAnimationFrame(() => {
          over = true;
          run();
        });
      },
      Math.max(0, from + settle - performance.now()),
    );
  };
  watch.observe(root, { attributes: true, attributeFilter: ["class"] });
  wait();
  return () => {
    over = true;
    watch.disconnect();
    window.clearTimeout(timer);
    cancelAnimationFrame(frame);
  };
}

/** Runs when the window has nothing else to do (WebKitGTK, on Linux, has no requestIdleCallback) */
export function whenIdle(run: () => void, timeout = 4000): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const call = window.requestIdleCallback(run, { timeout });
    return () => window.cancelIdleCallback(call);
  }
  const timer = window.setTimeout(run, 300);
  return () => window.clearTimeout(timer);
}

const GESTURES = ["pointerdown", "wheel", "keydown"] as const;

/**
 * Prepares in advance what will be opened later (a window, a map): once the page has arrived and
 * rests, with no gesture for half a second, so that neither the page nor the opening stutters.
 * Gives a function that cancels it.
 */
export function whenResting(from: number, run: () => void, settle = 900): () => void {
  let last = -Infinity,
    over = false,
    cancel = () => {};
  const gesture = () => {
    last = performance.now();
  };
  const stop = () => {
    over = true;
    cancel();
    GESTURES.forEach((name) => window.removeEventListener(name, gesture, true));
  };
  const attempt = () => {
    if (over) return;
    const left = last + 500 - performance.now();
    if (left > 0) {
      const timer = window.setTimeout(() => {
        cancel = whenIdle(attempt, 1000);
      }, left);
      cancel = () => window.clearTimeout(timer);
      return;
    }
    stop();
    run();
  };
  GESTURES.forEach((name) => window.addEventListener(name, gesture, { capture: true, passive: true }));
  cancel = afterArrival(
    from,
    () => {
      cancel = whenIdle(attempt, 1000);
    },
    settle,
  );
  return stop;
}

/** Once the page rests, or as soon as `now`: what is not seen yet can be asked for. */
export function useRested(now = false): boolean {
  const [rested, setRested] = useState(now);
  if (now && !rested) setRested(true);
  const born = useRef(performance.now());
  useEffect(() => (rested ? undefined : whenResting(born.current, () => setRested(true))), [rested]);
  return rested;
}

/** True when page and theme transitions can play (supported, motion not reduced, page visible). */
function canViewTransition(): boolean {
  const doc = document as ViewTransitionDocument;
  return Boolean(doc.startViewTransition) && !prefersReducedMotion() && document.visibilityState === "visible";
}
