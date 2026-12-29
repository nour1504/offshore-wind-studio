/**
 * The blades: the glass bars of the backdrop seen closer, one for each project. A pane of the same
 * glass, flat and clear in its middle, slides over them. It settles on the chosen blade, and there the
 * project changes where it is: one block of sea, one large name.
 */
import { clamp, mix, smoothstep } from "../../motion";
import type { Pose } from "./block";
import { make, put, show } from "./dom";
import { Hand } from "./hand";
import { cutTo, Letters, Name, widthOf } from "./letters";
import { approach, DIAGONAL, Glide } from "./numbers";
import type { Shown } from "./sea";
import type { Project, Stage } from "./stage";

/** How much closer the bars are than on the first page, and how many cross the height of that page */
export const CLOSER = 1.45;
const BARS = 13;
/** How lively each thing moves: the edge of the pane that leads, the one that follows, the blades, the pane that opens */
const LEADS = 7.2,
  FOLLOWS = 5,
  BLADES = 5.4,
  OPENS = 4.8;
/** What the page keeps free over the pane, and under it with the rail or without */
const HEAD = 96,
  RAIL = 92,
  FOOT = 40;
/** The longest name along a blade, in its size, and the smallest size of a large name, in pixels */
const LONGEST = 16,
  SMALLEST = 15;
/** Across the bars, in the units of the block: how far it goes on each side of its middle with what is written before it, and where that middle is */
const ASIDE = 7.4,
  MIDDLE = -0.54;
/** From one pixel along a bar to one down the page */
const ALONG = Math.SQRT2;

interface Blade {
  project: Project;
  /** Its name along the bar, and the date before it: moved as one, turned once */
  readonly button: HTMLButtonElement;
  readonly line: HTMLElement;
  readonly date: HTMLElement;
  word: Letters | null;
  /** Its large name, in the pane */
  name: Name | null;
  /** Its place among those that are kept (-1: put aside by the search), and the one where its name is written now */
  rank: number;
  written: number;
  kept: boolean;
  /** How much of its name is written, and how far its turbines are risen */
  ink: number;
  rise: number;
  /** Where it is across the bars, and its edges on the page */
  at: number;
  left: number;
  right: number;
  /** How much of it the pane leaves free */
  free: number;
  away: boolean;
  seen: boolean;
  focused: boolean;
}

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

export class Blades {
  readonly list: Blade[] = [];
  /** Those that the search keeps, in their order */
  kept: Blade[] = [];
  current = -1;
  /** The list does not fit in the page: it slides under the pane */
  slides = false;
  /** The project that the pane shows, and how much of its block is there */
  shown: Blade | null = null;
  block = 0;
  readonly hand: Hand;
  /** Where the actions of the project are, under its name */
  readonly under: HTMLElement;
  private leaving: Blade[] = [];
  /** The project to come back to */
  preferred: string | null = null;
  /** The place of the pane, and the last one it had in the list */
  private rank = 0;
  private last = 0;
  private readonly band = new Glide(0, BLADES);
  private readonly open = new Glide(0, OPENS);
  /** How late each edge of the pane is */
  private readonly lateLeft = new Glide(0, FOLLOWS);
  private readonly lateRight = new Glide(0, LEADS);
  private wanted: Blade | null = null;
  private wait = 0;
  private stale = 0;
  private changed = -9;
  private glow = 0;
  /** What the pointer does: how far it went, how fast, on which blade it is and since when */
  private walked = 0;
  private pace = 0;
  private aimed = -1;
  private since = 0;
  private from = { x: 0, y: 0 };
  private ahead = 0;
  private arrival: () => void = () => {};
  private query = "";
  /** Measures: a blade and the open pane across the bars; the unit of the block and the sizes of the texts, in pixels */
  private pitch = 60;
  private wide = 60;
  private unit = 20;
  private large = 32;
  private small = 21;
  /** From the middle of the page to the block of a pane in the middle, and from the block to its name: both on the axis of the pane */
  private axis = 0;
  private aside = 0;
  private longest = 0;
  private half = 0;
  private slope = 0;
  private lineAt = 0;
  private yBlock = 0;
  private yName = 0;
  private yUnder = 0;
  private rest: [number, number] = [0, 0];
  private scale = 1;
  private pose: Pose = { x: 0, y: 0, unit: 1, turn: 0, tilt: 0 };
  /** Where the middle of the pane is on the line of the block */
  private centre = 0;
  /** How much higher the block goes when it is turned, for what is written on the ground to stay off the name */
  private lift = 0;

  constructor(private readonly stage: Stage) {
    this.hand = new Hand(stage);
    this.under = make("div", "ows-home-under", stage.layer);
    this.under.hidden = true;
  }

