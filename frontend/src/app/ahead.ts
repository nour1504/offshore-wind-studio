/**
 * What is made ready in advance, one thing at a time while the window rests (no gesture, nothing
 * coming in), so that a page opens with all it needs.
 */
import { whenResting } from "../motion";

const waiting: (() => unknown)[] = [];
let busy = false;

function next() {
  const task = waiting.shift();
  busy = Boolean(task);
  if (!task) return;
  whenResting(
    performance.now(),
    async () => {
      try {
        await task();
      } catch {
        // Not ready in advance: made when it is needed
      }
      next();
    },
    0,
  );
}

/** Adds things to make ready, before those that wait: the latest asked for are needed the soonest. */
export function makeReady(...tasks: (() => unknown)[]) {
  waiting.unshift(...tasks);
  if (!busy) next();
}
