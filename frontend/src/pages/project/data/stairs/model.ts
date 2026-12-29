/**
 * The data of the staircase, from the server's plan (core/method/plan.py), the only source of
 * truth: one step per calculation window, rising one unit per window in chronological order,
 * and the visual groups (calendar months and years) of the far views. Positions are in hours
 * from the first simulated instant (D − S); nothing here changes the plan.
 */
import type { PlannedWindow, WindowPlan } from "../../../../api/method";
import { HOUR_MS, parseUtc } from "../../../../i18n";
import { smoothstep } from "../../../../motion";
import type { Item } from "./spiral";
import type { Range } from "./view";

interface Step {
  window: PlannedWindow;
  /** Chronological position, 0 = earliest */
  index: number;
  /** Simulation start (spin-up), useful start and useful end, hours from the origin */
  s0: number;
  x0: number;
  x1: number;
  /** Height of the step: index + 1 */
  y: number;
}

interface Group {
  key: string;
  kind: "month" | "year";
  /** UTC start of the month or year, ms */
  time: number;
  /** Steps first..last (chronological indexes) */
  first: number;
  last: number;
  x0: number;
  x1: number;
  /** From the height before its first step to the height of its last one */
  y0: number;
  y1: number;
}

export interface Stairs {
  /** First simulated instant (D − S), ms */
  origin: number;
  /** Hours from the origin to the end F */
  span: number;
  spinUp: number;
  count: number;
  steps: Step[];
  months: Group[];
  years: Group[];
  /** Usual useful length of a window (the longest), hours */
  typical: number;
}

const ms = (iso: string) => parseUtc(iso).getTime();

function groups(steps: Step[], origin: number, kind: Group["kind"]): Group[] {
  const out: Group[] = [];
  for (const step of steps) {
    const date = new Date(origin + step.x0 * HOUR_MS);
    const time =
      kind === "month" ? Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) : Date.UTC(date.getUTCFullYear(), 0, 1);
    const last = out[out.length - 1];
    if (last?.time === time) {
      last.last = step.index;
      last.x1 = step.x1;
      last.y1 = step.y;
    } else {
      out.push({
        key: `${kind}-${time}`,
        kind,
        time,
        first: step.index,
        last: step.index,
        x0: step.x0,
        x1: step.x1,
        y0: step.y - 1,
        y1: step.y,
      });
    }
  }
  return out;
}

export function buildStairs(plan: WindowPlan): Stairs {
  const origin = ms(plan.start) - plan.spin_up_hours * HOUR_MS;
  const hours = (iso: string) => (ms(iso) - origin) / HOUR_MS;
  const steps = plan.windows.map((window, index) => ({
    window,
    index,
    s0: hours(window.simulation_start),
    x0: hours(window.useful_start),
    x1: hours(window.useful_end),
    y: index + 1,
  }));
  return {
    origin,
    span: hours(plan.end),
    spinUp: plan.spin_up_hours,
    count: steps.length,
    steps,
    months: groups(steps, origin, "month"),
    years: groups(steps, origin, "year"),
    typical: Math.max(...steps.map((s) => s.x1 - s.x0)),
  };
}

/** The steps whose useful hours meet [from, to] (hours), by bisection: the steps are sorted. */
export function visibleRange(steps: { x0: number; x1: number }[], from: number, to: number): [number, number] {
  let lo = 0;
  let hi = steps.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (steps[mid].x1 < from) lo = mid + 1;
    else hi = mid;
  }
  let end = lo;
  while (end < steps.length && steps[end].x0 <= to) end++;
  return [lo, end];
}

/** What a step stands for: a window, or, seen from far, a month or a year of them. */
export type Layer = "windows" | "months" | "years";
export const LAYERS: Layer[] = ["years", "months", "windows"];

/** A step of the drawing: its level and its place in time. */
export interface Target {
  layer: Layer;
  index: number;
}

/** The order of computation being played: the rank of each block seen, how many are already lit. */
export interface Played {
  layer: Layer;
  rank: Map<number, number>;
  lit: number;
}

export function blocks(stairs: Stairs, layer: Layer): Item[] {
  if (layer === "windows")
    return stairs.steps.map((s) => ({ key: s.window.id, index: s.index, h0: s.x0, h1: s.x1, s0: s.s0 }));
  return stairs[layer].map((g, index) => ({ key: g.key, index, h0: g.x0, h1: g.x1 }));
}

/** How much of each level is shown: the windows while there are few in the part seen, then the months, then the years. */
export function detail(stairs: Stairs, range: Range): Record<Layer, number> {
  const count = (list: { x0: number; x1: number }[]) => {
    const [a, b] = visibleRange(list, range.t0, range.t1);
    return b - a;
  };
  const windows = stairs.months.length <= 1 ? 1 : 1 - smoothstep(40, 50, count(stairs.steps));
  const years = stairs.years.length <= 1 ? 0 : smoothstep(56, 68, count(stairs.months));
  return { windows, months: (1 - windows) * (1 - years), years: (1 - windows) * years };
}

/** The blocks told apart in the part seen: their level, then their places, in time order. */
export function seenBlocks(stairs: Stairs, range: Range): { layer: Layer; seen: number[] } {
  const shown = detail(stairs, range);
  const layer = LAYERS.reduce((a, b) => (shown[b] >= shown[a] ? b : a));
  const inside = blocks(stairs, layer).filter((b) => Math.min(b.h1, range.t1) - Math.max(b.h0, range.t0) > 1e-6);
  return { layer, seen: inside.map((b) => b.index) };
}

/** The blocks seen in the order they are computed: a group comes with the first of its windows. */
export function orderSeen(stairs: Stairs, range: Range): Played {
  const { layer, seen } = seenBlocks(stairs, range);
  const first = (index: number) => {
    if (layer === "windows") return stairs.steps[index].window.order;
    const group = stairs[layer][index];
    return Math.min(...stairs.steps.slice(group.first, group.last + 1).map((s) => s.window.order));
  };
  const sorted = seen.map((index) => [first(index), index]).sort((a, b) => a[0] - b[0]);
  return { layer, rank: new Map(sorted.map(([, index], n) => [index, n])), lit: 0 };
}