  /* The pane: its two edges, and how far it pushes the blades on its right */
  private get push() {
    return (this.wide - this.pitch) * this.open.value;
  }
  private get left() {
    return this.band.value + this.rank * this.pitch + this.lateLeft.value;
  }
  private get right() {
    return this.band.value + (this.rank + 1) * this.pitch + this.push + this.lateRight.value;
  }

  /* ---- the list ---- */

  /** The projects as they are now. The glass does not move: names leave, others are written; a `fresh` one is shown. */
  update(projects: readonly Project[], fresh: string | null = null) {
    const { list, pitch, band, lateLeft, lateRight } = this,
      known = new Map(list.map((blade) => [blade.project.id, blade])),
      chosen: Blade | undefined = list[this.current];
    const same = projects.length === list.length && projects.every(({ id }, i) => id === list[i].project.id);
    const next = projects.map((project) => {
      const blade = known.get(project.id);
      known.delete(project.id);
      if (!blade) return this.make(project);
      this.rename(blade, project);
      return blade;
    });
    if (same) return;
    // the names are met in their order from the keyboard
    next.reduceRight<Blade | null>((after, blade) => {
      if (after && blade.written < 0) after.button.before(blade.button);
      return blade;
    }, null);
    for (const blade of known.values()) this.leaving.push(blade);
    const { left, right, rank: before } = this,
      at = band.value;
    list.splice(0, list.length, ...next);
    this.sort();
    for (const blade of list) if (blade.written < 0) blade.written = blade.rank;
    this.last = Math.max(
      0,
      list.findIndex(({ project }) => project.id === this.preferred),
    );
    if (chosen && !known.has(chosen.project.id)) {
      this.current = list.indexOf(chosen);
      if (chosen.kept) this.keepPlace(before);
    } else {
      // when the chosen one is gone, the one that takes its place is shown where it was
      const taker = chosen ? this.kept[Math.min(before, this.kept.length - 1)] : undefined;
      this.current = taker ? list.indexOf(taker) : -1;
      this.rank = taker?.rank ?? 0;
      this.open.goal = taker ? 1 : 0;
      this.settle();
      if (chosen) {
        lateLeft.shift(left - this.left);
        lateRight.shift(right - this.right);
      } else {
        band.set(band.goal);
        const off = (at - band.goal) / pitch;
        band.shift((off - Math.round(off)) * pitch);
      }
    }
    const i = fresh === null ? -1 : list.findIndex(({ project }) => project.id === fresh);
    if (i >= 0 && this.stage.at === "blades") this.show(i, this.slides);
    this.stage.chosen();
  }

  private make(project: Project): Blade {
    const { layer, words } = this.stage,
      button = make("button", "ows-blade", layer),
      line = make("span", "ows-blade-line", button),
      date = make("span", "ows-blade-date", line);
    button.type = "button";
    button.hidden = true;
    button.setAttribute("aria-label", project.name);
    date.textContent = words.month(project);
    date.setAttribute("aria-hidden", "true");
    put(line, "opacity", "0");
    const blade: Blade = {
      project,
      button,
      line,
      date,
      word: null,
      name: null,
      rank: 0,
      written: -1,
      kept: true,
      ink: 0,
      rise: 0,
      at: 0,
      left: 9e4,
      right: 9e4,
      free: 0,
      away: true,
      seen: false,
      focused: false,
    };
    button.onclick = () => {
      const i = this.list.indexOf(blade);
      if (i === this.current) this.stage.open();
      else this.show(i);
    };
    button.onfocus = () => {
      blade.focused = button.matches(":focus-visible");
      if (blade.focused) this.show(this.list.indexOf(blade));
    };
    button.onblur = () => {
      blade.focused = false;
    };
    return blade;
  }

  /** What is known of a project has changed. */
  private rename(blade: Blade, project: Project) {
    const { words } = this.stage,
      before = blade.project;
    blade.project = project;
    blade.date.textContent = words.month(project);
    if (before.name !== project.name) {
      blade.button.setAttribute("aria-label", project.name);
      blade.word?.element.remove();
      blade.word = null;
      blade.seen = false;
      if (blade.name) {
        blade.name.element.remove();
        blade.name = new Name(project.name, this.stage.layer);
        blade.name.go(0);
      }
    }
    if (blade === this.shown) this.tell(project);
  }
  private tell(project: Project) {
    if (this.stage.standing || this.stage.passing) return;
    const { words, sea } = this.stage;
    sea.facts.say([words.dates(project), words.numbers(project), words.state(project)]);
  }
  /** The words are in another language. */
  speak() {
    for (const { project, date } of this.list) date.textContent = this.stage.words.month(project);
    if (this.shown) this.tell(this.shown.project);
  }

  private sort() {
    const kept = plain(this.query);
    for (const blade of this.list) blade.kept = !kept || plain(blade.project.name).includes(kept);
    this.kept = this.list.filter((blade) => blade.kept);
    for (const blade of this.list) blade.rank = -1;
    this.kept.forEach((blade, rank) => {
      blade.rank = rank;
    });
  }

