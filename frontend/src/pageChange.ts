/**
 * The change of page: each block of the page leaves the way the menu goes and the next page's comes
 * in its place, one after the other. The old blocks are pictures of the view transition, named just
 * before it and moved by styles.css ("view transitions"); the new ones are the live page, moved here
 * on their own property (`translate`), so that what a page already plays as it arrives stays as it is.
 */
import { GLOBAL_SECTIONS, PROJECT_SECTIONS } from "./app/sections";
import { EASE_OUT, menuOpen, prefersReducedMotion, withViewTransition } from "./motion";

type Kind = "side" | "up" | "open" | "close";

/** A start that eases in slightly and a long landing, for what takes the place of something else. */
const ARRIVE = "cubic-bezier(0.215, 0.61, 0.355, 1)";
/** Old blocks moved one by one; what is further down leaves with the page. */
const MOVED = 7;

/** How two routes lie to each other: along the pages of a project (left or right), along the menu
    (up or down), into a project or out of it. */
export function relation(before: string, after: string): { kind: Kind; way: 1 | -1 } {
  const [a, b] = [before, after].map((route) => route.split("?")[0].split("/").filter(Boolean));
  const inside = [a, b].map((route) => (route[0] ?? "projects") === "projects" && Boolean(route[1]));
  if (inside[0] !== inside[1]) return inside[1] ? { kind: "open", way: 1 } : { kind: "close", way: -1 };
  const place = (route: string[]) => inside[0]
    ? PROJECT_SECTIONS.findIndex((s) => s.key === (route[2] ?? "overview"))
    : GLOBAL_SECTIONS.findIndex((s) => s.key === (route[0] ?? "projects")) + route.length / 10;
  // Another project: down, as in the list it was chosen from
  if (inside[0] && a[1] !== b[1]) return { kind: "up", way: 1 };
  return { kind: inside[0] ? "side" : "up", way: place(b) < place(a) ? -1 : 1 };
}

/** True for a bare frame: nothing drawn of its own, its parts one under the other. */
function bareStack(element: HTMLElement, parts: HTMLElement[]): boolean {
  if (element.matches(".ows-section, .ows-stat, .ows-disclosure, .mantine-Accordion-item") || element.offsetHeight < window.innerHeight / 4) return false;
  const style = getComputedStyle(element);
  if (style.borderTopWidth !== "0px" || style.boxShadow !== "none" || style.backgroundImage !== "none" || !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(style.backgroundColor)) return false;
  return parts.every((part, n) => n === 0 || part.offsetTop >= parts[n - 1].offsetTop + parts[n - 1].offsetHeight - 1);
}

/** The blocks of a page that are on screen, from top to bottom: its head, its sections, and each
    item of a group of folds. A view drawn over the whole screen (the projects) is not cut up. */
export function blocks(root: HTMLElement): HTMLElement[] {
  const page = root.querySelector<HTMLElement>(":scope > .ows-page");
  const content = page?.querySelector<HTMLElement>(":scope > .ows-page-content");
  if (page?.classList.contains("ows-home-page")) return [];
  const whole = content ? [page!.querySelector<HTMLElement>(":scope > .ows-page-head"), ...content.children] : [...root.children];
  const found: HTMLElement[] = [];
  const add = (element: Element | null, depth: number) => {
    if (!(element instanceof HTMLElement)) return;
    const box = element.getBoundingClientRect();
    if (box.height < 1 || box.bottom < 0 || box.top > window.innerHeight) return;
    const parts = [...element.children].filter((child): child is HTMLElement => child instanceof HTMLElement && child.offsetHeight > 0);
    if (depth < 5 && parts.length > 0 && bareStack(element, parts)) parts.forEach((part) => add(part, depth + 1));
    else found.push(element);
  };
  whole.forEach((element) => add(element, 0));
  return found;
}

/** Moves blocks to their place one after the other from `x`, `y` px away; those that nothing else
    brings in also fade, or come out of a blur. */
export function arrive(found: HTMLElement[], x: number, y: number, { start = 50, step = 45, duration = 560, blur = false } = {}): void {
  found.forEach((element, n) => {
    const delay = start + step * Math.min(n, 6);
    element.animate([{ translate: `${x}px ${y}px` }, { translate: "0px 0px" }], { duration, delay, easing: ARRIVE, fill: "backwards" });
    if (blur) {
      element.animate([{ opacity: 0, filter: "blur(6px)" }, { opacity: 1, filter: "blur(0px)" }], { duration: 420, delay: delay + 10, easing: EASE_OUT, fill: "backwards" });
      return;
    }
    const own = element.classList.contains("ows-page-head") || getComputedStyle(element).animationName !== "none" || element.querySelector(".ows-section, .ows-stat, .mantine-Accordion-item");
    if (!own) element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay, fill: "backwards" });
  });
}

/** What a page shows a little later (read from the server) takes its place in the same way. */
let unfollow = () => {};
function follow(root: HTMLElement, seen: Set<HTMLElement>, x: number, y: number): void {
  unfollow();
  const waits = () => root.querySelector(".mantine-Skeleton-root") !== null;
  if (!waits()) return;
  const changes = new MutationObserver(() => {
    if (waits()) return;
    unfollow();
    arrive(blocks(root).filter((block) => !seen.has(block)), x, y, { start: 0 });
  });
  changes.observe(root, { childList: true, subtree: true });
  const timer = window.setTimeout(() => unfollow(), 6000);
  unfollow = () => { changes.disconnect(); window.clearTimeout(timer); unfollow = () => {}; };
}

