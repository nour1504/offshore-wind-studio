/**
 * The change of page, the same for the whole software: the blocks of the page leave one after the other, the
 * way the menu goes, and those of the next page come in their place, as a wave that goes down the window. A
 * page further in the menu comes from the right, one before it from the left. The old blocks are pictures of
 * the view transition, named just before it; the new ones are the live page. What a page shows under a choice
 * (another run, another tab) changes in the same way, over a shorter distance. The glass behind the pages
 * holds still meanwhile (motion.ts, holdStill).
 * From the projects page into a project and back, the scene opens and closes its pane instead
 * (pages/home/scene.ts), and the name of the project goes from one to the other (nameFlight.ts).
 */
import { useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";

import { GLOBAL_SECTIONS, PROJECT_SECTIONS } from "./app/sections";
import { clamp, EASE_OUT, holdStill, menuOpen, prefersReducedMotion, withViewTransition } from "./motion";
import { lands, leaves, nameLeft } from "./nameFlight";

/** What leaves goes faster and faster; what takes its place starts softly and lands at length. */
const LEAVE = "cubic-bezier(0.55, 0.085, 0.68, 0.53)",
  ARRIVE = "cubic-bezier(0.215, 0.61, 0.355, 1)";
/** How long a block takes to leave, in ms */
const LEAVES = 160;
/** Old blocks moved one by one; what is further down leaves with the page. */
const MOVED = 16;
/** From how far the blocks of a page come, then what a choice changes on it, in pixels; they leave half as far. */
const FAR = 64,
  NEAR = 32;

const pageRoot = () => document.getElementById("ows-page-root");
const found = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
/** What a page is made of: its head and its content; its dashes, held by the window, are on their own */
const PAGE = "#ows-page-root > .ows-page > :not(.ows-dashes), #ows-page-root > :not(.ows-page)",
  DASHES = ".ows-dashes";
/** Around a page of a project: the page before and the page after, and the name of the project */
const LINKS = ".ows-step-links",
  NAME = ".ows-project-name";
/** The glass behind the head of the pages (app/Layout.tsx) */
const GLASS = ".ows-page-scene";
/** What stays as a choice changes what is under it */
const CHOICE = ".ows-page-head, .ows-results-head, .ows-physics-tabs";

/** On screen, with a size of its own */
function seen(element: HTMLElement): boolean {
  const { height, top, bottom } = element.getBoundingClientRect();
  return height >= 1 && bottom >= 0 && top <= window.innerHeight;
}
/** How far down the window an element is, from 0 to 1: when its turn comes */
const turn = (element: HTMLElement) => clamp(element.getBoundingClientRect().top / window.innerHeight, 0, 1);

/** True for a bare frame: nothing drawn of its own, its parts one under the other. */
function bareStack(element: HTMLElement, parts: HTMLElement[]): boolean {
  if (
    element.matches(".ows-section, .ows-stat-grid, .mantine-Accordion-item") ||
    element.offsetHeight < window.innerHeight / 4
  )
    return false;
  const style = getComputedStyle(element);
  if (
    style.borderTopWidth !== "0px" ||
    style.boxShadow !== "none" ||
    style.backgroundImage !== "none" ||
    !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(style.backgroundColor)
  )
    return false;
  return parts.every((part, n) => n === 0 || part.offsetTop >= parts[n - 1].offsetTop + parts[n - 1].offsetHeight - 1);
}

/** The blocks of a page (or of a panel) that are on screen, from top to bottom: its head, its sections, and each
    fold of a column. A view drawn over the whole window (the projects) is not cut up. */
export function blocks(root: HTMLElement): HTMLElement[] {
  const page = root.querySelector<HTMLElement>(":scope > .ows-page");
  const content = page?.querySelector<HTMLElement>(":scope > .ows-page-content");
  if (page?.classList.contains("ows-home-page")) return [];
  const list: HTMLElement[] = [];
  const add = (element: Element | null, depth: number) => {
    if (!(element instanceof HTMLElement) || !seen(element)) return;
    const parts = [...element.children].filter(
      (child): child is HTMLElement => child instanceof HTMLElement && child.offsetHeight > 0,
    );
    if (depth < 5 && parts.length > 0 && bareStack(element, parts)) parts.forEach((part) => add(part, depth + 1));
    else list.push(element);
  };
  (content ? [page!.querySelector(":scope > .ows-page-head"), ...content.children] : [...root.children]).forEach(
    (element) => add(element, 0),
  );
  return list;
}

/** Brings blocks to their place from `x`, `y` pixels away, out of a blur: each in its turn, the lowest one `late` ms
    after the first. The head of a page has its own way in (its title letter by letter, its actions, its emblem);
    key figures come one by one. */
export function arrive(
  list: HTMLElement[],
  x: number,
  y: number,
  { start = 50, late = 300, duration = 560 } = {},
): void {
  if (prefersReducedMotion() || !list.length) return;
  holdStill(start + late + duration + 80);
  const turns = list.map(turn);
  list.forEach((element, n) => {
    const delay = start + late * turns[n];
    element.animate(
      { translate: [`${x}px ${y}px`, "0px 0px"] },
      { duration, delay, easing: ARRIVE, fill: "backwards" },
    );
    if (element.matches(".ows-page-head")) return;
    const parts = element.matches(".ows-stat-grid") ? [...element.children] : [element];
    // As high as half of the window (a map, a chart), a blur is only a cost
    const soft = element.offsetHeight < window.innerHeight / 2;
    parts.forEach((part, k) =>
      part.animate(
        { opacity: [0, 1], ...(soft && { filter: ["blur(6px)", "blur(0px)"] }) },
        { duration: 460, delay: delay + 40 + 35 * k, easing: EASE_OUT, fill: "backwards" },
      ),
    );
  });
}

/** What a block shows for a choice (a type of turbine, a farm) comes out of a blur when another one is made. */
export function useComes<T extends HTMLElement>(choice: unknown) {
  const block = useRef<T>(null),
    shown = useRef(choice);
  useLayoutEffect(() => {
    if (shown.current === choice) return;
    shown.current = choice;
    if (block.current) arrive([block.current], 0, 8, { start: 0, late: 0, duration: 460 });
  }, [choice]);
  return block;
}

/** What a page shows a little later (read from the server) takes its place in the same way. */
let unfollow = () => {};
function follow(root: HTMLElement, first: HTMLElement[], x: number, y: number): void {
  unfollow();
  const waits = () => root.querySelector(".mantine-Skeleton-root") !== null;
  if (!waits()) return;
  const known = new Set(first);
  const changes = new MutationObserver(() => {
    if (waits()) return;
    unfollow();
    arrive(
      blocks(root).filter((block) => !known.has(block)),
      x,
      y,
      { start: 0 },
    );
  });
  changes.observe(root, { childList: true, subtree: true });
  const timer = window.setTimeout(() => unfollow(), 6000);
  unfollow = () => {
    changes.disconnect();
    window.clearTimeout(timer);
    unfollow = () => {};
  };
}

/** Pictures of what is there, for the browser to take before the change: `each` one leaves in its turn, and the others
    as they say. Their names are taken back once the pictures are made (`bare`); those of a change still starting are
    taken back first. Gives what moves the pictures, towards `x`, once they are over the page: the lowest one goes
    `late` ms after the first. */
let bare = () => {};
function pictures(
  each: HTMLElement[],
  x: number,
  late: number,
  others: [HTMLElement | null, name: string, to: PropertyIndexedKeyframes, ms: number][] = [],
): () => void {
  bare();
  const moves = each.slice(0, MOVED).map((element, n) => {
    // The title goes at once: the letters of the next one come in its place
    const title = element.matches(`.ows-page-head, ${NAME}`);
    return {
      element,
      name: `ows-leave-${n}`,
      to: { opacity: 0, translate: `${x}px 0px` } as PropertyIndexedKeyframes,
      duration: title ? 130 : LEAVES,
      delay: title ? 0 : late * turn(element),
    };
  });
  for (const [element, name, to, duration] of others)
    if (element) moves.push({ element, name, to, duration, delay: 0 });
  for (const { element, name } of moves) element.style.setProperty("view-transition-name", name);
  bare = () => {
    bare = () => {};
    for (const { element } of moves) element.style.removeProperty("view-transition-name");
  };
  return () =>
    moves.forEach(({ name, to, duration, delay }) =>
      document.documentElement.animate(to, {
        duration,
        delay,
        easing: LEAVE,
        fill: "both",
        pseudoElement: `::view-transition-old(${name})`,
      }),
    );
}

/** The title of a page, letter by letter */
const titleOf = (root: HTMLElement | null) =>
  root?.querySelector<HTMLElement>(".ows-page-head h1 .ows-letters") ?? null;
const parts = (route: string) => route.split("?")[0].split("/").filter(Boolean);
const isOverview = (route: string) => (parts(route)[2] ?? "overview") === "overview";
/** The project of a route, "" for the other pages; and the page of the projects itself */
const projectOf = (route: string) => (parts(route)[0] === "projects" ? (parts(route)[1] ?? "") : "");
const isProjects = (route: string) => (parts(route)[0] ?? "projects") === "projects" && !projectOf(route);

/** Where a page is in the menu, from top to bottom: the projects and what is beside them, the pages of the
    project, then the help and the settings; a page of the help is under the help. */
function place(route: string): number {
  const [section = "projects", , page = "overview"] = parts(route);
  if (projectOf(route)) return 10 + PROJECT_SECTIONS.findIndex(({ key }) => key === page);
  return (
    GLOBAL_SECTIONS.findIndex(({ key }) => key === section) +
    (section === "help" || section === "settings" ? 30 : 0) +
    parts(route).length / 10
  );
}

/** Into a project from its pane, which has cleared the whole page: the name left there goes to the title of
    the page that comes, and the rest of it under it. */
function openPane(update: () => void | false): void {
  if (flushSync(update) === false) return lands(null);
  const root = pageRoot();
  lands(titleOf(root));
  if (!root) return;
  // The block and the name are on their way there: the figures come under them as they land
  const first = [...blocks(root).filter((block) => !block.matches(".ows-page-head")), ...found(LINKS).filter(seen)];
  arrive(first, 0, 28, { start: 180, late: 200 });
  follow(root, first, 0, 28);
}

/** Out of a project to the projects: its page leaves first, in one piece, and the scene closes its pane. The
    name of the project (`title`) stays in sight, and goes back to its pane. */
function closePane(title: HTMLElement | null, update: () => void | false): void {
  leaves(title);
  const going = found(`${PAGE}, ${DASHES}, ${LINKS}`).map((part) =>
    part.animate({ opacity: 0, translate: "0 10px" }, { duration: LEAVES, easing: "ease-in", fill: "forwards" }),
  );
  window.setTimeout(() => {
    // another page was asked for meanwhile: this one is there still
    if (flushSync(update) === false) going.forEach((part) => part.cancel());
    if (nameLeft()) lands(null);
  }, LEAVES);
}

/** Under the menu or the search window, opened while the page got ready: it changes at once. */
function underCover(): boolean {
  const palette = document.querySelector(".ows-palette .mantine-Modal-content");
  return menuOpen() || (palette !== null && getComputedStyle(palette).visibility !== "hidden");
}

/** Changes what a page shows under its choice (another run, another file): the same movement, smaller, from the side
    of what is chosen (`way`). `wanted` tells if it is still asked for when the browser applies it. */
export function changePart(render: () => void, way: 1 | -1 = 1, wanted = () => true): void {
  const root = pageRoot();
  const update = () => {
    if (!wanted()) return false;
    render();
  };
  if (!root || prefersReducedMotion() || underCover()) return void update();
  const under = () => blocks(root).filter((block) => !block.matches(CHOICE));
  const leave = pictures(under(), (-NEAR / 2) * way, 150);
  holdStill(600);
  withViewTransition("part", update, {
    ready: leave,
    changed: () => {
      bare();
      if (!wanted()) return;
      const first = under();
      arrive(first, NEAR * way, 0, { late: 210, duration: 460 });
      follow(root, first, (NEAR / 2) * way, 0);
    },
    after: () => bare(),
  });
}

/** Changes the page (`render` draws the next one). `wanted` tells if it is still asked for when the browser applies
    the change. */
export function changePage(before: string, after: string, render: () => void, wanted: () => boolean): void {
  // A page starts at its top
  const update = () => {
    if (!wanted()) return false;
    window.scrollTo({ top: 0, behavior: "instant" });
    render();
  };
  const root = pageRoot(),
    project = projectOf(after);
  if (!root || prefersReducedMotion() || underCover()) {
    lands(null);
    return void update();
  }
  if (project && nameLeft()) return openPane(update);
  lands(null);
  if (projectOf(before) && isProjects(after))
    return closePane(isOverview(before) ? titleOf(root) : document.querySelector(`${NAME} .ows-letters`), update);
  // Another project is further, as in the list it was chosen from
  const way = projectOf(before) && project && project !== projectOf(before) ? 1 : place(after) < place(before) ? -1 : 1;
  // The name at the top stays from a page of the project to another, where both have it in sight
  const stays =
    project !== "" &&
    project === projectOf(before) &&
    !isOverview(before) &&
    !isOverview(after) &&
    found(NAME).some(seen);
  const all = (page: HTMLElement) => [
    ...(stays ? [] : found(NAME).filter(seen)),
    ...blocks(page),
    ...found(LINKS).filter(seen),
  ];
  const low = Math.min(window.scrollY, window.innerHeight);
  // The projects page has the whole window: the round button of the menu is kept over its picture (styles.css)
  document.documentElement.toggleAttribute("data-page-whole", isProjects(before));
  // What is not one of the blocks fades with the page; the emblem leaves where it is (one that its page draws goes with it)
  const leave = pictures(all(root), (-FAR / 2) * way, 230, [
    [root, "ows-page-old", { opacity: 0 }, LEAVES],
    [
      root.querySelector<HTMLElement>(".ows-emblem:not([data-own])"),
      "ows-emblem",
      { opacity: 0, filter: "blur(6px)" },
      140,
    ],
  ]);
  holdStill(600);
  withViewTransition("page", update, {
    ready: leave,
    changed: () => {
      bare();
      const next = pageRoot();
      if (!wanted() || !next) return;
      const first = all(next);
      arrive(first, FAR * way, 0);
      // From further down, what is at the top of the pages comes back there
      if (low)
        found(stays ? `${GLASS}, ${NAME}` : GLASS).forEach((part) =>
          part.animate({ translate: [`0px ${-low}px`, "0px 0px"] }, { duration: 560, easing: ARRIVE }),
        );
      follow(next, first, (FAR / 2) * way, 0);
    },
    after: () => bare(),
  });
}
