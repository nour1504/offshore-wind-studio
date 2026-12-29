/**
 * The large ball in the middle of the page: when there is no project yet, and while one is imported. Its
 * slices come one after the other; the last one waits for the project, then the ball goes where the
 * block of the project comes.
 */
import { clamp, mix, smoothstep } from "../../motion";
import { SLICES } from "../../ui/ball";
import { Ball, type BallKind } from "./ball";
import type { Pose } from "./block";
import { UNIT } from "./card";
import { make, put, show } from "./dom";
import { Letters } from "./letters";
import { approach, bothEnds } from "./numbers";
import type { Stage } from "./stage";

/** Time between two slices, then for the ball to go where the block comes, or to fade, in seconds */
const BEAT = 0.17,
  LEAVES = 0.8,
  FADES = 0.4;
/** Between two waves of the slices, while the project is long to come */
const PATIENT = 2.4;
/** A name longer than this is cut */
const LONGEST = 44;

interface Coming {
  /** Slices of the ball that was there already, still to go */
  before: boolean;
  since: number;
  filled: number;
  /** The project is there, or will not be; null as long as it is not known */
  answer: boolean | null;
  waved: number;
  over: () => void;
}

export class Waiting {
  /** How much of it shows */
  share = 0;
  readonly ball: Ball;
  private readonly element: HTMLElement;
  private readonly texts = new Map<string, Letters>();
  private text: Letters | null = null;
  private name = "";
  private coming: Coming | null = null;
  /** How far it is on its way out, null when it stays */
  private leaving: { since: number; to: (() => Pose) | null } | null = null;
  private x = 0;
  private y = 0;
  private r = 100;
  /** Size of its text, and where its line is */
  private size = 40;
  private line = 0;

  constructor(
    private readonly stage: Stage,
    private readonly kind: BallKind,
  ) {
    this.ball = new Ball(stage, kind, UNIT.ball, 1);
    this.element = make("div", "ows-home-wait", stage.layer);
    this.element.setAttribute("aria-hidden", "true");
    this.element.hidden = true;
  }

  /** Room for it in this page. */
  place() {
    const { width: w, height: h } = this.stage;
    this.x = w / 2;
    this.y = h * 0.44;
    this.r = Math.min(h * 0.185, w * 0.25);
    this.size = Math.min(clamp(h * 0.052, 24, 60), (w - 40) / (this.text?.width ?? 8));
    this.line = this.kind.card.blank ? this.y : this.y + this.r * 1.62 + this.size * 0.6;
  }

  private say(text: string) {
    if (this.text?.text === text) return;
    let letters = this.texts.get(text);
    if (!letters)
      this.texts.set(text, (letters = new Letters(text, { thin: 290, thick: 520, tight: -0.022, centred: true })));
    this.text = letters;
    this.element.replaceChildren(letters.element);
    this.element.style.width = `${letters.width.toFixed(3)}em`;
    this.place();
  }

  /** A project is on its way: the ball empties, and its slices come one by one. Asked again, it starts again. */
  begin(name: string) {
    const { coming } = this;
    this.name = name.length > LONGEST ? `${name.slice(0, LONGEST - 1)}…` : name;
    this.leaving = null;
    this.coming = {
      before: this.share > 0.5,
      since: 0,
      filled: 0,
      answer: coming?.answer ?? null,
      waved: 0,
      over: coming?.over ?? (() => undefined),
    };
    if (!this.coming.before) this.ball.full = 0;
  }
  /** It is there (or will not be): `over` once the ball is whole, or has gone. */
  answer(there: boolean, over: () => void) {
    if (!this.coming) return over();
    this.coming.answer = there;
    this.coming.over = over;
  }
  /** Nothing is waited for any more. */
  private finish() {
    const { coming } = this;
    this.coming = null;
    coming?.over();
  }
  /** Nothing of it is left on the page, at once. */
  clear() {
    this.finish();
    this.leaving = null;
    this.share = 0;
    this.ball.full = SLICES;
  }
  /** The ball goes to where the block of the project comes, asked at each image, or fades where it is. */
  leave(to: (() => Pose) | null) {
    this.leaving = { since: 0, to };
  }

