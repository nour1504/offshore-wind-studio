/**
 * The word of the first page. It stays sharp: near the pointer its letters take weight and colour, and
 * the wind lifts a few grains from it. A click, and the wind carries it away whole while the eye goes to
 * the blades; on the way back its grains come the way they went, and settle in their letters.
 */
import { clamp } from "../../motion";
import { make, put, show } from "./dom";
import type { WordGrains } from "./grains";
import { FONT, Letters } from "./letters";
import { approach } from "./numbers";
import type { Stage } from "./stage";

/** Its line, under its middle, in its size */
const BASE = 0.3;
/** How long it takes to come and to go, in seconds, and how far it is from the eye */
const COMES = 1.5,
  GOES = 1.25,
  AWAY = 0.8;
/** The room around it that its mask covers, in its size */
const ROOM = 0.65;

export class Word {
  readonly button: HTMLButtonElement;
  /** It is wanted on the page; after how long it may come */
  wanted = false;
  wait = 0;
  private readonly veil: HTMLElement;
  private letters: Letters | null = null;
  /** How far the wind has it: 0 when it is there, 1 once it is away */
  private gone = 1;
  private over = false;
  private aimed = false;
  private hover = 0;
  private softX: number | null = null;
  private x = 0;
  private y = 0;
  /** Its size, in pixels */
  private em = 100;
  private half = 1;

  constructor(
    private readonly stage: Stage,
    open: () => void,
  ) {
    const button = (this.button = make("button", "ows-home-word", stage.layer));
    button.type = "button";
    button.hidden = true;
    this.veil = make("span", "ows-home-word-veil", button);
    button.onclick = open;
    button.onpointerenter = (event) => {
      this.over = event.pointerType !== "touch";
    };
    button.onpointerleave = () => {
      this.over = false;
    };
    button.onfocus = () => {
      this.aimed = button.matches(":focus-visible");
    };
    button.onblur = () => {
      this.aimed = false;
    };
  }

  /** Written in the language of the interface. */
  speak() {
    const { projects } = this.stage.words;
    if (this.letters?.text === projects) return;
    const letters = (this.letters = new Letters(projects, {
      thin: 280,
      thick: 620,
      tight: -0.035,
      centred: true,
      tinted: 0.9,
    }));
    this.button.setAttribute("aria-label", projects);
    this.veil.replaceChildren(letters.element);
    this.half = letters.width / 2;
    this.stage.grains.sowWord(letters.letters, this.half, BASE, FONT);
    this.size();
  }

  size() {
    const { width: w, height: h } = this.stage,
      { style } = this.button,
      wide = this.half * 2 + 0.3;
    // it keeps the size of the shortest one whatever the language, and never touches the edges
    const size = (this.em = Math.min(clamp(w * 0.086, 58, Math.max(132, h * 0.165)), (w - 32) / wide));
    this.x = w / 2;
    this.y = h * 0.462;
    style.fontSize = `${size}px`;
    style.width = `${wide * size}px`;
    style.height = `${size * 1.12}px`;
    style.left = `${this.x - (wide * size) / 2}px`;
    style.top = `${this.y - size * 0.52}px`;
  }

  /** There at once, or gone. */
  set(there: boolean) {
    this.wanted = there;
    this.gone = there ? 0 : 1;
    this.over = false;
  }

  /** Brought by the wind, after so many seconds. */
  come(after: number) {
    this.set(false);
    this.wanted = true;
    this.wait = after;
  }

  step(dt: number) {
    const { stage, wanted, letters } = this,
      { pointer: p } = stage,
      pace = stage.calm ? 2.4 : 1;
    if (!wanted) this.gone = Math.min(1, this.gone + (dt * pace) / GOES);
    else if (this.gone < 1 || (this.wait -= dt) <= 0) this.gone = Math.max(0, this.gone - (dt * pace) / COMES);
    const pointed = this.over && p.inside,
      on = wanted && this.gone < 1 && (pointed || this.aimed);
    this.hover = approach(this.hover, on ? 1 : 0, on ? 3.2 : 2.4, dt);
    this.softX = pointed
      ? approach(this.softX ?? p.x, p.x, 10, dt)
      : this.aimed
        ? approach(this.softX ?? this.x, this.x, 4, dt)
        : this.softX;
    if (on) stage.hand = true;
    letters?.step(
      dt,
      pointed ? (p.x - this.x) / this.em + this.half : this.half,
      on ? (pointed ? 1 : 0.5) : 0,
      pointed ? 0.92 : 9,
    );
  }

  /** What its grains do. `eye`: how far the eye is on its way to the glass. */
  grains(eye: number): WordGrains {
    const { x, y, em, gone, hover } = this;
    return {
      x,
      y,
      size: em,
      gone,
      hover: gone ? 0 : hover,
      pointer: ((this.softX ?? x) - x) / em,
      near: AWAY / Math.max(0.05, AWAY - eye),
    };
  }

  write(eye: number) {
    const { gone, button, half } = this,
      shown = gone < 1;
    show(button, shown);
    if (!shown) return;
    const near = AWAY / Math.max(0.05, AWAY - eye);
    put(button, "pointer-events", this.wanted ? "" : "none");
    put(
      button,
      "transform",
      near > 1.0005
        ? `translate(0, ${((this.y - this.stage.height / 2) * (near - 1)).toFixed(2)}px) scale(${near.toFixed(4)})`
        : "",
    );
    this.letters?.draw();
    // the wind wipes it out from its end
    const at = (part: number) => (((part * half * 2 + ROOM) / (half * 2 + ROOM * 2)) * 100).toFixed(2),
      front = 1 - (gone * 1.66 - 0.1) / 0.62;
    put(
      this.veil,
      "mask-image",
      gone ? `linear-gradient(100deg, #000 ${at(front - 0.13)}%, transparent ${at(front + 0.16)}%)` : "",
    );
  }
}