  /** The list goes on by `n` blades and nothing moves on the page: the glass is the same everywhere, only the names change. */
  private jump(n: number) {
    const by = n * this.pitch;
    this.band.shift(by);
    this.lateLeft.shift(-by);
    this.lateRight.shift(-by);
    for (const blade of this.list) blade.written -= n;
  }
  /** The chosen project has another rank: the pane stays where it is. */
  private keepPlace(before: number) {
    const { rank } = this.list[this.current],
      n = before - rank;
    this.rank = rank;
    this.last = this.current;
    if (n) {
      this.jump(n);
      this.lateLeft.shift(n * this.pitch);
      this.lateRight.shift(n * this.pitch);
    }
    this.settle(this.natural(rank));
  }

  /** Keeps only the blades whose name holds this text. */
  search(text: string) {
    this.query = text;
    this.sort();
    const chosen = this.list[this.current];
    if (chosen?.kept) this.keepPlace(this.rank);
    else this.show(this.kept.length ? this.list.indexOf(this.kept[0]) : -1, true);
    this.stage.chosen();
  }

  /* ---- the measures ---- */

  size() {
    const { stage } = this,
      { width: w, height: h, layer } = stage,
      foot = stage.rail ? RAIL : FOOT;
    const pitch = (this.pitch = (h / BARS) * CLOSER),
      tiny = clamp(h * 0.0175, 12.5, 19),
      margin = clamp(h * 0.034, 18, 48);
    const unit = (this.unit = Math.min(h * 0.0345, 52, (w - 20) / 14.6)),
      large = (this.large = Math.min(clamp(h * 0.071, 32, 96), w * 0.098));
    const small = (this.small = clamp(h * 0.0355, 21, 44));
    layer.style.setProperty("--ows-home-large", `${large.toFixed(1)}px`);
    layer.style.setProperty("--ows-home-small", `${small.toFixed(1)}px`);
    layer.style.setProperty("--ows-home-tiny", `${tiny.toFixed(1)}px`);
    const last = tiny * 1.5 + 14,
      total = unit * 9.5 + large * 1.28 + 14 + last,
      top = HEAD + Math.max(0, h - foot - HEAD - total) * 0.44;
    this.yBlock = top + unit * 3.3;
    this.yName = this.yBlock + unit * 6.2 + 10 + large * 0.66;
    this.yUnder = Math.round(this.yName + large * 0.62 + 10);
    // the line half-way between the two edges of the pane goes through the middle of the block, then through the middle of its name
    this.wide = 2 * (unit * ASIDE + margin);
    this.axis = this.yBlock - h / 2 - unit * MIDDLE * ALONG;
    this.aside = this.yName - h / 2 - this.axis;
    this.longest = (this.wide - 2 * margin) * ALONG - large * 0.75;
    this.half = unit * 7.2;
    this.settle();
    this.band.set(this.band.goal);
    this.lateLeft.set(0);
    this.lateRight.set(0);
    // the names start along one line, a little inclined so that the ones at the ends stay on the page
    const n = this.kept.length,
      end = clamp(((n - 1) * pitch + this.wide - pitch) / 2, pitch, (w / 2 + h * 0.25) * DIAGONAL),
      long = small * 5.6 * DIAGONAL,
      middle = h / 2 - long * 0.5;
    const a = Math.min(middle, (w + h) / 2 - 22 - long * 1.2 - end * ALONG),
      b = Math.max(middle, h / 2 - w / 2 + 84 + end * ALONG);
    this.slope = clamp((b - a) / 2 / end, 0, 0.5);
    this.lineAt = b - a > end ? middle : (a + b) / 2;
  }

  /** From where to where the middle of the pane may go for its block and the name of this blade to be whole on the page. */
  private room(blade: Blade | undefined): [first: number, final: number] {
    const {
        stage: { width: w },
        half,
        axis,
        aside,
      } = this,
      free = w / 2 - clamp(w * 0.045, 30, 90),
      name = blade ? Math.min(widthOf(blade.project.name, 300) * this.large, this.longest) / 2 : 0;
    const first = Math.max(half, name - aside) - free - axis,
      final = free - Math.max(half, name + aside) - axis,
      middle = (first + final) / 2;
    return [Math.min(first, middle) * DIAGONAL, Math.max(final, middle) * DIAGONAL];
  }
  /** The place of the pane that suits a rank of a long list: on the left at the beginning, on the right at the end. */
  private natural(rank: number) {
    const { kept } = this,
      n = kept.length,
      [first, final] = this.room(kept[rank]);
    return (
      clamp(mix(this.room(kept[0])[0], this.room(kept[n - 1])[1], n > 1 ? rank / (n - 1) : 0.5), first, final) -
      this.wide / 2
    );
  }
  /** Where the blades go so that the pane is whole on the page; `at`: the place wanted for its left edge. */
  private settle(at?: number) {
    const { pitch, wide, band, list, kept } = this,
      n = kept.length,
      chosen: Blade | undefined = list[this.current],
      rank = chosen?.rank ?? -1;
    this.slides = n > 1 && ((n - 1) * pitch) / 2 > Math.min(-this.room(kept[0])[0], this.room(kept[n - 1])[1]);
    if (!this.slides) band.goal = rank < 0 ? (-n * pitch) / 2 : -((n - 1) * pitch + wide) / 2;
    else if (rank < 0) {
      const last = Math.max(0, list[Math.min(this.last, list.length - 1)]?.rank ?? 0);
      band.goal = this.natural(last) + (wide - pitch) / 2 - last * pitch;
    } else {
      const [first, final] = this.room(chosen);
      band.goal = clamp(at ?? band.goal + rank * pitch, first - wide / 2, final - wide / 2) - rank * pitch;
    }
  }

