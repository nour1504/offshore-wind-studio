/**
 * The projects page, drawn as one scene: a word, and behind it the glass bars of the background, which
 * are the projects once the eye is closer. Its whole state is a few numbers from 0 to 1 (`k`): going from
 * one place to the other makes them slide, whatever they were doing. It is also what every other page
 * has behind its head: the same glass, that goes on from one page to the next. It is kept as long as the
 * application is open, and draws only while it is seen.
 */
import type { FarmPlan } from "../../api/types";
import {
  atImage,
  atSlowImage,
  clamp,
  covered,
  holdStill,
  isStill,
  mix,
  prefersReducedMotion,
  smoothstep,
  watchVisible,
} from "../../motion";
import { lands, nameLeft } from "../../nameFlight";
import { isDark, onScheme } from "../../theme";
import { Air } from "./air";
import { Backdrop } from "./backdrop";
import { Ball, BallKind } from "./ball";
import { Blades, CLOSER } from "./blades";
import type { Pose } from "./block";
import { Card, rgb, UNIT } from "./card";
import { make, put, type Undo } from "./dom";
import { Fields } from "./fields";
import { Grains } from "./grains";
import { Laid } from "./laid";
import { FONT } from "./letters";
import { approach, bothEnds, type Curve, DIAGONAL, linear } from "./numbers";
import { Rail } from "./rail";
import { Sea } from "./sea";
import type { Pointer, Project, Stage, Words } from "./stage";
import { Waiting } from "./waiting";
import { Word } from "./word";

type At = Stage["at"];
type Name = keyof Stage["k"];

/** The eye leaves softly, and settles at length before the blades. */
const towards: Curve = (t) => {
  const s = clamp(t, 0, 1) ** 0.82;
  return s * s * s * (s * (6 * s - 15) + 10);
};
/** The block goes to its place on the page of its project, and comes back the same way: it leaves softly and lands at length. */
const travels: Curve = (t) => {
  const s = clamp(t, 0, 1) ** 0.72;
  return s * s * s * (s * (6 * s - 15) + 10);
};
/** How long it takes to go and to come back, in seconds, and when the page of the project comes, on its way */
const OPENS = 0.92,
  CLOSES = 0.92,
  COMES = 0.34;
/** How long the glass takes to go behind the head of a page, or to come back from it, in seconds */
const PASSES = 0.95;
/** Two pages follow one another when the second one comes so soon after the first, in ms */
const SOON = 250;

/** For each way: where each number goes, in how long, after how long, and how */
const WAYS: Record<At, [name: Name, goal: number, seconds: number, after: number, curve: Curve][]> = {
  blades: [
    ["zoom", 1, 1.6, 0.16, towards],
    ["names", 1, 0.9, 1.2, linear],
  ],
  home: [
    ["names", 0, 0.35, 0, linear],
    ["zoom", 0, 1.6, 0.22, towards],
  ],
};

/**
 * What a graphics card, then the processor in its place, is asked for: the screen's points drawn at most, and for one
 * pixel of the page; and the time from which an image, on average, is too long, in ms
 */
const CARD = { most: 3.6e6, finest: 1.5, late: 24 },
  PROCESSOR = { most: 1.3e6, finest: 1, late: 42 };
/** How long the page waits for an answer before it shows that a project is on its way, in seconds */
const PATIENCE = 0.25;

/** Where the block stands on the page of its project: the middle of its place and its size, in pixels of the page */
export interface Stand {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Tween {
  name: Name | null;
  since: number;
  seconds: number;
  curve: Curve;
  run: (v: number) => void;
}

/** What the page around it needs to know */
export interface Seen {
  at: At;
  /** The project that the pane shows, or will show */
  project: Project | null;
  /** What is being imported */
  coming: string | null;
}

interface Host {
  /** Where it is drawn, and the page around */
  frame: HTMLElement;
  page: HTMLElement;
  /** What is over it and goes as a project opens: the head of the page, its actions */
  over: readonly HTMLElement[];
  /** The project whose pages were just left */
  from: string | null;
  /** The opening hides the page: it is all there, in its place, when it is uncovered */
  hidden: boolean;
  /** A project is chosen: its page may be made ready, and its name goes there */
  choose: (project: Project, name: HTMLElement | null) => void;
  /** Its pane has the whole page, which is plain: its page comes */
  open: (project: Project) => void;
  /** Another scene has to take over: the graphics card was lost and is there again, or refuses (`draw` false) */
  renew: (draw: boolean) => void;
}

export class Scene implements Stage {
  readonly root = make("div", "ows-home-scene");
  readonly layer: HTMLElement;
  readonly backdrop: Backdrop;
  readonly grains: Grains;
  readonly sea: Sea;
  readonly fields: Fields;
  width = 0;
  height = 0;
  fine = 1;
  head = 84;
  time = 0;
  life = 1;
  calm = prefersReducedMotion();
  at: At = "home";
  readonly k = { zoom: 0, names: 0, opened: 0, there: 1 };
  readonly pointer: Pointer = {
    x: 0,
    y: 0,
    softX: 0,
    softY: 0,
    inside: false,
    touch: false,
    elsewhere: false,
    still: 99,
  };
  busy = false;
  opening = false;
  held: { block: boolean; dx: number } | null = null;
  hand = false;
  /** Where the block goes when its project opens */
  stands: Pose | null = null;
  /** The scene goes from one page to the other without stopping */
  passing = false;
  /** It is behind the head of a page */
  standing = false;
  /** The project whose block stands there */
  private owner: string | null = null;
  private showing: object | null = null;
  /** Where it ends on that page, in pixels: for a block, then as it is now, how soft its end is, and whether it is in its place */
  private under = 540;
  private foot = 540;
  private soft = 90;
  private ended = true;
  /** When it was last taken from a page */
  private left = -1e4;

