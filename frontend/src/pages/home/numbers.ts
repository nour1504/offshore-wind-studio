/**
 * The numbers of the projects page's scene: its curves, its seeded numbers, and the two ways a value
 * moves there: a spring, which may pass its goal a little, and a glide, which comes to it without
 * passing it.
 */
import { clamp } from "../../motion";

export const TAU = Math.PI * 2;
/** One step along the glass bars, which lean by 45 degrees, seen on the page's two sides */
export const DIAGONAL = Math.SQRT1_2;

export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** A value that follows its goal and never passes it, at `rate` a second. */
export const approach = (value: number, goal: number, rate: number, dt: number) => value + (goal - value) * (1 - Math.exp(-rate * dt));

export type Curve = (t: number) => number;
export const linear: Curve = (t) => t;
export const landing: Curve = (t) => 1 - (1 - clamp(t, 0, 1)) ** 4;
export const bothEnds: Curve = (t) => (t < 0.5 ? 4 * clamp(t, 0, 1) ** 3 : 1 - 4 * (1 - clamp(t, 0, 1)) ** 3);

/** Random numbers, the same at every visit. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The same movement whatever the pace of the images: it is followed by steps of this length, in seconds */
const STEP = 1 / 120;

export class Spring {
  goal: number;
  speed = 0;
  constructor(public value = 0, private readonly stiffness = 120, private readonly damping = 18) {
    this.goal = value;
  }
  step(dt: number): number {
    for (let left = dt; left > 1e-9; left -= STEP) {
      const h = Math.min(left, STEP);
      this.speed += ((this.goal - this.value) * this.stiffness - this.speed * this.damping) * h;
      this.value += this.speed * h;
    }
    return this.value;
  }
  /** There at once. */
  set(value: number) {
    this.value = this.goal = value;
    this.speed = 0;
  }
}

/** Leaves softly and lands softly, from wherever it is: its goal may change at any time. */
export class Glide {
  goal: number;
  private speed = 0;
  /** What it follows, itself on its way to the goal: the start is soft */
  private lead: number;
  constructor(public value = 0, public pace = 6) {
    this.goal = this.lead = value;
  }
  step(dt: number): number {
    const { pace } = this;
    for (let left = dt; left > 1e-9; left -= STEP) {
      const h = Math.min(left, STEP);
      this.lead += (this.goal - this.lead) * (1 - Math.exp(-pace * 1.9 * h));
      const away = this.value - this.lead, turn = (this.speed + pace * away) * h, fade = Math.exp(-pace * h);
      this.speed = (this.speed - pace * turn) * fade;
      this.value = this.lead + (away + turn) * fade;
    }
    if (Math.abs(this.goal - this.value) < 1e-5 && Math.abs(this.speed) < 1e-5) this.set(this.goal);
    return this.value;
  }
  /** There at once. */
  set(value: number) {
    this.value = this.lead = this.goal = value;
    this.speed = 0;
  }
  /** Counted from elsewhere: the value changes, not its movement. */
  shift(by: number) {
    this.value += by;
    this.lead += by;
  }
}

/** Whether each of these numbers is where it was, or nearly. */
export const same = (now: readonly number[], before: readonly number[], nearly: number) =>
  now.length === before.length && now.every((v, i) => Math.abs(v - before[i]) < nearly);
