/**
 * What moves when a fold opens or closes, the same for every fold of the software. The page is laid out once,
 * as it will be, then each thing is brought from where it was seen to its place: a card opens and closes by
 * its lower edge, what follows it slides with this edge, its title goes to its place, and what it holds shows
 * where it is. Only transforms and opacities: on the way the page is neither laid out nor drawn again, and the
 * glass behind it holds still (motion.ts, holdStill).
 */
import { holdStill, prefersReducedMotion } from "../motion";

/** In ms: it leaves at once and lands softly */
const OPENS = 440,
  CLOSES = 340,
  CURVE = "cubic-bezier(0.32, 0.72, 0, 1)";
const CARD = ".mantine-Accordion-item";
/** What a fold moves: a page with what is around it, a window; and what the window holds, which stays */
const ROOTS = ".ows-canvas, .mantine-Modal-content",
  HELD = ".ows-dashes, .ows-waiting";
/** What goes further than this under the lower edge of the window is not followed: it would go too fast */
const BEYOND = 60;

/** A card that opens or closes, as it is seen just before, in the window */
interface Turn {
  card: HTMLElement;
  panel: HTMLElement;
  opens: boolean;
  /** It was closed */
  opening: boolean;
  over: () => void;
  /** Its bar, which stays at the top of the window as the page scrolls (`stuck`); its title, its toggle, what it holds */
  bar: DOMRect;
  stuck: boolean;
  label: number;
  chevron: number;
  body: number;
  /** How much what it holds shows, and its open surface */
  shown: string;
  lit: string;
}
interface Coming {
  root: HTMLElement;
  /** Where the blocks are, from the first to the last, and the lower edge of the cards */
  tops: Map<HTMLElement, number>;
  bottoms: Map<HTMLElement, number>;
  /** The bar of the open ones, which may stay at the top of the window */
  bars: Map<HTMLElement, number>;
  /** The height of the cards of the page, all closed */
  shares: Map<HTMLElement, number> | null;
  turns: Turn[];
}
interface Moving {
  root: HTMLElement;
  animations: Animation[];
  /** By how much a card is drawn lower than it is laid out */
  more: Map<HTMLElement, number>;
  undo: (() => void)[];
  turns: Turn[];
}
let coming: Coming | null = null;
let moving: Moving | null = null;

const boxOf = (element: Element) => element.getBoundingClientRect();
const topOf = (element: Element | null | undefined) => (element ? boxOf(element).top : 0);
const part = (card: HTMLElement, name: string) => card.querySelector<HTMLElement>(`.mantine-Accordion-${name}`);
/** What a panel holds, and what cuts it on the way */
const bodyOf = (panel: HTMLElement) =>
  panel.querySelector<HTMLElement>(":scope > .ows-fold-cut > .mantine-Accordion-content")!;

/** The blocks of the root that a fold may push, from the first to the last: the cards, and what is beside them at each level */
function blocksOf(root: HTMLElement): HTMLElement[] {
  const holders = new Set<Element>([root]);
  for (const card of root.querySelectorAll(CARD)) {
    for (let at = card.parentElement; at && !holders.has(at); at = at.parentElement) holders.add(at);
  }
  const found: HTMLElement[] = [];
  const walk = (holder: Element, inside: boolean) => {
    for (const child of holder.children) {
      if (!(child instanceof HTMLElement) || child.matches(HELD) || !child.offsetHeight) continue;
      const card = child.matches(CARD),
        holds = holders.has(child);
      // the bar of a card goes with it
      if (card || (!holds && !inside)) found.push(child);
      if (holds) walk(child, card);
    }
  };
  walk(root, false);
  return found;
}

/** The lower edge of a card, as it is seen */
function lowerEdge(card: HTMLElement): number {
  const { bottom } = boxOf(card),
    more = moving?.more.get(card);
  return more === undefined ? bottom : bottom + more + new DOMMatrix(getComputedStyle(card, "::after").transform).m42;
}

