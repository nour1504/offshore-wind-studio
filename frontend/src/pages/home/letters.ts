/**
 * Words set letter by letter on the projects page: near the pointer, each letter takes some weight and
 * rises a little, without pushing the others about. The large name of a project comes the same way: its
 * letters rise from their line one after the other, and those of the name before leave by the top.
 */
import { clamp, smoothstep } from "../../motion";
import { make, put } from "./dom";
import { Glide, mix, Spring } from "./numbers";

export const FONT = '"Inter Variable", Inter, sans-serif';
/** From one weight of a letter to the next: the browser makes a font for each, once, and nobody sees the step */
const FINEST = 10;

const ruler = document.createElement("canvas").getContext("2d");
/** Width of a text at a weight, in its size. */
export function widthOf(text: string, weight: number): number {
  if (!ruler) return text.length * 0.55;
  ruler.font = `${weight} 100px ${FONT}`;
  return ruler.measureText(text).width / 100;
}

/** A text, or its beginning when it is wider than this, in its size. */
export function cutTo(text: string, weight: number, width: number): string {
  let cut = text;
  for (let n = [...text].length; n > 0 && widthOf(cut, weight) > width; n--) cut = `${[...text].slice(0, n - 1).join("").trimEnd()}…`;
  return cut;
}

interface Letter {
  element: HTMLElement;
  text: string;
  /** Its left edge, its width, and what it gains at its heaviest, in the size of the text */
  at: number;
  wide: number;
  more: number;
  weight: Spring;
  /** How far the letters before it push it, and how far it is from its line */
  pushed: number;
  rise: number;
}

export interface Look {
  /** Weights of the letters, far from the pointer and under it */
  thin?: number;
  thick?: number;
  /** Space between them, in their size */
  tight?: number;
  /** Grows on both sides */
  centred?: boolean;
  /** How much of the accent colour they take under the pointer */
  tinted?: number;
}

export class Letters {
  readonly element = make("span", "ows-home-letters");
  readonly letters: Letter[] = [];
  /** Width of the whole, in its size */
  width = 0;
  private still = true;
  private readonly look: Required<Look>;

  constructor(readonly text: string, look: Look = {}) {
    this.look = { thin: 300, thick: 580, tight: -0.02, centred: false, tinted: 0, ...look };
    const { thin, thick, tight } = this.look;
    this.element.setAttribute("aria-hidden", "true");
    let before = "";
    [...text].forEach((letter, i) => {
      before += letter;
      const wide = widthOf(letter, thin), at = widthOf(before, thin) - wide + i * tight;
      this.width = at + wide;
      if (letter === " ") return;
      const element = make("span", "ows-home-letter", this.element);
      element.textContent = letter;
      this.letters.push({ element, text: letter, at, wide, more: widthOf(letter, thick) - wide, weight: new Spring(0, 110, 17), pushed: 0, rise: 0 });
    });
    this.draw();
  }

  /** All its letters as heavy as they get, at once. */
  heavy() {
    for (const { weight } of this.letters) weight.set(1);
    this.still = false;
    this.step(0, 0, 1, Infinity);
  }

  /** `at`: where the pointer is along the text, in its size; `force`: 0 when it is far; `reach`: how far it is felt. */
  step(dt: number, at: number, force: number, reach = 0.9) {
    if (!force && this.still) return;
    let more = 0, moving = 0;
    for (const letter of this.letters) {
      const away = (letter.at + letter.wide / 2 - at) / reach;
      letter.weight.goal = force * Math.exp(-away * away);
      letter.weight.step(dt);
      more += letter.more * letter.weight.value;
      moving = Math.max(moving, Math.abs(letter.weight.value), Math.abs(letter.weight.speed) * 0.05);
    }
    this.still = !force && moving < 0.002;
    let pushed = this.look.centred ? -more / 2 : 0;
    for (const letter of this.letters) {
      letter.pushed = pushed;
      pushed += letter.more * letter.weight.value;
    }
  }

  draw(lift = 0.04) {
    const { still } = this, { thin, thick, tinted } = this.look;
    for (const { element, at, weight, pushed, rise } of this.letters) {
      const k = still ? 0 : weight.value;
      // while it moves, a letter slides between two points of the screen
      put(element, "will-change", still ? "" : "transform");
      put(element, "font-weight", String(Math.round(mix(thin, thick, clamp(k, 0, 1.1)) / FINEST) * FINEST));
      put(element, "transform", `translate(${(at + (still ? 0 : pushed)).toFixed(3)}em, ${(rise - k * lift).toFixed(3)}em)`);
      if (!tinted) continue;
      const share = Math.round(clamp(k, 0, 1) * tinted * 100);
      put(element, "color", share ? `color-mix(in srgb, var(--ows-home-glow) ${share}%, var(--mantine-color-text))` : "");
    }
  }
}

/** From how far the letters of a name come, in their size, and the time between two of them, in seconds */
const FAR = 1.12, BEAT = 0.024;

export class Name {
  readonly element: HTMLElement;
  readonly word: Letters;
  /** Gone by the top: it can be taken away */
  gone = false;
  private readonly rises: { glide: Glide; goal: number; wait: number }[];
  private place: 1 | 0 | -1 = 1;
  private moving = true;

  constructor(text: string, parent: HTMLElement) {
    // under the pointer, its letters are as heavy as those of a title (theme.ts), where they go
    this.word = new Letters(text, { thick: 600 });
    this.element = make("div", "ows-home-name", parent);
    this.element.append(this.word.element);
    this.element.style.width = `${(this.word.width + 0.4).toFixed(3)}em`;
    this.rises = this.word.letters.map(() => ({ glide: new Glide(FAR, 8.5), goal: FAR, wait: 0 }));
    this.word.letters.forEach((letter) => { letter.rise = FAR; });
  }

  /** 0: on its line; -1: gone by the top. */
  go(place: 0 | -1, delay = 0) {
    if (place === this.place) return;
    const below = this.place === 1 || this.rises.every(({ glide }) => glide.value < -FAR * 0.98);
    this.place = place;
    this.gone = false;
    this.rises.forEach((rise, i) => {
      if (!place && below) rise.glide.set(FAR);
      rise.goal = place * FAR;
      rise.wait = delay + i * (place ? BEAT * 0.55 : BEAT);
      rise.glide.pace = place ? 11 : 8.5;
    });
  }

  /** On its line, or nearly. */
  get there() { return this.place === 0 && this.rises.every(({ glide }) => Math.abs(glide.value) < 0.15); }

  /** On its line at once. */
  set() {
    this.place = 0;
    this.gone = false;
    for (const rise of this.rises) {
      rise.glide.set(0);
      rise.goal = rise.wait = 0;
    }
    this.step(0);
  }

  step(dt: number) {
    let farthest = 0;
    this.rises.forEach((rise, i) => {
      rise.wait -= dt;
      if (rise.wait <= 0) rise.glide.goal = rise.goal;
      this.word.letters[i].rise = rise.glide.step(dt);
      farthest = Math.max(farthest, Math.abs(rise.glide.value));
    });
    this.moving = farthest > 0.002;
    this.gone = this.place < 0 && this.rises.every(({ glide }) => glide.value < -FAR * 0.98);
  }

  draw() {
    this.word.draw();
    this.element.toggleAttribute("data-rolling", this.moving);
    this.rises.forEach(({ glide }, i) => put(this.word.letters[i].element, "opacity", this.moving ? (1 - smoothstep(0.35, 0.95, Math.abs(glide.value) / FAR)).toFixed(3) : ""));
  }
}