  private readonly card: Card;
  private readonly asks: typeof CARD;
  private readonly air: Air;
  private readonly word: Word;
  private readonly blades: Blades;
  private readonly rails: Rail;
  private readonly waiting: Waiting;
  private readonly help: Ball;

  private host: Host | null = null;
  private undo: Undo[] = [];
  /** The projects, null as long as they are not known; those that wait for the end of an import */
  private projects: readonly Project[] | null = null;
  private tweens: Tween[] = [];
  private last = { x: 0, y: 0 };
  /** Its programs are made and each kind of drawing has been done once */
  private made = false;
  private arrived = false;
  private seen = false;
  /** Drops the next image; null while it is stopped */
  private drop: Undo | null = null;
  private eye = 0;
  private pointed = false;
  private helpShare = 0;
  private turn = false;
  private quality = 1;
  /** How it keeps its pace: the time of the last image, the one between two images of the screen, and what it tried */
  private pace = {
    before: 0,
    period: 16.7,
    slow: false,
    turn: 0,
    late: 0,
    seen: 0,
    tried: null as { quality: number; late: number } | null,
    over: false,
  };
  private state: Seen = { at: "home", project: null, coming: null };
  private coming: string | null = null;
  /** The project to open, as long as the pane does not show it */
  private asked: string | null = null;
  /** Forgets that the ball is about to come */
  private starts: Undo | null = null;
  private readonly listeners = new Set<() => void>();

  /** `draw`: whether it asks the graphics card for anything; `preferred`: the project that its pane shows first. */
  constructor(
    public words: Words,
    load: (id: string) => Promise<FarmPlan[]>,
    draw: boolean,
    preferred: string | null,
  ) {
    const card = (this.card = (draw ? Card.open() : null) ?? Card.blank());
    this.asks = card.software ? PROCESSOR : CARD;
    this.layer = make("div", "ows-home-layer", this.root);
    const laid = new Laid(card),
      kind = new BallKind(card, laid);
    this.backdrop = new Backdrop(card);
    this.air = new Air(card);
    this.grains = new Grains(card, this.air);
    this.sea = new Sea(card, laid);
    this.fields = new Fields(this.sea, load);
    this.word = new Word(this, () => this.go("blades"));
    this.blades = new Blades(this);
    this.blades.preferred = preferred;
    this.waiting = new Waiting(this, kind);
    this.help = new Ball(this, kind, UNIT.help, 0, card.software);
    this.rails = new Rail(this, this.blades, this.root);
  }

  /* ---- what the page asks ---- */

  /** False where the browser draws nothing: the page shows its words on a plain background. */
  get draws() {
    return !this.card.blank;
  }
  get rail() {
    return this.rails.on;
  }
  get empty() {
    return this.projects?.length === 0 && !this.busy;
  }
  /** Where the page puts the actions of the project */
  get actions() {
    return this.blades.under;
  }
  /** The help of the page is asked for: its ball opens. */
  helped() {
    this.help.open();
    this.wake();
  }

  subscribe = (listener: () => void): Undo => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  snapshot = (): Seen => this.state;
  private tell() {
    const { at, coming, blades } = this,
      project = at === "blades" ? (blades.list[blades.current]?.project ?? null) : null,
      { state } = this;
    if (state.at === at && state.coming === coming && state.project === project) return;
    this.state = { at, coming, project };
    this.listeners.forEach((listener) => listener());
  }
  chosen() {
    const { blades, asked } = this;
    if (asked !== null && blades.list[blades.current]?.project.id !== asked) {
      this.asked = null;
      this.opening = false;
    }
    this.rails.changed();
    this.tell();
  }

  attach(host: Host) {
    this.standing = this.passing = false;
    this.host = host;
    this.calm = prefersReducedMotion();
    host.frame.append(this.root);
    this.fields.refresh();
    if (this.time > 3600) this.time = 0;
    this.enter(host);
    this.look();
    this.resize(true);
    this.receive();
    this.listen(host);
    if (!this.made) void this.prepare(host);
  }
  /** Where the page opens: on the project that comes, on the one just left, or on its word. */
  private enter({ from, hidden, frame }: Host) {
    const { zoom, opened, there } = this.k,
      soon = this.soon;
    // the glass was there already, behind the page that has left: it is moved, it does not come again
    if (from !== null || soon) frame.getAnimations().forEach((animation) => animation.finish());
    if (this.coming !== null) {
      this.settle("blades");
      this.build(this.coming);
    } else if (from !== null) {
      this.blades.preferred = from;
      this.settle("blades");
      if (this.calm) return;
      // the pane that has the whole page closes on its blade, then the names of the others are written
      Object.assign(this.k, { opened: 1, names: 0, there: soon ? there : 1 });
      this.to("opened", 0, CLOSES, 0, travels);
      this.to("names", 1, 0.6, 0.45, linear);
      if (this.k.there > 0.5) return;
      // its block was not on the page that was left: it comes in the pane
      this.stands = null;
      this.to("there", 1, 0.55, 0.2);
    } else if (hidden || this.arrived) {
      this.settle("home");
      if (hidden) return;
      this.word.come(soon ? 0.45 : 0.2);
      if (!soon) return;
      Object.assign(this.k, { zoom, opened });
      this.to("zoom", 0, PASSES, 0, travels);
      this.to("opened", 0, PASSES, 0, travels);
    }
  }
  /** It was on another page just before, and moves on from there. */
  private get soon() {
    return this.made && !this.calm && performance.now() - this.left < SOON;
  }

