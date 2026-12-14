/**
 * The clock of a drawing that moves by itself: seconds of motion, at 30 images a second at most,
 * stopped out of view, under the open menu and in a hidden window; always 0 under reduced motion.
 * `rest`: milliseconds before the first one, for a drawing that opens with what holds it.
 */
import { type RefObject, useEffect, useState } from "react";

import { prefersReducedMotion, watchVisible } from "../motion";

export function useClock(target: RefObject<Element | null>, rest = 0) {
  const [time, setTime] = useState(0);
  useEffect(() => {
    const element = target.current;
    if (!element || prefersReducedMotion()) return;
    let raf = 0, clock = 0, previous = 0, drawn = -Infinity;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (previous) clock += Math.min(0.1, (now - previous) / 1000);
      previous = now;
      if (now - drawn < 30) return;
      drawn = now;
      setTime(clock);
    };
    const run = (on: boolean) => {
      if (on && !raf) { previous = 0; raf = requestAnimationFrame(frame); }
      else if (!on && raf) { cancelAnimationFrame(raf); raf = 0; }
    };
    let stop = () => {};
    const start = window.setTimeout(() => { stop = watchVisible(element, run); }, rest);
    return () => { window.clearTimeout(start); stop(); run(false); };
  }, [target, rest]);
  return time;
}
