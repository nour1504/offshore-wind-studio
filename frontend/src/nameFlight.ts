/**
 * The name of a project from one page to the other: the large one of the projects page goes to the title
 * of the project's page, and back. Its letters fly over both pages, which change meanwhile, one a little
 * after the other; the name where they arrive shows once they are there.
 */
import { EASE_OUT, prefersReducedMotion } from "./motion";

/** The letters of a name, whatever writes it: the projects page (pages/home/letters.ts) or a title (ui/Page.tsx) */
const LETTERS = ".ows-home-letter, .ows-letters-word > span";
/** How long a letter flies, and how late the last one is, in ms: it leaves softly and lands at length */
const FLIES = 560, LATE = 30, CURVE = "cubic-bezier(0.5, 0, 0.12, 1)";
/** Until they have the weight of a title, in ms */
const HEAVY = 260;

/** Where a letter is on the window: its left edge, its middle and its size, in pixels, and its weight */
interface Spot { text: string; x: number; y: number; size: number; weight: string }

function spotsOf(name: HTMLElement): Spot[] {
  return [...name.querySelectorAll<HTMLElement>(LETTERS)].map((letter) => {
    const { left, top, height } = letter.getBoundingClientRect(), { fontSize, fontWeight, height: high } = getComputedStyle(letter);
    return { text: letter.textContent ?? "", x: left, y: top + height / 2, size: (parseFloat(fontSize) * height) / parseFloat(high), weight: fontWeight };
  });
}

interface Flight {
  /** Over the page: its letters, and where they were */
  layer: HTMLElement;
  letters: HTMLElement[];
  from: Spot[];
  /** Where they go, once it is known, and whether they are there */
  to: Spot[] | null;
  there: boolean;
  /** The names that wait, hidden: the one of the page they left, the one where they arrive */
  left: HTMLElement;
  name: HTMLElement | null;
}
let flying: Flight | null = null;

/** True while a name has left its page and has not found the one where it lands. */
export const nameLeft = (): boolean => flying !== null && !flying.name;

/** A name leaves its page: its letters come off it. `towards`: letters laid out where they will arrive, for
    them to go already; without, they wait where they are. */
export function leaves(name: HTMLElement | null, towards?: HTMLElement | null): void {
  drop();
  const from = name && !prefersReducedMotion() ? spotsOf(name) : [];
  if (!name || !from.length || from.some(({ y, size }) => !(size > 0) || y < 0 || y > window.innerHeight)) return;
  const layer = document.createElement("div");
  layer.className = "ows-name-flight";
  layer.setAttribute("aria-hidden", "true");
  const letters = from.map(({ text, x, y, size, weight }) => {
    const letter = document.createElement("span");
    letter.textContent = text;
    letter.style.fontSize = `${size}px`;
    letter.style.transform = `translate(${x}px, ${y - size / 2}px)`;
    layer.append(letter);
    letter.animate({ fontWeight: [weight, "600"] }, { duration: HEAVY, easing: EASE_OUT });
    return letter;
  });
  document.body.append(layer);
  name.dataset.flight = "on";
  flying = { layer, letters, from, to: null, there: false, left: name, name: null };
  if (!towards) return;
  towards.dataset.flight = "on";
  const to = spotsOf(towards);
  if (same(from, to)) fly(flying, to);
}

const same = (a: Spot[], b: Spot[]) => a.length === b.length && a.every(({ text }, i) => text === b[i].text);

/** Each letter goes to its place; the one on the side where they go leaves first, for them never to meet. */
function fly(flight: Flight, to: Spot[]): void {
  const { letters, from } = flight, last = letters.length - 1, right = to[0].x + to[last].x > from[0].x + from[last].x;
  flight.to = to;
  const flights = letters.map((letter, i) => {
    const { x, y, size } = from[i], scale = to[i].size / size, late = right ? last - i : i;
    return letter.animate(
      { transform: [`translate(${x}px, ${y - size / 2}px) scale(1)`, `translate(${to[i].x}px, ${to[i].y - size / 2}px) scale(${scale})`] },
      { duration: FLIES, delay: (LATE * late) / Math.max(1, last), easing: CURVE, fill: "both" },
    );
  });
  flights[right ? 0 : last].onfinish = () => {
    flight.there = true;
    settle(flight);
  };
}

/** The page has come where they land, on this name; null: it has none, and they fade. */
export function lands(name: HTMLElement | null): void {
  if (!flying) return;
  const flight = flying;
  // its own arrival is over: its letters are where they stay
  if (name) name.dataset.flight = "on";
  const spots = name ? spotsOf(name) : [];
  if (!name || !same(flight.from, spots)) {
    if (name) name.dataset.flight = "over";
    return drop(true);
  }
  flight.name = name;
  const { to, letters } = flight;
  if (!to) return fly(flight, spots);
  // the page may be a little narrower than expected, for its scroll bar: they turn to where the name is
  letters.forEach((letter, i) => {
    const x = spots[i].x - to[i].x, y = spots[i].y - to[i].y;
    if (Math.hypot(x, y) > 0.05) letter.animate({ translate: ["0px 0px", `${x}px ${y}px`] }, { duration: flight.there ? 0 : FLIES / 3, easing: EASE_OUT, fill: "forwards" });
  });
  settle(flight);
}

/** Its letters are there, and its page too: the name takes their place. */
function settle(flight: Flight): void {
  if (flight === flying && flight.there && flight.name) drop();
}

/** Nothing flies any more: the names show, wherever they are. */
function drop(fade = false): void {
  const was = flying;
  flying = null;
  if (!was) return;
  was.left.dataset.flight = "over";
  if (was.name) was.name.dataset.flight = "over";
  if (!fade) return was.layer.remove();
  was.layer.animate({ opacity: 0 }, { duration: 160, fill: "forwards" }).onfinish = () => was.layer.remove();
}