  /** The name of the project just left comes back from the title of its page, to where the pane shows it. */
  private receive() {
    if (!nameLeft()) return;
    if (!this.made || this.at !== "blades") return lands(null);
    this.step(0);
    this.draw(0);
    lands(this.blades.receive());
  }

  detach() {
    this.undo.splice(0).forEach((run) => run());
    // it has been seen: moved to another page, it does not come again
    this.root.removeAttribute("data-first");
    this.host = null;
    this.left = performance.now();
    // the page of the project takes the scene as it is, on its way
    if (this.passing) return;
    this.stop();
    this.waiting.clear();
    this.tweens.splice(0).forEach(({ name, run }) => {
      if (name) run(1);
    });
    this.opening = this.pointed = false;
    this.asked = null;
    this.held = null;
    this.pointer.inside = false;
    this.root.remove();
  }

  /** Where the block will stand, measured on the page that comes. */
  aim(place: Stand | null) {
    if (!place) return;
    const { x, y, width, height } = place,
      unit = Math.min(width / 14.8, height / 9.3);
    this.under = y + height / 2 + 74;
    this.stands = { x, y: y - unit * 1.35, unit, turn: 0.72, tilt: 0.47 };
    this.wake();
  }

  /** Behind the head of a page, where it stays as the pages change. */
  stand(frame: HTMLElement, renew: (draw: boolean) => void) {
    const going = this.passing;
    this.calm = prefersReducedMotion();
    const { soon } = this;
    this.passing = this.opening = false;
    this.standing = true;
    this.host = {
      frame,
      page: frame,
      over: [],
      from: null,
      hidden: false,
      choose: () => undefined,
      open: () => undefined,
      renew,
    };
    frame.append(this.root);
    this.fields.refresh();
    if (!going) this.rest(soon);
    this.look();
    this.resize(true);
    if (!going && !soon) this.end(Infinity);
    const { undo, pointer: p } = this,
      page = frame.parentElement!,
      sizes = new ResizeObserver(() => this.resize());
    sizes.observe(frame);
    const move = (event: PointerEvent) => {
      const box = frame.getBoundingClientRect();
      Object.assign(p, {
        x: event.clientX - box.left,
        y: event.clientY - box.top,
        inside: true,
        touch: event.pointerType === "touch",
        elsewhere: false,
        still: 0,
      });
      if (this.owner !== null) this.wake();
    };
    page.addEventListener("pointermove", move);
    undo.push(
      () => sizes.disconnect(),
      () => page.removeEventListener("pointermove", move),
      onScheme(this.recolour),
    );
    const scrolls = () => holdStill(160),
      front = () => this.wake();
    window.addEventListener("scroll", scrolls, { passive: true });
    window.addEventListener("focus", front);
    undo.push(
      () => window.removeEventListener("scroll", scrolls),
      () => window.removeEventListener("focus", front),
    );
    // scrolled up to its foot, it is out of sight
    undo.push(
      watchVisible(
        frame,
        (visible) => {
          this.seen = visible;
          if (visible) this.wake();
          else this.stop();
        },
        "-45% 0px 0px",
      ),
    );
    this.seen = !covered() && document.visibilityState === "visible";
    if (!this.made) void this.prepare(this.host);
    this.wake();
  }

  /** The block of a project comes in the head of its page, at this place; the undo takes it away. */
  show(id: string, place: Stand | null): Undo {
    const { k, blades } = this,
      token = (this.showing = {}),
      same = blades.chosen === id && this.owner !== null;
    this.aim(place);
    if (this.owner === null && blades.chosen === id && blades.shown && k.there > 0.5)
      this.owner = id; // it has just come from its pane
    else if (!same) {
      const comes = () => {
        this.owner = id;
        this.bring();
        this.to("there", 1, 0.62, 0.06);
      };
      if (this.owner !== null && k.there > 0.02 && this.made) {
        this.to("there", 0, 0.2, 0, linear);
        this.later(0.2, comes);
      } else comes();
    }
    this.wake();
    return () =>
      queueMicrotask(() => {
        // the page of the projects has it now, or that of another project
        if (!this.standing || this.showing !== token) return;
        this.owner = this.showing = null;
        this.to("there", 0, 0.26, 0, linear);
        this.wake();
      });
  }
  /** The block is the one of the project of the page, its turbines up. */
  private bring() {
    const { blades, sea } = this;
    blades.preferred = this.owner;
    blades.start();
    blades.risen();
    sea.facts.clear();
  }

  /** The glass as it is behind the head of a page: at once, or on its way there. */
  private rest(soon = false) {
    const {
      at,
      k: { zoom, opened },
    } = this;
    this.settle("blades");
    if (this.owner !== null) this.bring();
    this.sea.facts.clear();
    Object.assign(this.k, { zoom: 1, names: 0, opened: 1, there: this.owner === null ? 0 : 1 });
    if (!soon) return;
    if (at === "home") this.blades.unfold();
    Object.assign(this.k, { zoom, opened });
    this.to("zoom", 1, PASSES, 0, travels);
    this.to("opened", 1, PASSES, 0, travels);
  }
  /** Where the glass ends on a page: under the block, or a little under the head. */
  private end(dt: number) {
    const block = !this.standing || this.owner !== null,
      page = clamp(this.height * 0.52, 400, 760);
    const foot = block ? this.under : page,
      soft = block ? 90 : page * 0.84;
    this.foot = approach(this.foot, foot, 4.6, dt);
    this.soft = approach(this.soft, soft, 4.6, dt);
    this.ended = Math.max(Math.abs(foot - this.foot), Math.abs(soft - this.soft)) < 0.5;
  }