  /* ---- what the pointer and the keys do ---- */

  /** The pane goes to a blade; -1: it closes. `slide`: the blades slide under the pane, which keeps its place. */
  show(i: number, slide = false) {
    const { list, pitch, band, open, lateLeft, lateRight } = this,
      before = this.current;
    if (i === before) return;
    const goal = band.goal,
      left = this.left,
      right = this.right,
      from = this.rank,
      place = before >= 0 ? goal + from * pitch : null;
    this.current = i;
    if (i < 0) {
      open.goal = 0;
      this.settle();
      this.stage.chosen();
      return;
    }
    this.last = i;
    this.preferred = list[i].project.id;
    const rank = (this.rank = list[i].rank),
      far = Math.abs(rank - from),
      alone = open.value < 0.02 && before < 0;
    let sliding: boolean;
    open.goal = 1;
    if (slide && this.slides) {
      const suits = this.natural(rank);
      this.settle(place === null ? suits : mix(place, suits, clamp(0.24 + far * 0.06, 0, 1)));
      sliding = true;
    } else {
      // the first one opens on both sides at once
      this.settle(before < 0 ? goal + rank * pitch - (this.wide - pitch) / 2 : undefined);
      sliding = Math.abs(band.goal - goal) > pitch * 0.6 && this.slides && before >= 0;
    }
    if (alone) {
      lateLeft.set(0);
      lateRight.set(0);
    } else {
      // nothing jumps: the pane leaves from where it is
      lateLeft.shift(left - this.left);
      lateRight.shift(right - this.right);
    }
    // the edge on the side of the move leads, the other follows; when the blades slide, the pane stays
    lateLeft.pace = sliding ? BLADES : rank < from ? LEADS : FOLLOWS;
    lateRight.pace = sliding ? BLADES : rank < from ? FOLLOWS : LEADS;
    if (sliding) this.walked = 0;
    // from far away: a few blades go by, and the names are written again
    const away = band.goal - band.value;
    if (Math.abs(away) > 9 * pitch) this.jump(Math.round((Math.abs(away) - 5 * pitch) / pitch) * Math.sign(away));
    this.stage.chosen();
  }

  /** `by` blades further. */
  turn(by: number) {
    const n = this.kept.length;
    if (!n) return;
    const from =
      this.current < 0
        ? clamp(this.list[this.last]?.rank ?? 0, 0, n - 1) - Math.sign(by)
        : this.list[this.current].rank;
    this.show(this.list.indexOf(this.kept[clamp(from + by, 0, n - 1)]), true);
  }

  /** The blade under a point of the page: its place in the list. */
  private below(px: number, py: number): number {
    const { stage, pitch, band } = this,
      s = ((px - stage.width / 2 - py + stage.height / 2) * DIAGONAL) / this.scale,
      left = this.left;
    if (s >= left && s < this.right)
      return this.open.value > 0.3 ? this.current : this.list.indexOf(this.kept[this.rank]);
    const blade = this.kept[Math.floor((s - band.value - (s < left ? 0 : this.push)) / pitch)];
    return blade ? this.list.indexOf(blade) : -1;
  }
  /** The pane goes to the blade that is clicked, and its project opens; a finger, which chooses nothing on its way, opens it the second time. */
  click(x: number, y: number, finger: boolean) {
    const { current } = this,
      i = this.below(x, y);
    if (i < 0) return;
    this.show(i);
    if (i === current || !finger) this.stage.open();
  }
  /** The pane shows the project that is chosen, its name written. */
  get ready(): boolean {
    const { shown } = this;
    return (
      shown !== null &&
      shown === this.list[this.current] &&
      this.block > 0.5 &&
      (this.stage.calm || shown.name?.there === true)
    );
  }