/** A fold is about to open or to close, by this panel; `over`: once it is done; `opening`: not one that is open already. */
export function foldsMove(panel: HTMLElement, opens: boolean, over: () => void, opening = opens): void {
  if (!coming) {
    const root = panel.closest<HTMLElement>(ROOTS) ?? panel.closest<HTMLElement>(".ows-disclosure")!,
      blocks = blocksOf(root);
    coming = {
      root,
      tops: new Map(blocks.map((block) => [block, topOf(block)])),
      bottoms: new Map(blocks.filter((block) => block.matches(CARD)).map((card) => [card, lowerEdge(card)])),
      bars: new Map(
        blocks
          .filter((block) => block.matches(`${CARD}[data-active]`))
          .map((card) => [card, topOf(card.firstElementChild)]),
      ),
      shares: null,
      turns: [],
    };
    const cards = cardsOf(root);
    if (cards.length && !cards.some((card) => card.style.minHeight || card.hasAttribute("data-active")))
      coming.shares = heightsOf(cards);
    // once the page is laid out, before it is drawn
    queueMicrotask(play);
  }
  const card = panel.closest<HTMLElement>(CARD)!,
    bar = boxOf(card.firstElementChild!),
    body = bodyOf(panel);
  coming.turns.push({
    card,
    panel,
    opens,
    over,
    bar,
    opening,
    stuck: bar.top > boxOf(card).top + 1,
    label: topOf(part(card, "label")),
    chevron: topOf(part(card, "chevron")),
    body: topOf(body),
    shown: body.offsetHeight && panel.dataset.state !== "closed" ? getComputedStyle(body).opacity : "0",
    lit: getComputedStyle(card, "::after").opacity,
  });
}

/** What a card holds may come in two times (read from the server): what follows makes room for it again, in the same
    way, for this long once it is opened, in ms */
const GROWS = 1500;
const growing = new Map<HTMLElement, { panel: HTMLElement; height: number; until: number }>();
/** What has changed their height is followed by a movement already */
const knowGrowing = () =>
  growing.forEach((one, card) => {
    one.height = card.offsetHeight;
  });
const grown =
  typeof ResizeObserver === "undefined"
    ? undefined
    : new ResizeObserver((entries) =>
        entries.forEach(({ target }) => {
          const card = target as HTMLElement,
            one = growing.get(card);
          if (!one) return;
          if (performance.now() > one.until || !card.hasAttribute("data-active")) {
            growing.delete(card);
            return grown!.unobserve(card);
          }
          const by = card.offsetHeight - one.height;
          one.height += by;
          if (Math.abs(by) < 1 || coming) return;
          foldsMove(one.panel, true, () => {}, false);
          // measured as they are now: this is where they were
          const { tops, bottoms } = coming!,
            after = (block: HTMLElement) =>
              Boolean(card.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING) && !card.contains(block);
          tops.forEach((top, block) => {
            if (after(block)) tops.set(block, top - by);
          });
          bottoms.forEach((bottom, block) => {
            if (block.contains(card) || after(block)) bottoms.set(block, bottom - by);
          });
        }),
      );

/* ---- the height that the cards of a page share (styles.css, .ows-folds) ---- */

const SHARED = `.ows-folds > .ows-disclosure > ${CARD}`;
const cardsOf = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>(SHARED)];
const heightsOf = (cards: HTMLElement[]) => new Map(cards.map((card) => [card, boxOf(card).height]));
/** All closed, they share the height of the page. As one opens, each keeps its share: only what follows this one moves. */
const keep = (shares: Map<HTMLElement, number>) =>
  shares.forEach((height, card) => {
    card.style.minHeight = `${height}px`;
  });
/** All closed again, they share the height by themselves. */
function share(root: HTMLElement): void {
  const cards = cardsOf(root);
  if (cards.length && !cards.some((card) => card.hasAttribute("data-active")))
    cards.forEach((card) => card.style.removeProperty("min-height"));
}
/** Worked out again with one of them open: the page has just come so, or its window has another size. */
export function shareAgain(): void {
  stop();
  const root = document.querySelector<HTMLElement>(".ows-canvas"),
    cards = root ? cardsOf(root) : [];
  if (!root || !cards.some((card) => card.hasAttribute("data-active")))
    return cards.forEach((card) => card.style.removeProperty("min-height"));
  root.toggleAttribute("data-sharing", true);
  cards.forEach((card) => card.style.removeProperty("min-height"));
  const shares = heightsOf(cards);
  root.removeAttribute("data-sharing");
  keep(shares);
}
if (typeof window !== "undefined")
  window.addEventListener("resize", () => {
    if (document.querySelector(`${SHARED}[style*="min-height"]`)) shareAgain();
  });