  /** Its words in the language of the interface. */
  speak(words: Words) {
    this.words = words;
    if (!this.made) return;
    this.word.speak();
    this.blades.speak();
    this.rails.speak();
    this.redraw();
  }

  /** The projects as they are now. */
  update(projects: readonly Project[]) {
    this.projects = [...projects].sort(
      (a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) || a.id.localeCompare(b.id),
    );
    if (this.made && !this.busy) this.list(null);
  }
  private list(fresh: string | null) {
    const { blades, projects } = this;
    if (!projects) return;
    const before = blades.list.length;
    blades.update(projects, fresh);
    this.arrange();
    // on the page of a project that the list has just learned (a new one), its block takes the place of the other
    if (this.standing) {
      if (
        this.owner !== null &&
        (!before || blades.chosen !== this.owner) &&
        blades.list.some(({ project }) => project.id === this.owner)
      )
        this.bring();
    } else if (!before && blades.list.length && this.at === "blades" && fresh === null) blades.pass(true, 0.3);
    this.chosen();
    this.redraw();
  }

  /** From the word to the blades, or back. */
  go(at: At) {
    if (at === this.at || this.opening || (this.busy && at === "home")) return;
    this.rails.empty();
    this.at = at;
    this.blades.hand.leave();
    for (const [name, goal, seconds, after, curve] of WAYS[at])
      if (!(this.busy && name === "names")) this.to(name, goal, seconds, after, curve);
    this.word.wanted = at === "home";
    this.word.wait = 0.5;
    this.blades.pass(at === "blades" && !this.busy);
    this.tell();
    this.wake();
  }
  /** There at once. */
  private settle(at: At) {
    this.rails.empty();
    this.tweens = [];
    this.at = at;
    Object.assign(this.k, { zoom: at === "blades" ? 1 : 0, names: at === "blades" ? 1 : 0, opened: 0, there: 1 });
    this.arrived = true;
    this.word.set(at === "home");
    if (at === "blades") this.blades.start();
    else this.blades.close();
    this.tell();
  }

  /** The chosen project is opened, as soon as the pane shows it; until then nothing else answers. */
  open() {
    const { blades } = this,
      chosen = blades.list[blades.current];
    if (this.at !== "blades" || this.opening || this.busy || !this.host || !chosen) return;
    this.opening = true;
    this.asked = chosen.project.id;
    this.leave();
    this.wake();
  }
  /** The eye goes on into the pane, which takes the whole page and clears; then the page of the project comes. */
  private leave() {
    const {
      host,
      blades: { ready, shown },
    } = this;
    if (this.asked === null || !host || !shown || !ready) return;
    const { project, name } = shown;
    this.asked = null;
    if (this.calm) {
      // the page comes over this one, which stays as it is
      host.choose(project, null);
      this.later(0.05, () => host.open(project));
      return;
    }
    host.choose(project, name?.element ?? null);
    this.sea.facts.say(["", "", ""]);
    this.to("opened", 1, OPENS, 0, travels);
    this.to("names", 0, 0.22, 0, linear);
    this.later(COMES, () => {
      this.passing = true;
      host.open(project);
    });
  }

  /** A project is on its way, from this file. A file refused at once moves nothing. */
  importing(name: string) {
    this.busy = true;
    this.coming = name;
    this.starts = this.later(PATIENCE, () => {
      this.starts = null;
      this.build(name);
    });
    this.tell();
    this.wake();
  }
  /** The blades keep quiet, and the ball is built. */
  private build(name: string) {
    this.rails.empty();
    this.blades.show(-1);
    this.to("names", 0, 0.35);
    this.waiting.begin(name);
    if (this.at === "home") this.go("blades");
    this.wake();
  }
  /** It is there (its id), or could not be: resolves once the ball is whole. */
  imported(id: string | null): Promise<void> {
    const { starts, coming } = this,
      there = id !== null;
    this.starts = null;
    starts?.();
    if (starts && there && this.host && !this.standing && coming !== null) this.build(coming);
    return new Promise((done) => {
      const over = () => {
        this.busy = false;
        this.coming = null;
        if (there) {
          this.blades.preferred = id;
          this.fields.refresh();
        }
        this.list(id);
        if (this.at === "blades" && this.host && !this.standing && !(starts && !there)) {
          // when nothing came of it on the way, the rest of the way comes first
          const rest = (1 - this.k.zoom) * 1.2;
          if (there && this.blades.current >= 0) this.waiting.leave(() => this.blades.place);
          else this.blades.pass(true, 0.2 + rest);
          this.to("names", 1, 0.9, 0.15 + rest);
        }
        this.tell();
        done();
      };
      this.waiting.answer(there, over);
      this.wake();
    });
  }

  /* ---- time ---- */