  /** The page of the blades comes, `after` seconds, or goes. */
  pass(come: boolean, after = 0.95) {
    const { stage } = this;
    this.arrival();
    if (!come) {
      this.show(-1);
      return;
    }
    this.arrival = stage.later(stage.calm ? 0.6 : after, () => {
      if (stage.at !== "blades" || this.current >= 0 || !this.list.length) return;
      const { pointer: p } = stage,
        i = p.inside && !p.touch ? this.below(p.x, p.y) : -1;
      this.show(i >= 0 ? i : Math.min(this.last, this.list.length - 1));
      this.walked = 0;
    });
  }
  /** The page opens on the preferred project, its pane already there. */
  start() {
    const { list, preferred } = this,
      wanted = list.findIndex(({ project }) => project.id === preferred);
    if (!list.length) return;
    this.arrival();
    this.show(wanted < 0 ? Math.min(this.last, list.length - 1) : wanted, true);
    const blade = list[this.current];
    this.settled(blade);
    this.block = 1;
    // its name is written again
    blade.name?.element.remove();
    blade.name = this.shown = null;
  }
  /** The project whose pane is open */
  get chosen(): string | null {
    return this.list[this.current]?.project.id ?? null;
  }
  /** The turbines of the chosen project are up already. */
  risen() {
    const blade = this.list[this.current];
    if (!blade) return;
    this.shown = blade;
    blade.rise = 1;
  }
  /** The pane opens from nothing. */
  unfold() {
    this.open.set(0);
  }
  /** The page opens on its word: the pane is closed. */
  close() {
    this.arrival();
    this.show(-1);
    this.settled(null);
    this.block = 0;
  }
  /** All that moves is where it goes; only this project keeps what it shows. */
  private settled(kept: Blade | null) {
    for (const glide of [this.band, this.open, this.lateLeft, this.lateRight]) glide.set(glide.goal);
    for (const blade of this.list) {
      blade.written = blade.rank;
      blade.ink = blade.rank < 0 ? 0 : 1;
      if (blade === kept) continue;
      blade.rise = 0;
      blade.name?.element.remove();
      blade.name = null;
    }
    if (this.shown !== kept) this.shown = null;
  }

  /** The pointer brings the pane to the blade where it stops; those it only crosses take some light. */
  private choose(dt: number) {
    const { stage } = this,
      { pointer: p } = stage,
      far = Math.hypot(p.x - this.from.x, p.y - this.from.y);
    this.from = { x: p.x, y: p.y };
    const free =
      stage.at === "blades" &&
      !stage.standing &&
      stage.k.zoom > 0.97 &&
      this.open.value > 0.6 &&
      !stage.opening &&
      !stage.busy &&
      p.inside &&
      !p.touch &&
      !p.elsewhere &&
      !stage.held;
    if (far < 400) this.walked += far;
    if (dt > 0) this.pace = approach(this.pace, far / dt, 14, dt);
    const i = free ? this.below(p.x, p.y) : -1,
      other = i >= 0 && i !== this.current && this.walked > 5;
    this.glow = approach(this.glow, other ? 1 : 0, 9, dt);
    if (i >= 0) stage.hand = true;
    if (!other) {
      this.aimed = -1;
      return;
    }
    if (this.aimed !== i) {
      this.aimed = i;
      this.since = 0;
    }
    this.since += dt;
    if (this.since > mix(0.05, 0.15, clamp(this.pace / 1300, 0, 1))) this.show(i);
  }

  /* ---- each image ---- */

