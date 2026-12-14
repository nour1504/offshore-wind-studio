/**
 * The browser makes the programs that draw a blur, a rounded cut or a fade the first time it draws
 * one: in the middle of the movement of the first window, fold or menu opened, which stuttered.
 * Each is therefore opened once in small, out of sight, while the page rests, with the classes of
 * the real one: so its style and the movements of its content.
 */
import { prefersReducedMotion, whenResting } from "../motion";
import { growWindow } from "./Morph";

const CROSS = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12" /></svg>';

/** The hatching of a spin-up, on the card beside the windows staircase */
const HATCH = '<div class="ows-stairs-frame"><div class="ows-card-bar"><i class="ows-card-spin" style="width: 40%"></i></div></div>';

/** A map: a drawing of the graphics card that fills a rounded cut */
const MAP = '<div class="ows-map-frame"><div class="ows-map"><canvas class="maplibregl-canvas" width="200" height="80"></canvas></div></div>';

const WINDOW = `
  <p>Aa</p>${MAP}
  <div class="mantine-Modal-overlay"></div>
  <div class="mantine-Modal-content">
    <div class="mantine-Modal-header"><span class="mantine-Modal-title">Aa</span><span class="mantine-Modal-close">${CROSS}</span></div>
    <div class="mantine-Modal-body"><div><p class="ows-rehearsal-long">Aa</p><p>Aa</p><p>Aa</p></div></div>
  </div>`;

const FOLD = `
  <div class="ows-disclosure"><div class="mantine-Accordion-item" data-active="true">
    <div class="ows-disclosure-bar"><span class="mantine-Accordion-chevron">${CROSS}</span></div>
    <div class="mantine-Accordion-panel"><div class="mantine-Accordion-content">${MAP}${HATCH}<div><p>Aa</p></div></div></div>
  </div></div>`;

const MENU = `
  <p>Aa</p>
  <div class="ows-menu">
    <div class="ows-menu-veil"></div>
    <div class="ows-menu-panel"><div class="ows-menu-shade"></div><div class="ows-menu-list"><div class="ows-menu-column"><span class="ows-menu-item" data-size="small">${CROSS}<span>Aa</span></span></div></div></div>
  </div>`;

function drawMap(stage: HTMLElement) {
  const gl = stage.querySelector("canvas")?.getContext("webgl");
  if (!gl) return;
  gl.clearColor(0.9, 0.95, 0.9, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  window.setTimeout(() => gl.getExtension("WEBGL_lose_context")?.loseContext(), 650);
}

/** Each one in turn: what is on the stage, and what makes it move */
const SCENES: [string, (stage: HTMLElement) => void][] = [
  [WINDOW, (stage) => {
    drawMap(stage);
    const box = stage.getBoundingClientRect();
    growWindow(stage.querySelector<HTMLElement>(".mantine-Modal-content")!, { left: box.left + 8, top: box.top + 150, width: 60, height: 28, radius: 14 });
  }],
  [FOLD, (stage) => {
    drawMap(stage);
    stage.querySelector(".ows-map")!.setAttribute("data-reveal", "");
  }],
  [MENU, (stage) => requestAnimationFrame(() => stage.querySelector(".ows-menu")!.setAttribute("data-open", ""))],
];

function rehearse() {
  if (prefersReducedMotion() || document.visibilityState !== "visible") return;
  const stage = document.createElement("div");
  stage.className = "ows-rehearsal";
  stage.setAttribute("aria-hidden", "true");
  // No window of the page: ui/surfaces.ts leaves it alone
  stage.setAttribute("data-morph", "");
  document.body.append(stage);
  SCENES.forEach(([scene, play], n) => window.setTimeout(() => { stage.innerHTML = scene; play(stage); }, n * 700));
  window.setTimeout(() => stage.remove(), SCENES.length * 700 + 300);
}

/** Once per session, as soon as the first page rests */
export const rehearseOpenings = () => whenResting(performance.now(), rehearse);