  /** Makes a number slide to its goal, wherever it is. */
  private to(name: Name, goal: number, seconds: number, after = 0, curve: Curve = bothEnds) {
    let from: number | null = null;
    this.tweens = this.tweens.filter((tween) => tween.name !== name);
    this.tween(name, seconds, after, curve, (v) => {
      from ??= this.k[name];
      this.k[name] = mix(from, goal, v);
    });
  }
  private tween(name: Name | null, seconds: number, after: number, curve: Curve, run: (v: number) => void): Tween {
    const quick = this.calm ? 0.02 : 1,
      tween: Tween = { name, since: -after * quick, seconds: seconds * quick, curve, run };
    this.tweens.push(tween);
    return tween;
  }
  later(after: number, run: () => void): Undo {
    const tween = this.tween(null, 0, after, linear, run);
    return () => {
      this.tweens = this.tweens.filter((other) => other !== tween);
    };
  }

  /** The first arrival: the wind brings the word. */
  private arrive() {
    this.arrived = true;
    this.wake();
    this.word.come(0.55);
  }

  /** Every number one step further. */
  private step(dt: number) {
    const { pointer: p, k, backdrop, blades, last } = this;
    this.time += dt * this.rate * this.life;
    p.still += dt;
    if (dt > 0) {
      if (p.inside && !this.calm) this.air.stroke(last.x, last.y, p.x, p.y, dt);
      this.last = { x: p.x, y: p.y };
      p.softX = approach(p.softX, p.x, 9, dt);
      p.softY = approach(p.softY, p.y, 9, dt);
      this.air.step(dt);
    }
    for (const tween of [...this.tweens]) {
      tween.since += dt;
      if (tween.since < 0 || !this.tweens.includes(tween)) continue;
      const v = tween.seconds > 0 ? clamp(tween.since / tween.seconds, 0, 1) : 1;
      if (v >= 1) this.tweens = this.tweens.filter((other) => other !== tween);
      tween.run(tween.curve(v));
    }
    this.hand = false;
    backdrop.zoom = CLOSER ** k.zoom;
    this.eye = 1 - 1 / backdrop.zoom;
    this.word.step(dt);
    this.sea.step(dt * this.life);
    blades.step(dt);
    this.leave();
    this.end(dt * this.rate);
    this.waiting.step(dt);
    this.helpShare = approach(this.helpShare, this.help.r > 1 ? 1 : 0, 4, dt);
    if (this.helpShare > 0) this.help.step(dt);
  }

  /** One image: what is drawn aside first, then the page, then its words. */
  private draw(dt: number) {
    const {
        card,
        backdrop,
        grains,
        sea,
        blades,
        waiting,
        help,
        fine,
        eye,
        time,
        k: { opened },
      } = this,
      { gl, canvas } = card;
    const look = blades.visible ? blades.look(dt) : null;
    // when the processor draws, each has its turn: the gas and its glass, then the block; or the gas, then its glass.
    // Behind a block in its page, the gas has one image out of two all the same
    const { software } = card,
      one = !(software || (look && this.standing)) || (this.turn = !this.turn),
      other = !software || !one;
    // behind the head of a page, the glass goes down to its foot only; once in its place, nothing is left under it
    const band = opened > 0 ? smoothstep(0.1, 1, opened) : 0,
      low = mix(this.height * 1.25, this.foot, band),
      soft = mix(this.height * 0.2, this.soft, band),
      end = this.standing && this.ended && band > 0.999 ? Math.ceil(low) : this.height;
    backdrop.cut = Math.min(1, low / this.height);
    backdrop.prepare(time, one);
    if (look) sea.prepare(look.shown, look.pose, fine, other);
    waiting.prepare();
    if (this.helpShare > 0.003) help.prepare();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    backdrop.draw(look ? one : other);
    if (!this.standing) grains.drawWord(time, this.word.grains(eye));
    if (look) sea.draw(look.pose, fine, look.share);
    waiting.draw();
    // the head of the page goes before the page of the project comes
    const head = 1 - smoothstep(0, 0.3, opened);
    help.draw(this.helpShare * head);
    if (band > 0) backdrop.foot(low, soft, end);
    // the browser puts together, at each image, what is shown of the page: no more than needed
    put(this.root, "height", end < this.height ? `${end}px` : "");
    for (const element of this.host?.over ?? []) put(element, "opacity", opened > 0 ? head.toFixed(3) : "");
    this.word.write(eye);
    blades.write(dt);
    waiting.write();
    this.rails.write(dt);
    if (this.hand === this.pointed || !this.host) return;
    this.pointed = this.hand;
    this.host.page.style.cursor = this.hand ? "pointer" : "";
  }
  private redraw() {
    if (!this.made || !this.host) return;
    this.draw(0);
    // the other half of what the processor draws
    if (this.card.software) this.draw(0);
  }