/* ---- the movement ---- */

/** What a moving card shows: itself, its round corners at the top, and its shadow on the three other sides */
function windowOf(width: number, height: number, radius: number): string {
  const r = radius + 1,
    out = 90,
    w = width + 1,
    low = height + out;
  return `path("M${-out} ${r - 1}H-1A${r} ${r} 0 0 1 ${r - 1} -1H${w - r}A${r} ${r} 0 0 1 ${w} ${r - 1}H${w - 1 + out}V${low}H${-out}Z")`;
}

function play(): void {
  const { root, tops, bottoms, bars, shares, turns } = coming!;
  coming = null;
  // the former movement, whose places have been read, gives way to this one
  stop();
  if (shares) keep(shares);
  const whole = root.matches(".ows-canvas");
  // closed from its bar, which stayed at the top of the window: this is where the card is, closed
  const held = whole ? turns.find((turn) => turn.stuck && !turn.opens) : undefined;
  if (held) window.scrollBy({ top: topOf(held.card) - held.bar.top, behavior: "instant" });
  if (prefersReducedMotion() || document.hidden) {
    turns.forEach(({ over }) => over());
    return share(root);
  }
  const edge = whole ? window.innerHeight : boxOf(root).bottom,
    boxes = new Map(
      [...tops.keys()].filter((block) => block.isConnected && block.offsetHeight).map((block) => [block, boxOf(block)]),
    );
  const barsNow = new Map([...bars.keys()].map((card) => [card, topOf(card.firstElementChild)]));
  turns.forEach(({ opening, card, panel }) => {
    if (!opening) return;
    growing.set(card, { panel, height: 0, until: performance.now() + GROWS });
    grown?.observe(card);
  });
  knowGrowing();
  // where the titles and the toggles end, in their card
  const inside = new Map(
    turns.flatMap(({ card }) =>
      ["label", "chevron"]
        .map((name) => part(card, name))
        .filter((element) => element !== null)
        .map((element) => [element, topOf(element) - topOf(card)]),
    ),
  );
  // how much of its way is not followed, under the edge of the window
  const lost = turns.map(({ card, opens }) => {
    const from = bottoms.get(card) ?? 0,
      to = boxes.get(card)?.bottom ?? from,
      far = opens ? to : from;
    return { card, opens, by: Math.max(0, far - Math.max(opens ? from : to, edge) - BEYOND) };
  });
  const lostBefore = (element: Element, opens: boolean, itself: boolean) =>
    lost.reduce((sum, { card, opens: way, by }) => {
      const at = card.compareDocumentPosition(element);
      const counts =
        card === element
          ? itself
          : at & Node.DOCUMENT_POSITION_CONTAINS
            ? itself
            : Boolean(at & Node.DOCUMENT_POSITION_FOLLOWING) && !(at & Node.DOCUMENT_POSITION_CONTAINED_BY);
      return way === opens && counts ? sum + by : sum;
    }, 0);

  const duration = turns.some(({ opens }) => opens) ? OPENS : CLOSES;
  const animations: Animation[] = [],
    undo: (() => void)[] = [],
    more = new Map<HTMLElement, number>();
  const slide = (element: Element, from: number, to: number, pseudoElement?: string) => {
    if (Math.abs(from) < 0.25 && Math.abs(to) < 0.25) return;
    animations.push(
      element.animate(
        { transform: [`translateY(${from}px)`, `translateY(${to}px)`] },
        { duration, easing: CURVE, fill: "both", pseudoElement },
      ),
    );
  };
  const fade = (element: Element, from: string, to: string, ms: number, delay = 0, pseudoElement?: string) =>
    animations.push(
      element.animate(
        { opacity: [from, to] },
        { duration: ms, delay, easing: "ease-out", fill: "both", pseudoElement },
      ),
    );

  // Each block from where it was; one inside a card, from where this card brings it
  const ways = new Map<Element, [number, number]>();
  const wayOf = (block: HTMLElement): [number, number] => {
    const turn = turns.find(({ card }) => card === block),
      before =
        held &&
        held.card !== block &&
        !(
          held.card.compareDocumentPosition(block) &
          (Node.DOCUMENT_POSITION_FOLLOWING | Node.DOCUMENT_POSITION_CONTAINED_BY)
        );
    // over the one that closes at the top of the window, all was out of sight: it comes with it
    if (before) return wayOf(held.card);
    const top = boxes.get(block)!.top;
    return [
      (turn && (turn.opening || !turn.opens) ? turn.bar.top : tops.get(block)!) - lostBefore(block, false, false) - top,
      -lostBefore(block, true, false),
    ];
  };
  for (const [block, box] of boxes) {
    // What a closing card held goes with it
    if (turns.some(({ card, opens }) => !opens && card !== block && card.contains(block))) continue;
    const [from, to] = wayOf(block);
    ways.set(block, [from, to]);
    const holder = block.parentElement!.closest(CARD),
      [a, b] = (holder && ways.get(holder)) || [0, 0];
    slide(block, from - a, to - b);
    if (!bottoms.has(block)) continue;
    const turn = turns.find(({ card }) => card === block);
    // Its bar, held at the top of the window, does not go with it
    if (!turn && bars.has(block)) slide(block.firstElementChild!, bars.get(block)! - barsNow.get(block)! - from, 0);
    // Its lower edge
    const start = bottoms.get(block)! - lostBefore(block, false, true) - from - box.bottom,
      end = -lostBefore(block, true, true) - to;
    if (Math.abs(start) >= 0.5 || Math.abs(end) >= 0.5) {
      const low = Math.max(0, start);
      more.set(block, low);
      block.style.setProperty("--ows-fold-more", `${low}px`);
      block.style.clipPath = windowOf(
        box.width,
        box.height + low,
        parseFloat(getComputedStyle(block).borderTopLeftRadius) || 0,
      );
      undo.push(() => {
        block.style.removeProperty("--ows-fold-more");
        block.style.removeProperty("clip-path");
      });
      for (const surface of ["::before", "::after"]) slide(block, start - low, end - low, surface);
    }
    if (turn) turnOver(turn, box, start, end);
  }

  /** What the card holds, cut by its edge, and its title */
  function turnOver(
    { card, panel, opens, opening, bar, label, chevron, body, shown, lit }: Turn,
    box: DOMRect,
    start: number,
    end: number,
  ) {
    const cut = panel.firstElementChild as HTMLElement,
      content = bodyOf(panel);
    card.toggleAttribute("data-turning", true);
    undo.push(() => card.removeAttribute("data-turning"));
    if (opens) {
      slide(cut, start, end);
      slide(content, -start, -end);
      fade(content, shown, "1", 300, 40);
      fade(card, lit, "1", 180, 0, "::after");
    } else {
      // laid out closed: what it held stays where it was, under its bar
      const top = bar.bottom - bar.top,
        height = box.height + start - top;
      Object.assign(panel.style, { top: `${top}px`, height: `${Math.max(0, height)}px` });
      undo.push(() => {
        panel.style.removeProperty("top");
        panel.style.removeProperty("height");
      });
      slide(cut, 0, end - start);
      slide(content, body - bar.bottom, body - bar.bottom - (end - start));
      fade(content, shown, "0", 120);
      fade(card, lit, "0", 260, 0, "::after");
    }
    const top = opens && !opening ? tops.get(card)! : bar.top;
    for (const [name, was] of [
      ["label", label],
      ["chevron", chevron],
    ] as const) {
      const element = part(card, name);
      if (element) slide(element, was - top - inside.get(element)!, 0);
    }
  }

  if (!animations.length) {
    turns.forEach(({ over }) => over());
    return share(root);
  }
  holdStill(duration + 80);
  const mine = (moving = { root, animations, more, undo, turns });
  // the last one to end is one that slides, or the one alone
  const last = animations.reduce((a, b) =>
    Number(b.effect!.getComputedTiming().endTime) > Number(a.effect!.getComputedTiming().endTime) ? b : a,
  );
  last.onfinish = () => {
    if (moving === mine) stop();
  };
}

/** All is in its place. */
function stop(): void {
  if (!moving) return;
  const { root, animations, undo, turns } = moving;
  moving = null;
  // what a closed card held is put away first: it would show again (one that opened and closes again holds it still)
  turns.forEach(({ opens, over }) => {
    if (!opens) over();
  });
  animations.forEach((animation) => animation.cancel());
  undo.forEach((run) => run());
  share(root);
}
