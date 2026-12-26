/* The curves the opening moves on, each from 0 to 1. */
import { clamp } from "../motion";

type Ease = (x: number) => number;

/** How far time t is through what starts `at` and lasts `len`. */
export const prog = (t: number, at: number, len: number) => clamp((t - at) / len, 0, 1);
export const outCubic: Ease = (x) => 1 - (1 - x) ** 3;
export const outQuart: Ease = (x) => 1 - (1 - x) ** 4;
export const inOutCubic: Ease = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2);
/** Goes a little past the end, then back to it: the larger `s`, the farther. */
export const outBack = (x: number, s: number) => 1 + (s + 1) * (x - 1) ** 3 + s * (x - 1) ** 2;

export function cubicBezier(x1: number, y1: number, x2: number, y2: number): Ease {
  const at = (a: number, b: number, u: number) => 3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0, hi = 1, u = x;
    for (let i = 0; i < 28; i++) {
      u = (lo + hi) / 2;
      if (at(x1, x2, u) < x) lo = u; else hi = u;
    }
    return at(y1, y2, u);
  };
}