  private frame = (now: number) => {
    if (this.host && !this.arrived) this.arrive();
    const { pace, rests, standing } = this,
      apart = now - pace.before,
      unhurried = standing && this.card.software,
      settled = standing && !this.tweens.length,
      alone = settled && !this.k.there,
      quiet = alone || (settled && this.pointer.still > 1),
      still = standing && isStill();
    // as many images as the screen shows, up to 90 a second; beyond, one out of two or more
    if (!pace.slow && apart > 2 && apart < 60) pace.period += (Math.min(apart, pace.period * 1.5) - pace.period) * 0.08;
    pace.before = now;
    // behind a page, the glass alone or a block that no pointer goes over hardly moves, and the processor has better to
    // do: fewer are enough
    pace.slow = quiet || unhurried;
    this.drop = pace.slow ? atSlowImage(this.frame) : atImage(this.frame);
    pace.turn = pace.slow ? 0 : (pace.turn + 1) % Math.max(1, Math.round(1000 / pace.period / 62));
    this.since += apart;
    if (pace.turn) return;
    const dt = clamp(this.since / 1000, 0.001, 0.05);
    if (!quiet) this.watch(this.since);
    this.since = 0;
    // something moves over it: the gas waits, and nothing is drawn unless a block is there; then it goes on softly
    this.life = approach(this.life, rests && this.awake <= 0 ? 0 : 1, 2.4, dt);
    this.rate = still ? 0 : approach(this.rate, 1, 2.4, dt);
    if (still && alone) return;
    this.step(dt);
    this.draw(dt);
    // it stops once all is in its place and the pointer has nothing more to move
    this.awake -= dt;
    if (
      rests &&
      this.life < 0.05 &&
      this.ended &&
      !this.tweens.length &&
      !this.busy &&
      (this.pointer.still > 1.5 || (alone && unhurried))
    )
      this.stop();
  };
  private since = 0;
  /** How fast what is behind a page goes on, from 0 (something moves over it) to 1 */
  private rate = 1;
  /** How long it goes on by itself, in seconds */
  private awake = 0;
  /** It rests with reduced motion and, behind a page, when the processor draws it or another window is in front. */
  private get rests() {
    return this.calm || (this.standing && (this.card.software || !document.hasFocus()));
  }

  /** Too slow for this computer: fewer points, as long as it helps. */
  private watch(took: number) {
    const { pace } = this;
    if (pace.over || took > 200) return;
    pace.late += (took - pace.late) * 0.04;
    if (++pace.seen < 90) return;
    pace.seen = 0;
    const { tried } = pace;
    if (tried) {
      pace.tried = null;
      if (pace.late > tried.late * 0.92) {
        // it was no use: the time goes elsewhere
        this.quality = tried.quality;
        pace.over = true;
        this.resize(true);
        return;
      }
    }
    if (pace.late <= this.asks.late) return;
    if (this.quality <= 0.55) {
      pace.over = true;
      return;
    }
    pace.tried = { quality: this.quality, late: pace.late };
    this.quality *= 0.8;
    this.resize(true);
  }

  /** It moves again, or goes on. */
  private wake() {
    this.awake = this.standing && this.card.software ? 0 : 3;
    if (this.drop || !this.made || !this.seen) return;
    this.pace.before = performance.now();
    this.since = 0;
    this.drop = atImage(this.frame);
  }
  private stop() {
    this.drop?.();
    this.drop = null;
  }

  /** Its programs are compiled out of the page's way, then each kind of drawing is done once: what the card makes the first time stops the page. */
  private async prepare(host: Host) {
    const { card } = this;
    try {
      await Promise.all([280, 500, 550].map((weight) => document.fonts.load(`${weight} 40px ${FONT}`))).catch(
        () => undefined,
      );
      while (!card.ready()) await new Promise((done) => window.setTimeout(done, 16));
    } catch (error) {
      console.error(error);
      host.renew(false);
      return;
    }
    if (this.host !== host && !this.host) return;
    this.made = true;
    this.word.speak();
    this.rails.speak();
    this.resize(true);
    if (this.projects) this.list(null);
    this.rehearse();
    if (this.standing) {
      this.rest();
      this.end(Infinity);
    } else if (this.at === "blades" && this.host) this.enter(this.host);
    this.redraw();
    this.root.prepend(card.canvas);
    this.root.toggleAttribute("data-first", true);
    this.wake();
  }
  /** Draws the word's grains, a block and a ball once, out of the page: its canvas is not there yet. */
  private rehearse() {
    const {
        card: { gl, canvas },
        k,
        sea,
        waiting,
        word,
        help,
      } = this,
      kept = { ...k },
      pose = { x: this.width / 2, y: this.height / 2, unit: 20, turn: 0.72, tilt: 0.47 };
    const field = sea.field({
      turbines: new Float32Array([0, 0, 0, 0]),
      size: 1,
      farms: [
        {
          name: "",
          count: 1,
          middle: [0, 0],
          border: [
            [1, 1, 1, 1],
            [-1, 1, -1, 1],
            [0, -1, 0, -1],
          ],
        },
      ],
    });
    word.set(true);
    this.step(0);
    this.backdrop.pane[2] = 1;
    this.backdrop.prepare(this.time, true);
    sea.facts.say(["0", "0", "0"]);
    for (let i = 0; i < 60; i++) sea.facts.step(0.05);
    sea.prepare([[field, 1]], pose, this.fine, true);
    waiting.ball.prepare();
    help.prepare();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    this.backdrop.draw(true);
    this.backdrop.foot(this.height, 90, this.height);
    this.grains.drawWord(0, { ...word.grains(0), gone: 0.5 });
    sea.draw(pose, this.fine, 1);
    help.draw(1);
    waiting.ball.draw(1);
    // the page waits here for the card, which would otherwise make it wait at its first image
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    field.drop();
    sea.facts.say(["", "", ""]);
    for (let i = 0; i < 60; i++) sea.facts.step(0.05);
    Object.assign(k, kept);
    word.set(this.at === "home" && this.arrived);
  }

  /* ---- the page ---- */

