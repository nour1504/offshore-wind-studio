/**
 * The browser makes the programs that draw a blur, a rounded cut or a fade the first time it draws
 * one: in the middle of the movement of the first page, window, fold or menu opened, which stuttered.
 * Each is therefore shown once in small, out of sight, with the classes of the real one: so its
 * style and the movements of its content. They are not played, since an image that is skipped would
 * leave a program to be made later: copies of each are held at several moments of its movement, all
 * shown at once, and the browser makes together all that they need. At launch it is done under the
 * white page of the opening (app/opening.ts), before it starts; without the opening, once the page rests.
 */
import { prefersReducedMotion, whenResting } from "../motion";
import { growWindow } from "./Morph";

const CROSS =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12" /></svg>';

/** A part that the browser draws on its own (the caret of a field, a figure that rolls): the block around it is then drawn aside as a whole */
const PART =
  '<i style="display: inline-block; width: 1px; height: 14px; background: currentColor; will-change: transform; transform: translate(0.4px, 0.3px)"></i>';

/** The hatching of a spin-up, on the card beside the windows staircase */
const HATCH =
  '<div class="ows-stairs-frame"><div class="ows-card-bar"><i class="ows-card-spin" style="width: 40%"></i></div></div>';

/** A map: a drawing of the graphics card that fills a rounded cut */
const MAP = '<div class="ows-map-frame"><div class="ows-map"><canvas class="maplibregl-canvas"></canvas></div></div>';

/** A page that comes in, faint in one piece (`arrive` in pageChange.ts): its title letter by letter, its actions, its emblem over
    its shade, and its figures: one as it arrives (`own`: with a movement of its own), one that is there already, and in the
    corner of their cut a plain colour, as the line that fills over each */
const letter = (text: string, i: number) => `<span style="--i: ${i}">${text}</span>`;
const figure = (own: boolean) => `
  <div class="ows-stat" data-filled${own ? "" : ' style="animation: none"'}>
    <div class="ows-stat-head"><span class="ows-stat-label">Aa</span></div>
    <div class="ows-num ows-stat-value" data-text><span class="ows-swap"><span class="ows-swap-in"><span class="ows-swap-word">${letter("1", 0)}${letter("2", 1)}</span></span></span></div>
    <p class="ows-stat-hint">Aa</p>
  </div>`;
const PAGE = `
  <div class="ows-page">
    <div class="ows-page-head" style="display: flex; gap: 16px; padding-top: 24px; opacity: 0.5">
      <h1><span class="ows-letters-word">${letter("A", 0)}${letter("a", 1)}</span></h1>
      <div class="ows-page-actions"><button type="button" tabindex="-1">Aa</button></div>
      <div class="ows-emblem"><span class="ows-emblem-button"><span class="ows-emblem-art"><canvas></canvas></span>Aa</span></div>
    </div>
    <div class="ows-stat-grid" style="display: grid; grid-template-columns: 1fr 1fr">${figure(true)}${figure(false)}<span style="position: absolute; left: 0; top: 0">${PART}</span></div>
  </div>`;

/** A window: `long`, it scrolls, and its text is drawn apart from its frame; short, both are one drawing */
const WINDOW = (long: boolean) => `
  <p>Aa</p>${MAP}
  <div class="mantine-Modal-overlay"></div>
  <div class="mantine-Modal-content">
    <div class="mantine-Modal-header"><span class="mantine-Modal-title">Aa</span><span class="mantine-Modal-close">${CROSS}</span></div>
    <div class="mantine-Modal-body"><div><p>Aa${PART}</p><p>Aa</p>${long ? '<p class="ows-rehearsal-long">Aa</p>' : ""}</div></div>
  </div>`;

const FOLD = `
  <div class="ows-disclosure"><div class="mantine-Accordion-item" data-active="true">
    <div class="mantine-Accordion-control"><span class="mantine-Accordion-chevron">${CROSS}</span></div>
    <div class="mantine-Accordion-panel"><div class="ows-fold-cut"><div class="mantine-Accordion-content" style="opacity: 0.5">${MAP}${HATCH}<div><p>Aa</p></div></div></div></div>
  </div></div>`;

const MENU = `
  <p>Aa</p>
  <div class="ows-menu">
    <div class="ows-menu-veil"></div>
    <div class="ows-menu-panel"><div class="ows-menu-shade"></div><div class="ows-menu-list"><div class="ows-menu-column"><span class="ows-menu-item" data-size="small">${CROSS}<span>Aa</span></span></div></div></div>
  </div>`;

/** The words of the projects page: the one that the wind writes, a name along its blade, the large one whose letters rise
    from under its line and are cut by it; `aside`: its letters are drawn each on its own, as they are when they follow the pointer */
const letters = (aside: boolean, low: number) =>
  '<span class="ows-home-letters">' +
  ["A", "b", "c"]
    .map(
      (text, i) =>
        `<span class="ows-home-letter" style="${aside ? "will-change: transform; " : ""}transform: translate(${i * 0.6}em, ${low}em); opacity: ${1 - i * 0.3}">${text}</span>`,
    )
    .join("") +
  "</span>";