  step(dt: number) {
    const { stage, list, pitch, band, open } = this,
      { height: h, k, backdrop, pointer: p, grains } = stage,
      reach = backdrop.half,
      { opened } = k;
    this.choose(dt);
    const before = band.value;
    for (const glide of [band, open, this.lateLeft, this.lateRight]) glide.step(dt);
    // the gas, far behind, follows the blades from afar
    const drift = ((band.value - before) * 0.12 * DIAGONAL) / (h * backdrop.zoom);
    backdrop.pan[0] -= drift;
    backdrop.pan[1] -= drift;
    let { left, right, push } = this,
      start = band.value;
    this.rest = [left, right];
    if (opened > 0) {
      // the pane of an open project goes from the left edge to the far corner, where the last bars stay
      const a = mix(left, -reach * 1.1, opened) - left,
        b = mix(right, stage.width * 0.5 * DIAGONAL, opened) - right;
      left += a;
      right += b;
      start += a;
      push += b - a;
    }
    const scale = (this.scale = backdrop.zoom / CLOSER),
      pane = Math.max(clamp(open.value, 0, 1), opened);
    backdrop.bars.splice(0, 4, start, pitch, push, scale);
    backdrop.pane.splice(0, 4, left, right, pane, k.names);
    backdrop.line.splice(0, 2, h / 2 - this.lineAt - this.small * 2, h * 0.17);
    backdrop.light.splice(
      0,
      3,
      ((p.softX - stage.width / 2 - p.softY + h / 2) * DIAGONAL) / scale,
      this.glow,
      pitch * 0.8,
    );
    grains.pane.splice(0, 3, left * scale, right * scale, pane * 0.9);
    if (this.kept.length)
      grains.names.splice(0, 3, start * scale, (start + push + this.kept.length * pitch) * scale, k.names * 0.45);
    else grains.names.fill(0);
    // a blade is seen on the right of the pane, or on its left; under it, its name goes, and is written again once out
    const place = (blade: Blade, ink: boolean) => {
      const { written } = blade,
        over = clamp((start + push + (written + 1) * pitch - right) / pitch, 0, 1),
        under = clamp((left - start - written * pitch) / pitch, 0, 1);
      blade.at = start + written * pitch + (over > 0 ? push : 0);
      blade.left = blade.at * scale;
      blade.right = (blade.at + pitch) * scale;
      blade.away = blade.right < -reach || blade.left > reach;
      blade.free = Math.max(
        smoothstep(0.62, 0.98, Math.max(over, under)),
        written === this.rank ? 1 - smoothstep(0, 0.25, pane) : 0,
      );
      blade.ink = clamp(blade.ink + (ink && !blade.away && blade.free > 0.3 ? dt / 0.75 : -dt / 0.2), 0, 1);
    };
    for (const blade of list) {
      place(
        blade,
        blade.written === blade.rank &&
          blade !== this.shown &&
          blade !== list[this.current] &&
          k.names > 0.5 * clamp((blade.left + reach) / (2 * reach), 0, 1) + 0.02,
      );
      if (blade.written !== blade.rank && blade.rank >= 0 && (blade.ink <= 0 || blade.away)) blade.written = blade.rank;
    }
    for (const blade of this.leaving) place(blade, false);
    this.content(dt);
  }

  /** What the pane shows changes in one go, where it is, once the pointer rests: the name before leaves by the top while the new one rises. */
  private content(dt: number) {
    // behind the other pages, it shows no project
    if (this.stage.standing && !this.stage.k.there) return;
    const { stage, list, leaving } = this,
      { fields } = stage,
      wanted = stage.at === "blades" && this.current >= 0 && this.open.value > 0.74 ? list[this.current] : null;
    if (wanted !== this.wanted) {
      this.wanted = wanted;
      this.wait = stage.time - this.changed < 0.8 ? 0.24 : 0.08;
    }
    if (wanted === this.shown) this.stale = 0;
    else {
      this.stale += dt;
      if (this.pace < 260) this.wait -= dt;
    }
    if (this.shown && !wanted) {
      this.shown.name?.go(-1);
      this.shown = null;
    } else if (wanted && wanted !== this.shown && (!this.shown || this.wait <= 0 || this.stale > 0.7)) {
      this.shown?.name?.go(-1);
      this.shown = wanted;
      this.stale = 0;
      this.changed = stage.time;
      (wanted.name ??= new Name(wanted.project.name, stage.layer)).go(0, stage.k.opened > 0 ? 0.35 : 0.05);
      this.tell(wanted.project);
    }
    this.block = approach(this.block, wanted ? 1 : 0, wanted ? 5 : 9, dt);
    if (this.block < 0.004 && !wanted) this.block = 0;
    for (const blade of leaving.length ? [...list, ...leaving] : list) {
      if (blade === this.shown || blade.rise > 0) {
        const field = fields.of(blade.project.id);
        blade.rise = clamp(
          blade.rise + (blade === this.shown && this.block > 0.3 && field ? dt / 1.25 : -dt / 0.5),
          0,
          1,
        );
      }
      if (!blade.name) continue;
      blade.name.step(dt);
      if (!blade.name.gone || blade === this.shown) continue;
      blade.name.element.remove();
      blade.name = null;
    }
    this.leaving = leaving.filter((blade) => {
      if (blade.ink > 0 || blade.rise > 0 || blade.name) return true;
      blade.button.remove();
      if (!list.some(({ project }) => project.id === blade.project.id)) fields.forget(blade.project.id);
      return false;
    });
    // the farms of a blade are asked for before it is shown; when nothing moves, those of its neighbours, one at a time
    if (wanted) fields.of(wanted.project.id);
    if (
      !this.shown ||
      this.shown.rise < 1 ||
      Math.abs(this.band.goal - this.band.value) >= 1 ||
      stage.time <= this.ahead
    )
      return;
    this.ahead = stage.time + 0.25;
    for (const away of [1, -1, 2, -2, 3, -3]) {
      const next = this.kept[this.rank + away];
      if (!next || fields.has(next.project.id)) continue;
      fields.of(next.project.id);
      return;
    }
    fields.trim(new Set([this.shown.project.id]));
  }