  /** The colours of the page: light or dark. */
  private look() {
    const dark = isDark(),
      style = getComputedStyle(this.host?.frame ?? document.documentElement);
    const ink = style.getPropertyValue("--mantine-color-text").trim() || "#193126",
      glow = style.getPropertyValue("--ows-home-glow").trim() || "#17663b";
    this.backdrop.page = rgb(style.getPropertyValue("--ows-canvas").trim() || "#ffffff");
    this.backdrop.dark = this.grains.dark = this.sea.dark = this.help.dark = this.waiting.ball.dark = dark;
    this.sea.facts.ink = rgb(ink);
    this.rails.colours = { ink, chosen: glow };
    this.help.again();
  }
  /** Drawn again in the same instant: the page keeps a picture of its old colours meanwhile. */
  private readonly recolour = () => {
    this.look();
    this.redraw();
  };

  /** The size of the page has changed, or the number of points it draws; `always`: or it may be another page. */
  private resize(always = false) {
    const {
      host,
      card: { canvas },
      asks: { most, finest },
    } = this;
    if (!host) return;
    const width = Math.max(320, host.frame.clientWidth),
      height = Math.max(240, host.frame.clientHeight);
    const fine = Math.min(
      Math.min(window.devicePixelRatio || 1, finest) * this.quality,
      Math.sqrt(most / (width * height)),
    );
    if (!always && width === this.width && height === this.height && fine === this.fine) return;
    this.width = width;
    this.height = height;
    this.fine = fine;
    if (!this.made) return;
    const size = `${width} ${height} ${fine}`;
    // back on the page as it was, all its images are there: made again, they would make the first ones wait
    if (size !== this.sized) {
      this.sized = size;
      canvas.width = Math.round(width * fine);
      canvas.height = Math.round(height * fine);
      for (const part of [this.backdrop, this.grains]) part.size(width, height, fine);
      this.air.size(width, height);
      this.word.size();
      this.waiting.place();
    }
    this.arrange();
    this.redraw();
  }
  /** What its images were made for */
  private sized = "";
  /** The blades and the rail share the page; the head of the page keeps its place. */
  private arrange() {
    const {
      host,
      blades,
      rails: rail,
      help,
      grains: { clear },
    } = this;
    if (!host || !this.width) return;
    blades.size();
    if (rail.on !== blades.slides) {
      rail.on = blades.slides;
      blades.size();
    }
    rail.size();
    rail.changed();
    const { page, frame } = host,
      room = 8;
    /** Where an element of the head is, whatever it is playing */
    const place = (element: HTMLElement | null): [x: number, y: number, width: number, height: number] | null => {
      if (!element?.offsetWidth) return null;
      let x = -frame.offsetLeft,
        y = -frame.offsetTop;
      for (
        let node: HTMLElement | null = element;
        node && node !== page;
        node = node.offsetParent as HTMLElement | null
      ) {
        x += node.offsetLeft;
        y += node.offsetTop;
      }
      return [x, y, element.offsetWidth, element.offsetHeight];
    };
    const art = place(page.querySelector(".ows-emblem-art"));
    if (art) {
      help.x = art[0] + art[2] / 2;
      help.y = art[1] + art[3] / 2;
    }
    help.r = art && this.draws ? art[2] * 0.39 : 0;
    help.room = help.r ? (frame.offsetWidth - help.x) / help.r - 1.24 : 1;
    help.again();
    this.head = 84;
    [".ows-emblem-word", ".ows-page-head h1"].forEach((name, i) => {
      const at = place(page.querySelector(name));
      if (at) this.head = Math.max(this.head, at[1] + at[3] + 6);
      clear.set(
        at ? [at[0] + at[2] / 2, at[1] + at[3] / 2, at[2] / 2 + room * 2, at[3] / 2 + room] : [0, 0, 0, 0],
        i * 4,
      );
    });
  }

