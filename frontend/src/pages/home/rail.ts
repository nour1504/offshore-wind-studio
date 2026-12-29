/**
 * Under a long list: a rail with one tick for each project. It shows where one is; a click or a drag
 * on it goes further, and a name typed in its field keeps only the blades that hold it.
 */
import { clamp } from "../../motion";
import type { Blades } from "./blades";
import { make, put, show } from "./dom";
import { approach } from "./numbers";
import type { Stage } from "./stage";

const HIGH = 46;
const LENS =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/></svg>';

interface Tick {
  long: number;
  ink: number;
}

export class Rail {
  readonly element: HTMLElement;
  readonly input: HTMLInputElement;
  /** The list is too long for the page */
  on = false;
  /** Its colours: a tick, the one of the chosen project */
  colours = { ink: "#000", chosen: "#000" };
  private readonly ticks: HTMLElement;
  private readonly sheet: HTMLCanvasElement;
  private readonly bubble: HTMLElement;
  private readonly count: HTMLElement;
  private readonly marks = new Map<string, Tick>();
  private share = 0;
  private wide = 1;
  /** Where the pointer is on it, and how much the bubble shows */
  private at: number | null = null;
  private told = 0;
  private drawn = "";

  constructor(
    private readonly stage: Stage,
    private readonly blades: Blades,
    parent: HTMLElement,
  ) {
    const element = (this.element = make("div", "ows-home-rail", parent));
    element.hidden = true;
    const label = make("label", "ows-home-search", element);
    label.innerHTML = LENS;
    const input = (this.input = make("input", "", label));
    Object.assign(input, { type: "text", autocomplete: "off", spellcheck: false });
    const ticks = (this.ticks = make("div", "ows-home-ticks", element));
    ticks.setAttribute("role", "slider");
    ticks.tabIndex = 0;
    this.sheet = make("canvas", "", ticks);
    this.sheet.setAttribute("aria-hidden", "true");
    this.bubble = make("span", "ows-home-bubble", ticks);
    this.bubble.setAttribute("aria-hidden", "true");
    this.count = make("span", "ows-home-count", element);

    input.oninput = () => blades.search(input.value);
    input.onkeydown = (event) => {
      event.stopPropagation();
      const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (event.key === "Escape") {
        this.empty();
        input.blur();
      } else if (event.key === "Enter") {
        input.blur();
        stage.open();
      } else if (by) {
        event.preventDefault();
        blades.turn(by);
      }
    };
    let held = false;
    const reach = (event: PointerEvent) => {
      this.at = clamp(event.clientX - ticks.getBoundingClientRect().left, 0, this.wide - 0.01);
      return this.rank(this.at);
    };
    const go = (event: PointerEvent) => {
      const blade = blades.kept[reach(event)];
      if (blade) blades.show(blades.list.indexOf(blade), true);
    };
    ticks.onpointermove = (event) => {
      if (held) go(event);
      else if (event.pointerType !== "touch") reach(event);
    };
    ticks.onpointerleave = () => {
      if (!held) this.at = null;
    };
    ticks.onpointerdown = (event) => {
      event.preventDefault();
      held = true;
      ticks.setPointerCapture(event.pointerId);
      go(event);
    };
    ticks.onpointerup = ticks.onpointercancel = (event) => {
      held = false;
      if (event.pointerType === "touch") this.at = null;
    };
  }

  /** The place in the list of a point of the rail. */
  private rank(x: number): number {
    const n = this.blades.kept.length;
    return clamp(Math.floor((x / this.wide) * n), 0, Math.max(0, n - 1));
  }

  /** Every project is kept again; false when they all were. */
  empty(): boolean {
    if (!this.input.value) return false;
    this.input.value = "";
    this.blades.search("");
    return true;
  }

  speak() {
    const { search, searchLabel, projects } = this.stage.words;
    this.input.placeholder = search;
    this.input.setAttribute("aria-label", searchLabel);
    this.ticks.setAttribute("aria-label", projects);
    this.changed();
  }