  /** One blade across the bars, in pixels of the page */
  get breadth() {
    return this.pitch;
  }
  /** Where the block comes to rest */
  get place(): Pose {
    const left = this.band.goal + this.rank * this.pitch;
    return { x: this.middle(left, left + this.wide), y: this.yBlock, unit: this.unit, turn: 0.72, tilt: 0.47 };
  }
  /** Where the middle of the block is, for a pane between these edges: it stays whole on the page. */
  private middle(left: number, right: number) {
    const { width: w } = this.stage,
      edge = Math.min(w / 2, this.half + 8);
    return clamp(w / 2 + this.axis + ((left + right) / 2) * ALONG, edge, w - edge);
  }
  /** The block of the pane is worth drawing. */
  get visible() {
    return this.block > 0.003 && this.stage.k.there > 0.003;
  }

  /** Where the block is now, turned by the pointer, and its farms: what the sea draws. */
  look(dt: number): { pose: Pose; shown: Shown[]; share: number } {
    const { stage, shown, block, scale } = this,
      {
        width: w,
        height: h,
        k: { opened, there },
        fields,
      } = stage,
      [left, right] = this.rest;
    const axis = this.middle(left, right),
      still = this.still * smoothstep(0.985, 1, clamp(this.open.value, 0, 1)) * (opened > 0 ? 0 : 1);
    this.centre = mix(axis, Math.round(axis), still);
    // it stands among the blades: the eye comes closer to all of them
    const pose = (this.pose = {
      x: w / 2 + (this.centre - w / 2) * scale,
      y: h / 2 + (this.yBlock - this.lift + (1 - block) * 16 - h / 2) * scale,
      unit: this.unit * mix(0.96, 1, block) * scale,
      turn: 0.72 + 0.05 * Math.sin(stage.time * 0.3),
      tilt: 0.47,
    });
    if (opened > 0 && stage.stands) {
      // it goes to its place on the page of its project; there, it turns a little with the pointer
      const { x, y, unit, turn, tilt } = stage.stands,
        lean = ((stage.pointer.softX || w / 2) / w - 0.5) * 0.16;
      pose.x = mix(pose.x, x, opened);
      pose.y = mix(pose.y, y, opened);
      pose.unit = mix(pose.unit, unit, opened);
      pose.turn = mix(pose.turn, turn + lean, opened);
      pose.tilt = mix(pose.tilt, tilt, opened);
    }
    // it comes and goes with its page
    pose.y += (1 - there) * 18;
    pose.unit *= mix(0.95, 1, there);
    const field = shown ? fields.of(shown.project.id) : null,
      touch = this.hand.aim(
        field,
        pose,
        dt,
        shown !== null && shown.rise > 0.8 && stage.at === "blades" && !stage.busy && !stage.opening,
      );
    if (scale === 1 && opened === 0)
      this.lift = approach(
        this.lift,
        Math.max(0, stage.sea.facts.lowest(pose) + this.lift - this.yName + this.large * 0.37 + this.unit * 0.45),
        9,
        dt,
      );
    const list: Shown[] = [];
    for (const blade of [...this.list, ...this.leaving]) {
      if (blade === shown || blade.rise <= 0.004) continue;
      const other = fields.of(blade.project.id);
      if (!other) continue;
      other.step(dt * stage.life, null);
      list.push([other, blade.rise]);
    }
    if (field && shown) {
      field.step(dt * stage.life, touch);
      list.push([field, shown.rise]);
    }
    return { pose, shown: list, share: smoothstep(0, 1, block) * smoothstep(0, 1, there) };
  }
  /** 1 when the pane rests, 0 when it moves */
  private get still() {
    return smoothstep(
      2,
      0,
      Math.abs(this.band.goal - this.band.value) + Math.abs(this.lateLeft.value) + Math.abs(this.lateRight.value),
    );
  }