  private listen({ frame, page, renew }: Host) {
    const { undo, pointer: p, blades } = this;
    const on = <K extends keyof HTMLElementEventMap>(
      target: HTMLElement,
      name: K,
      run: (event: HTMLElementEventMap[K]) => void,
      options?: AddEventListenerOptions,
    ) => {
      target.addEventListener(name, run, options);
      undo.push(() => target.removeEventListener(name, run, options));
    };
    const over = (event: Event) =>
      Boolean(
        (event.target as Element).closest?.(
          ".ows-page-head button, .ows-help-card, .ows-home-rail, .ows-home-dock, .ows-home-under",
        ),
      );
    let box = frame.getBoundingClientRect();
    const at = (event: MouseEvent): [number, number] => [event.clientX - box.left, event.clientY - box.top];
    /** What the pointer holds: where it took it, how far it went, how fast */
    let grip: {
      x: number;
      y: number;
      px: number;
      py: number;
      far: number;
      drawn: number;
      speed: number;
      time: number;
      block: boolean;
    } | null = null;

    on(page, "pointermove", (event) => {
      const [x, y] = at(event);
      p.touch = event.pointerType === "touch";
      if (!p.inside) {
        this.last = { x, y };
        p.softX = x;
        p.softY = y;
      }
      Object.assign(p, { x, y, inside: !p.touch || grip !== null, elsewhere: over(event), still: 0 });
      this.wake();
      if (!grip) return;
      const dx = x - grip.px,
        dy = y - grip.py,
        time = performance.now(),
        along = (dx - dy) * DIAGONAL;
      Object.assign(grip, {
        px: x,
        py: y,
        far: Math.max(grip.far, Math.hypot(x - grip.x, y - grip.y)),
        speed: mix(grip.speed, (along / Math.max(8, time - grip.time)) * 1000, 0.35),
        time,
      });
      if (grip.far <= 7 || this.at !== "blades" || this.opening) return;
      this.held ??= { block: grip.block, dx: 0 };
      if (grip.block) this.held.dx += dx;
      else {
        // the band of blades is drawn
        grip.drawn += along;
        const pitch = blades.breadth,
          n = Math.trunc(grip.drawn / pitch);
        if (!n) return;
        grip.drawn -= n * pitch;
        blades.turn(-n);
      }
    });
    on(page, "pointerleave", () => {
      p.inside = false;
    });
    on(page, "pointerdown", (event) => {
      if (event.button || this.busy || over(event) || (event.target as Element).closest(".ows-home-word, button"))
        return;
      const [x, y] = at(event);
      Object.assign(p, { x, y, still: 0 });
      grip = {
        x,
        y,
        px: x,
        py: y,
        far: 0,
        drawn: 0,
        speed: 0,
        time: performance.now(),
        block: event.pointerType === "mouse" && blades.hand.over,
      };
      try {
        page.setPointerCapture(event.pointerId);
      } catch {
        // the finger has already left
      }
    });
    const release = (event: PointerEvent) => {
      const was = grip,
        { held } = this;
      grip = this.held = null;
      if (!was) return;
      if (event.pointerType === "touch") p.inside = false;
      if (event.type !== "pointerup" || this.at !== "blades" || this.opening) return;
      const [x, y] = at(event);
      if (was.far <= 7) blades.click(x, y, event.pointerType === "touch");
      else if (held && !held.block && Math.abs(was.speed) > 500)
        blades.turn(-Math.sign(was.speed) * Math.min(12, Math.round((Math.abs(was.speed) * 0.14) / blades.breadth)));
      this.wake();
    };
    on(page, "pointerup", release);
    on(page, "pointercancel", release);

    let sum = 0,
      before = 0,
      pause = 0;
    on(
      page,
      "wheel",
      (event) => {
        if (event.ctrlKey || (event.target as Element).closest?.(".ows-help-card")) return;
        event.preventDefault();
        if (this.opening || this.busy) return;
        const v =
            (Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX) *
            (event.deltaMode === 1 ? 34 : event.deltaMode === 2 ? 400 : 1),
          now = performance.now();
        if (now < pause) return;
        if (now - before > 260) sum = 0;
        before = now;
        this.wake();
        if (this.at === "home") {
          sum += v;
          if (sum <= 50) return;
          sum = 0;
          pause = now + 1500;
          this.go("blades");
        } else if (Math.abs(v) >= 70) {
          // a notch of a wheel is a blade; a touch pad goes as far as the fingers
          sum = 0;
          blades.turn(Math.sign(v) * Math.max(1, Math.round(Math.abs(v) / 120)));
        } else {
          sum += v;
          const n = Math.trunc(sum / 46);
          if (!n) return;
          sum -= n * 46;
          blades.turn(n);
        }
      },
      { passive: false },
    );

    const key = (event: KeyboardEvent) => {
      const target = event.target as Element;
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.defaultPrevented ||
        this.busy ||
        this.opening ||
        covered()
      )
        return;
      if (
        target.closest?.("input, textarea, select, [role=menu], [role=listbox], [role=dialog]") ||
        page.querySelector(".ows-emblem[data-open]")
      )
        return;
      const by = (
        {
          ArrowRight: 1,
          ArrowDown: 1,
          ArrowLeft: -1,
          ArrowUp: -1,
          PageDown: 8,
          PageUp: -8,
          End: 1e6,
          Home: -1e6,
        } as Record<string, number | undefined>
      )[event.key];
      if (by) {
        event.preventDefault();
        if (this.at === "blades") blades.turn(by);
        else if (by > 0) this.go("blades");
      } else if (this.at !== "blades") return;
      else if (event.key === "Escape") {
        if (!this.rails.empty()) this.go("home");
      } else if (event.key === "Enter") {
        if (!target.closest?.("button, a")) this.open();
      } else if (event.key.length === 1 && event.key.trim() && this.rail) {
        // a letter typed goes to the search field
        this.rails.element.hidden = false;
        this.rails.input.focus();
      }
      this.wake();
    };
    window.addEventListener("keydown", key);
    undo.push(() => window.removeEventListener("keydown", key));

    const sizes = new ResizeObserver(() => {
      box = frame.getBoundingClientRect();
      this.resize();
    });
    sizes.observe(frame);
    const moved = () => {
      box = frame.getBoundingClientRect();
    };
    window.addEventListener("scroll", moved, { passive: true, capture: true });
    // a graphics card may be lost (its driver starts again) and come back: until then the page keeps its plain background
    const { canvas } = this.card,
      gone = (event: Event) => {
        event.preventDefault();
        this.stop();
        this.made = false;
        canvas.remove();
      },
      back = () => renew(true);
    canvas.addEventListener("webglcontextlost", gone);
    canvas.addEventListener("webglcontextrestored", back);
    undo.push(
      () => sizes.disconnect(),
      () => window.removeEventListener("scroll", moved, { capture: true }),
      onScheme(this.recolour),
    );
    undo.push(
      () => canvas.removeEventListener("webglcontextlost", gone),
      () => canvas.removeEventListener("webglcontextrestored", back),
    );
    undo.push(
      watchVisible(frame, (visible) => {
        this.seen = visible;
        if (visible) this.wake();
        else this.stop();
      }),
    );
    this.seen = !covered() && document.visibilityState === "visible";
    this.wake();
  }

  /** Gives everything back to the browser: another scene takes over. */
  dispose() {
    if (this.host) this.detach();
    this.card.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