const HOME = `
  <div class="ows-home-layer" style="--ows-home-large: 40px; --ows-home-small: 24px; --ows-home-tiny: 12px">
    <button class="ows-home-word" tabindex="-1" style="left: 20px; top: 20px; width: 2.2em; height: 1.12em; font-size: 60px"><span class="ows-home-word-veil" style="mask-image: linear-gradient(100deg, #000 30%, transparent 60%)">${letters(true, 0.1)}</span></button>
    <button class="ows-blade" tabindex="-1" style="transform: translate(200px, 60px) scale(0.98)"><span class="ows-blade-line" style="opacity: 0.6"><span class="ows-blade-date">Aa</span>${letters(true, 0.1)}</span></button>
    <div class="ows-home-name" data-rolling style="width: 2.4em; transform: translate(20px, 140px)">${letters(true, 0.1)}</div>
    <div class="ows-home-name" data-rolling style="width: 2.4em; transform: translate(200.3px, 140.4px)">${letters(false, 0.55)}</div>
    <span class="ows-home-farm" style="transform: translate(200px, 110px); opacity: 0.8"><b>Aa</b></span>
  </div>`;

/** From its button, at the foot of the stage */
function grow(stage: HTMLElement) {
  const box = stage.getBoundingClientRect();
  growWindow(stage.querySelector<HTMLElement>(".mantine-Modal-content")!, {
    left: box.left + 8,
    top: box.top + 150,
    width: 60,
    height: 28,
    radius: 14,
  });
}

/** Each one: what is on its stage, how far its copies are in their movement (0 to 1), and what makes it move.
    The page has the six kinds of blur of the browser, from the widest to the finest, then a blur too fine to be
    one; the shadow of a window is not made the same way as its cut opens. `off`: what is on the stage is laid
    between the pixels of the screen, as things are while they slide. */
const SCENES: { html: string; at: number[]; off?: boolean; play?: (stage: HTMLElement) => void }[] = [
  { html: PAGE, at: [0.04, 0.6, 0.8, 0.9, 0.94, 0.98] },
  { html: PAGE, at: [0.999], off: true },
  { html: WINDOW(true), at: [0.04, 0.6, 0.94], play: grow },
  { html: WINDOW(false), at: [0.15, 0.3, 0.45, 0.8], off: true, play: grow },
  { html: FOLD, at: [0.3, 0.9], play: (stage) => stage.querySelector(".ows-map")!.setAttribute("data-reveal", "") },
  {
    html: MENU,
    at: [0.1, 0.6, 0.94],
    play: (stage) => stage.querySelector(".ows-menu")!.setAttribute("data-open", ""),
  },
  { html: HOME, at: [0] },
];

/** Every movement of a stage, held at this share of its way */
function hold(stage: HTMLElement, share: number) {
  for (const animation of stage.getAnimations({ subtree: true })) {
    const { delay = 0, duration } = animation.effect!.getTiming();
    animation.pause();
    animation.currentTime = delay + share * Number(duration);
  }
}

/** Puts what a graphics card has drawn in the canvases of the stages, one drawing for all; returns what ends it.
    Done before they are in the page: the card, busy with what they need, would answer much later. */
function draw(stages: HTMLElement[]) {
  const sheet = new OffscreenCanvas(128, 128),
    gl = sheet.getContext("webgl");
  if (!gl) return () => undefined;
  for (const canvas of stages.flatMap((stage) => [...stage.querySelectorAll("canvas")])) {
    gl.clearColor(0.9, 0.95, 0.9, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    canvas.width = canvas.height = 128;
    canvas.getContext("bitmaprenderer")?.transferFromImageBitmap(sheet.transferToImageBitmap());
  }
  return () => gl.getExtension("WEBGL_lose_context")?.loseContext();
}

/** Resolves once the browser has had this many images to show, or after `limit` ms (a hidden window shows none). */
const shown = (images: number, limit: number) =>
  new Promise<void>((done) => {
    const timer = window.setTimeout(done, limit);
    const next = () => {
      if (images-- > 0) return void requestAnimationFrame(next);
      window.clearTimeout(timer);
      done();
    };
    next();
  });

/** All of them at once, each on its own stage; resolves once they are gone. */
export async function rehearse(): Promise<void> {
  if (prefersReducedMotion() || document.visibilityState !== "visible") return;
  const held = SCENES.flatMap(({ html, at, off, play }) =>
    at.map((share) => {
      const stage = document.createElement("div");
      stage.className = "ows-rehearsal";
      stage.setAttribute("aria-hidden", "true");
      // No window of the page: ui/surfaces.ts leaves it alone
      stage.setAttribute("data-morph", "");
      stage.innerHTML = html;
      if (off) for (const part of stage.children) (part as HTMLElement).style.translate = "0.4px 0.3px";
      return { stage, share, play };
    }),
  );
  const stages = held.map(({ stage }) => stage),
    end = draw(stages);
  // Side by side: one over the other, their faint drawings would add up and be seen
  const across = Math.max(1, Math.floor(window.innerWidth / 320)),
    down = Math.max(1, Math.floor(window.innerHeight / 220));
  stages.forEach((stage, i) => {
    stage.style.right = `${(i % across) * 320}px`;
    stage.style.bottom = `${(Math.floor(i / across) % down) * 220}px`;
  });
  try {
    document.body.append(...stages);
    // their style as it is before they move, then as they move
    stages[0].getBoundingClientRect();
    for (const { stage, play } of held) play?.(stage);
    for (const { stage, share } of held) hold(stage, share);
    await shown(8, 1000);
  } finally {
    stages.forEach((stage) => stage.remove());
    end();
  }
}

/** Once per session, as soon as the first page rests */
export const rehearseOpenings = () => whenResting(performance.now(), () => void rehearse());