// Where a project is opened from: its name flies to the top bar
let flying: HTMLElement | null = null;
export function openFrom(name: HTMLElement | null): void { flying = name; }

let moves = 0;

/** Names given to elements for a transition, all taken back by `bare`; those of a change still
    starting are taken back first. */
let release = () => {};
function names() {
  release();
  const undo: (() => void)[] = [];
  const naming = (element: HTMLElement, value: string) => {
    element.style.setProperty("view-transition-name", value);
    undo.push(() => element.style.removeProperty("view-transition-name"));
  };
  // Scrolled under the top bar: the picture is drawn above it, so it stops at its edge
  const bar = document.querySelector(".ows-topbar")?.getBoundingClientRect().bottom ?? 0;
  const clip = (element: HTMLElement | null) => {
    const under = element ? bar - element.getBoundingClientRect().top : 0;
    if (!element || under <= 0) return;
    element.style.clipPath = `inset(${under}px -100vw -100vh)`;
    undo.push(() => element.style.removeProperty("clip-path"));
  };
  const leaving = (old: HTMLElement[]) => old.forEach((element, n) => {
    naming(element, `ows-leave-${n}`);
    clip(element);
  });
  const bare = () => undo.splice(0).forEach((run) => run());
  release = bare;
  return { naming, clip, leaving, bare };
}

/** Under the menu or the search window, opened while the page got ready: it changes at once. */
function underCover(): boolean {
  const palette = document.querySelector(".ows-palette .mantine-Modal-content");
  return menuOpen() || (palette !== null && getComputedStyle(palette).visibility !== "hidden");
}

/** Changes what a page shows under its choice (another run): the same movement, smaller. `wanted`
    tells if it is still asked for when the browser applies it. */
export function changePart(render: () => void, wanted: () => boolean): void {
  const root = document.getElementById("ows-page-root");
  const update = () => {
    if (!wanted()) return false;
    render();
  };
  if (!root || prefersReducedMotion() || underCover()) return void update();
  const under = () => blocks(root).filter((block) => !block.matches(".ows-page-head, .ows-results-head"));
  const { leaving, bare } = names();
  document.documentElement.style.setProperty("--ows-go-x", "-16px");
  document.documentElement.style.setProperty("--ows-go-y", "0px");
  leaving(under().slice(0, MOVED));
  withViewTransition("part", update, {
    changed: () => {
      bare();
      if (!wanted()) return;
      const first = under();
      arrive(first, 32, 0, { step: 35, duration: 460, blur: true });
      follow(root, new Set(first), 16, 0);
    },
    after: bare,
  });
}

/** Changes the page (`render` draws the next one), with the movement of the two routes. `wanted`
    tells if it is still asked for when the browser applies the change. */
export function changePage(before: string, after: string, render: () => void, wanted: () => boolean): void {
  // A page starts at its top; before it is drawn, so that the top bar measures what leaves it in place
  const update = () => {
    if (!wanted()) return false;
    window.scrollTo({ top: 0, behavior: "instant" });
    render();
  };
  const { kind, way } = relation(before, after);
  const root = document.getElementById("ows-page-root");
  const name = kind === "open" && flying?.isConnected ? flying : null;
  flying = null;
  if (!root || prefersReducedMotion()) return withViewTransition("page", update);
  if (underCover()) return void update();
  const html = document.documentElement;
  const x = kind === "side" ? 64 * way : 0, y = kind === "side" ? 0 : 48 * way;
  html.style.setProperty("--ows-go-x", `${-x / 2}px`);
  html.style.setProperty("--ows-go-y", `${-y / 2}px`);
  html.dataset.pageMove = kind;
  // Into a project or out of it, the page leaves in one piece
  const old = kind === "side" || kind === "up" ? blocks(root).slice(0, MOVED) : [];
  const { naming, clip, leaving, bare } = names();
  // The old page has its own layer: the new one may start higher or lower (the guide above it)
  naming(root, "ows-page-old");
  if (!old.length) clip(root);
  leaving(old);
  clip(document.querySelector<HTMLElement>(".ows-workflow"));
  if (name) naming(name, "ows-name");
  // The emblem leaves with its page on a layer of its own, where it is
  const emblem = root.querySelector<HTMLElement>(".ows-emblem");
  if (emblem) naming(emblem, "ows-emblem");
  clip(emblem);
  const changed = () => {
    bare();
    if (!wanted()) return;
    const next = document.getElementById("ows-page-root");
    if (!next) return;
    if (name) {
      const crumb = document.querySelector<HTMLElement>(".ows-crumb-link");
      if (crumb) naming(crumb, "ows-name");
    }
    const near = kind === "side" || kind === "up";
    const first = blocks(next);
    arrive(first, x, y, { start: near ? 50 : 110 });
    follow(next, new Set(first), x / 2, y / 2);
  };
  const mine = ++moves;
  const over = () => {
    bare();
    if (mine === moves) delete html.dataset.pageMove;
  };
  withViewTransition("page", update, { changed, after: over });
}