  step(dt: number) {
    const { stage, ball, coming, leaving } = this,
      pace = stage.calm ? 2 : 1,
      free = stage.at === "blades" && stage.k.zoom > 0.9;
    if (leaving && (leaving.since += (dt * pace) / (leaving.to ? LEAVES : FADES)) >= 1) {
      this.leaving = null;
      this.share = 0;
    }
    const wanted = !leaving && (coming ? free && stage.k.names < 0.1 && coming.answer !== false : stage.empty && free);
    if (!leaving) this.share = approach(this.share, wanted ? 1 : 0, wanted ? 5 : 8, dt);
    if (this.share < 0.004 && !wanted) this.share = 0;
    if (coming?.answer === false && this.share < 0.15) this.finish();
    if (coming && wanted) {
      coming.since += dt * pace;
      if (coming.before) {
        ball.full = SLICES * (1 - smoothstep(0, 0.42, coming.since));
        if (coming.since >= 0.42) coming.before = false;
      } else {
        // the last slice waits for the project
        coming.filled = Math.min(coming.answer ? SLICES + 1.4 : SLICES - 1, coming.filled + (dt * pace) / BEAT);
        const whole = Math.floor(coming.filled);
        ball.full = Math.min(SLICES, whole + smoothstep(0, 0.82, coming.filled - whole));
        if (coming.answer === null && coming.filled >= SLICES - 1 && (coming.waved += dt) > PATIENT) {
          coming.waved = 0;
          ball.open();
        }
        if (coming.filled >= SLICES + 1.4) this.finish();
      }
    } else if (!coming && !leaving && wanted) ball.full = approach(ball.full, SLICES, 5, dt);
    if (coming) this.say(stage.words.importing(this.name));
    else if (stage.empty) this.say(stage.words.empty);

    // the pointer plays with it once nothing falls any more
    ball.still =
      leaving !== null || (coming !== null && (coming.before || coming.answer !== null || coming.filled < SLICES - 1));
    const { share, x, y, r, size, text } = this,
      gone = leaving ? bothEnds(leaving.since) : 0,
      to = leaving?.to?.();
    const now = r * mix(0.86, 1, smoothstep(0, 1, share));
    ball.x = mix(x, to?.x ?? x, gone);
    ball.y = mix(y, to?.y ?? y, gone);
    ball.r = mix(now, to ? to.unit * 3 : now * 0.86, gone);
    if (share > 0) ball.step(dt);
    const { pointer: p } = stage;
    text?.step(
      dt,
      (p.x - x) / size + text.width / 2,
      share && p.inside && !p.elsewhere && Math.abs(p.y - this.line) < size * 1.1 ? 0.8 : 0,
    );
  }

  /** How much of the ball, then of the text, there is on the page */
  private get seen(): [ball: number, text: number] {
    const { share, leaving } = this;
    return leaving
      ? [1 - smoothstep(0.55, 1, leaving.since), 1 - smoothstep(0, 0.4, leaving.since)]
      : [smoothstep(0, 1, share), smoothstep(0.2, 1, share)];
  }
  prepare() {
    if (this.share > 0.004) this.ball.prepare();
  }
  draw() {
    if (this.share > 0.004) this.ball.draw(this.seen[0]);
  }

  write() {
    const { element, stage, share, size, line, text, x } = this,
      { clear } = stage.grains,
      shown = share > 0.01 && text !== null;
    show(element, shown);
    if (!shown) {
      clear[10] = 0;
      return;
    }
    const a = this.seen[1];
    clear.set([x, line + size * 0.3, ((text.width * size) / 2 + 26) * smoothstep(0, 0.5, a), size * 1.5], 8);
    put(element, "font-size", `${size.toFixed(1)}px`);
    put(element, "opacity", a.toFixed(3));
    put(
      element,
      "transform",
      `translate(${(x - (text.width * size) / 2).toFixed(1)}px, ${(line - size / 2 + (1 - share) * 10).toFixed(1)}px)`,
    );
    text.draw(0.03);
  }
}