  /** The names along the blades, then what the pane shows: written in the page. */
  write(dt: number) {
    const { stage, list, pitch, scale, small, centre, pose, shown } = this,
      { width: w, height: h, k, pointer: p, fine } = stage,
      still = this.still,
      foot = stage.rail ? RAIL : 26;
    const here = smoothstep(0, 0.7, k.names) * (1 - smoothstep(0, 0.3, k.opened)),
      ready = stage.at === "blades" && !stage.busy && !stage.standing,
      sharp = (v: number) => mix(v, Math.round(v * fine) / fine, still);
    for (const blade of this.leaving.length ? [...list, ...this.leaving] : list) {
      const { button, line, date } = blade,
        mine = blade === list[this.current],
        share = blade.free * here;
      if (blade.away || blade.ink <= 0 || share < 0.004) {
        // the chosen one keeps the focus, its name being the large one
        if (blade.seen) {
          blade.seen = false;
          put(line, "opacity", "0");
        }
        show(button, mine && stage.at === "blades" && !stage.standing);
        button.tabIndex = mine && ready ? 0 : -1;
        continue;
      }
      if (!blade.word) {
        blade.word = new Letters(cutTo(blade.project.name, 300, LONGEST));
        line.append(blade.word.element);
      }
      blade.seen = true;
      show(button, true);
      const { word, ink } = blade,
        long = word.width * small,
        s = blade.at + pitch / 2;
      const highest = Math.max(stage.head + 32, 34 - w / 2 + h / 2 - s * ALONG),
        lowest = Math.min(h - foot - long * DIAGONAL, w / 2 + h / 2 - 22 - long * DIAGONAL - s * ALONG);
      const y = Math.max(highest, Math.min(this.lineAt - this.slope * s, lowest)),
        room = smoothstep(-44, -6, lowest - highest),
        t = smoothstep(0, 1, ink);
      const x = w / 2 + (y - h / 2 + s * ALONG) * scale,
        yy = h / 2 + (y - h / 2) * scale,
        slip = (1 - t) * 26 * DIAGONAL,
        a = share * room * smoothstep(0, 0.3, ink);
      put(
        button,
        "transform",
        `translate(${sharp(x - slip).toFixed(2)}px, ${sharp(yy - slip).toFixed(2)}px)${scale < 0.9995 ? ` scale(${scale.toFixed(4)})` : ""}`,
      );
      put(line, "opacity", a.toFixed(3));
      button.tabIndex = ready && a > 0.5 ? 0 : -1;
      // the letters come one after the other, as if the name was written
      const { letters, width } = word;
      for (const letter of letters)
        put(
          letter.element,
          "opacity",
          ink < 1
            ? (1 - clamp(((letter.at + letter.wide / 2) / width - (t * 1.35 - 0.35)) / 0.35, 0, 1)).toFixed(3)
            : "",
        );
      const mx = p.x - x,
        my = p.y - yy,
        away = ((my - mx) * DIAGONAL) / small;
      const force =
        p.inside && !p.touch && ready && !p.elsewhere && Math.abs(away) < 2.6 ? Math.exp(-((away / 1.15) ** 2)) : 0;
      word.step(dt, ((mx + my) * DIAGONAL) / small, force < 0.02 ? 0 : force);
      word.draw();
      // the date before the name, when it does not reach the head of the page
      put(
        date,
        "opacity",
        smoothstep(110, 150, (y - Math.max(stage.head, 10 - w / 2 + h / 2 - s * ALONG)) * ALONG).toFixed(3),
      );
    }
    const { large } = this;
    for (const blade of this.leaving.length ? [...list, ...this.leaving] : list) {
      if (!blade.name) continue;
      put(blade.name.element, "opacity", stage.standing ? "0" : "");
      const { word, element } = blade.name,
        long = word.width * large,
        size = Math.min(1, Math.max(this.longest / long, SMALLEST / large), (w - 40) / long);
      const x = clamp(centre + this.aside - (long * size) / 2, 20, Math.max(20, w - 20 - long * size)),
        y = this.yName,
        away = (p.y - y) / large;
      const force =
        p.inside && !p.touch && blade === shown && ready && Math.abs(away) < 1.6 ? Math.exp(-((away / 1.1) ** 2)) : 0;
      // while it comes back from the title of its page, the pointer does not weigh on it
      if (element.dataset.flight === "on") word.step(dt, 0, 0);
      else word.step(dt, (p.x - x) / (large * size), force < 0.02 ? 0 : force);
      blade.name.draw();
      put(
        element,
        "transform",
        `translate(${sharp(x).toFixed(2)}px, ${sharp(y).toFixed(2)}px) scale(${size.toFixed(4)}) translate(-0.2em, -0.71em)`,
      );
      element.toggleAttribute("data-aimed", blade.focused && blade === shown);
    }
    const actions =
      shown && ready && !stage.opening ? smoothstep(0.5, 1, this.block) * (1 - smoothstep(0, 0.3, k.opened)) : 0;
    show(this.under, actions > 0);
    if (actions > 0) {
      put(this.under, "opacity", actions.toFixed(3));
      put(
        this.under,
        "transform",
        `translate(${sharp(clamp(centre + this.aside, 24, w - 24)).toFixed(2)}px, ${this.yUnder}px) translate(-50%, 0)`,
      );
    }
    if (this.visible)
      this.hand.name(
        shown ? stage.fields.of(shown.project.id) : null,
        pose,
        dt,
        shown ? smoothstep(0.85, 1, shown.rise) : 0,
      );
    else this.hand.leave();
  }

  /** Every name goes: the page is left, or its list is another one. */
  clear() {
    for (const { button, name } of [...this.list, ...this.leaving]) {
      button.remove();
      name?.element.remove();
    }
    this.hand.leave();
    this.under.remove();
  }

  /** The name of the shown project, on its line at once: the title of its page comes back there. */
  receive(): HTMLElement | null {
    const name = this.shown?.name;
    if (!name) return null;
    name.set();
    this.look(0);
    this.write(0);
    return name.element;
  }
}
