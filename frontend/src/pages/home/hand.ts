/**
 * The pointer on the block of sea: the block turns a little towards it, or as far as it is drawn; the
 * water makes rings under it, and the farm it passes over lights up and gives its name.
 */
import { clamp } from "../../motion";
import { HALF, onPage, onWater, type Pose } from "./block";
import { make, put } from "./dom";
import type { Farm } from "./farms";
import { approach } from "./numbers";
import type { Field } from "./sea";
import type { Stage } from "./stage";

/** How long the block looks at a pointer that has stopped elsewhere, in seconds */
const LOOKS = 2;

function inside(border: Farm["border"], x: number, z: number): boolean {
  let within = false;
  for (let i = 0, j = border.length - 1; i < border.length; j = i++) {
    const [ax, az] = border[i],
      [bx, bz] = border[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) within = !within;
  }
  return within;
}

export class Hand {
  /** The pointer is on the water */
  over = false;
  private turn = 0;
  private tilt = 0;
  /** How far it is turned by hand, and how fast it still goes */
  private drawn = 0;
  private speed = 0;
  private last: readonly [number, number] | null = null;
  private field: Field | null = null;
  private readonly labels = new Map<Field, { element: HTMLElement; shown: number }[]>();

  constructor(private readonly stage: Stage) {}

  /** Turns the pose of the block, and gives the point of the water that the pointer touches. */
  aim(field: Field | null, pose: Pose, dt: number, active: boolean): readonly [number, number] | null {
    const { stage } = this,
      { pointer: p, held, width, height } = stage,
      near = active && p.inside,
      looks = near && (this.over || p.still < LOOKS),
      pace = looks ? 4 : 2;
    this.turn = approach(this.turn, looks ? clamp(((p.x - pose.x) / width) * 1.5, -0.42, 0.42) : 0, pace, dt);
    this.tilt = approach(this.tilt, looks ? clamp(((p.y - pose.y) / height) * 0.5, -0.14, 0.2) : 0, pace, dt);
    if (held?.block) {
      this.drawn += held.dx * 0.008;
      this.speed = dt > 0 ? (held.dx * 0.008) / dt : 0;
      held.dx = 0;
    } else {
      this.drawn = (this.drawn + this.speed * dt) * Math.exp(-0.35 * dt);
      this.speed *= Math.exp(-3.2 * dt);
    }
    pose.turn += this.turn + this.drawn;
    pose.tilt += this.tilt;
    let touch = near ? onWater(pose, p.x, p.y) : null;
    if (touch && Math.max(Math.abs(touch[0]), Math.abs(touch[1])) > HALF + 0.1) touch = null;
    if (this.field !== field) {
      if (this.field) this.field.aimed = -1;
      this.field = field;
      this.last = null;
    }
    if (field)
      field.aimed =
        touch && !held ? field.layout.farms.findIndex(({ border }) => inside(border, touch[0], touch[1])) : -1;
    if (
      touch &&
      p.still < 0.1 &&
      !stage.calm &&
      (!this.last || Math.hypot(touch[0] - this.last[0], touch[1] - this.last[1]) > 0.85)
    ) {
      stage.sea.drop(touch[0], touch[1], this.last ? 0.75 : 1);
      this.last = touch;
    }
    this.over = touch !== null;
    return touch;
  }

  /** The name of the farm under the pointer, over its turbines, when there are several. */
  name(field: Field | null, pose: Pose, dt: number, share: number) {
    for (const [other, labels] of this.labels) {
      if (other === field) continue;
      for (const { element } of labels) element.remove();
      this.labels.delete(other);
    }
    if (!field || field.layout.farms.length < 2) return;
    let labels = this.labels.get(field);
    if (!labels) {
      if (field.aimed < 0) return;
      labels = field.layout.farms.map(({ name, count }) => {
        const element = make("span", "ows-home-farm", this.stage.layer);
        make("b", "", element).textContent = name;
        make("i", "", element).textContent = String(count);
        return { element, shown: 0 };
      });
      this.labels.set(field, labels);
    }
    labels.forEach((label, i) => {
      const { middle, border } = field.layout.farms[i];
      label.shown = approach(label.shown, field.aimed === i ? 1 : 0, 9, dt);
      const a = label.shown * share;
      put(label.element, "opacity", a < 0.01 ? "0" : a.toFixed(3));
      if (a < 0.01) return;
      const [x] = onPage(pose, middle[0], 0, middle[1]),
        y = Math.min(...border.map(([bx, bz]) => onPage(pose, bx, field.layout.size * 1.25, bz)[1]));
      put(
        label.element,
        "transform",
        `translate(${x.toFixed(1)}px, ${(y - 8 - 6 * label.shown).toFixed(1)}px) translate(-50%, -100%)`,
      );
    });
  }

  /** Nothing is under the pointer any more. */
  leave() {
    for (const labels of this.labels.values()) for (const { element } of labels) element.remove();
    this.labels.clear();
    if (this.field) this.field.aimed = -1;
    this.over = false;
  }
}