  size() {
    const { width: w, fine } = this.stage,
      n = this.blades.list.length,
      dots = Math.max(fine, 1.5);
    this.wide = Math.round(Math.min(n * 13, w < 620 ? w - 144 : w * 0.44, 620));
    this.sheet.width = Math.round(this.wide * dots);
    this.sheet.height = Math.round(HIGH * dots);
    this.sheet.style.width = this.ticks.style.width = `${this.wide}px`;
    this.sheet.getContext("2d")?.scale(dots, dots);
    this.drawn = "";
  }

  /** The list, or the chosen project, is another one. */
  changed() {
    const { blades, ticks, count } = this,
      n = blades.kept.length,
      chosen = blades.list[blades.current],
      rank = chosen?.rank ?? -1;
    count.textContent = "";
    if (n) {
      make("b", "", count).textContent = rank < 0 ? "–" : String(rank + 1);
      count.append(` / ${n}`);
    } else count.textContent = this.stage.words.none;
    ticks.setAttribute("aria-valuemin", "1");
    ticks.setAttribute("aria-valuemax", String(Math.max(1, n)));
    ticks.setAttribute("aria-valuenow", String(Math.max(1, rank + 1)));
    ticks.setAttribute("aria-valuetext", chosen?.project.name ?? this.stage.words.none);
  }

  write(dt: number) {
    const { stage, blades, element, wide, at, marks } = this,
      shown = blades.kept,
      n = shown.length;
    this.share = approach(
      this.share,
      this.on && stage.at === "blades" && stage.k.names > 0.3 && !stage.opening && !stage.busy ? 1 : 0,
      7,
      dt,
    );
    const visible = this.share > 0.01;
    show(element, visible);
    if (!visible) return;
    put(element, "opacity", this.share.toFixed(3));
    put(element, "transform", `translate(-50%, ${((1 - this.share) * 14).toFixed(1)}px)`);
    const step = wide / Math.max(1, n),
      thick = Math.min(2.2, step * 0.42),
      chosen = blades.list[blades.current],
      lines: [x: number, half: number, ink: number, mine: boolean][] = [];
    shown.forEach((blade, i) => {
      const x = (i + 0.5) * step,
        near = at === null ? 0 : Math.exp(-(((x - at) / Math.max(22, step * 1.6)) ** 2)),
        mine = blade === chosen;
      let mark = marks.get(blade.project.id);
      if (!mark) marks.set(blade.project.id, (mark = { long: 9, ink: 0 }));
      mark.long = approach(mark.long, Math.min(26, 9 + 13 * near + (mine ? 13 : 0)), 14, dt);
      mark.ink = approach(mark.ink, mine ? 1 : blade.away ? 0.26 : 0.62, 10, dt);
      lines.push([x, mark.long * 0.3535, Math.min(1, mark.ink + near * 0.5), mine]);
    });
    // drawn again only when something moves
    const look = `${this.colours.ink} ${lines.map(([, half, ink, mine]) => `${half.toFixed(1)} ${ink.toFixed(2)} ${mine ? 1 : 0}`).join()}`;
    const g = this.sheet.getContext("2d");
    if (g && look !== this.drawn) {
      this.drawn = look;
      g.clearRect(0, 0, wide, HIGH);
      g.lineCap = "round";
      for (const [x, half, ink, mine] of lines) {
        g.globalAlpha = ink;
        g.strokeStyle = mine ? this.colours.chosen : this.colours.ink;
        g.lineWidth = mine ? thick + 0.8 : thick;
        g.beginPath();
        g.moveTo(x - half, HIGH / 2 - half);
        g.lineTo(x + half, HIGH / 2 + half);
        g.stroke();
      }
    }
    const pointed = at === null ? -1 : this.rank(at),
      blade = shown[pointed];
    if (blade) {
      if (this.bubble.textContent !== blade.project.name) this.bubble.textContent = blade.project.name;
      put(this.bubble, "transform", `translate(${((pointed + 0.5) * step).toFixed(1)}px, 0) translate(-50%, 0)`);
    }
    this.told = approach(this.told, blade ? 1 : 0, 12, dt);
    put(this.bubble, "opacity", this.told.toFixed(2));
  }
}
