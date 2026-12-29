/**
 * The card beside the staircase: what the step under the pointer holds, drawn. A window: its dates,
 * its spin-up and its useful hours to scale; a month or a year: how many windows, as a small
 * staircase. A thread ties it to the step. It arrives turned three quarters and settles almost flat,
 * glides from step to step, and changes side by leaving and coming back. Moved frame by frame by
 * `transform` and by the thread's `d` attribute (WebKitGTK does not animate them otherwise).
 */
import { useReducedMotion } from "@mantine/hooks";
import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { SwapText } from "../../../../ui/Motion";

export type CardContent =
  /** Lengths as shares of the bar, then written */
  | {
      kind: "window";
      title: string;
      alt: boolean;
      spin: number;
      useful: number;
      spinWord: string;
      spinHours: string | null;
      hours: string;
    }
  | { kind: "group"; title: string; count: string; word: string; steps: { share: number; alt: boolean }[] };

export interface Spot {
  /** The side of the staircase it is on: 1 right, -1 left */
  side: 1 | -1;
  x: number;
  /** Its top, once its height is known */
  top: (height: number) => number;
  width: number;
  /** Where the thread is tied to the step, and the way out from there */
  tie: { x: number; y: number; outX: number; outY: number };
  content: CardContent;
  /** The part of the window being set, outlined */
  lit: "length" | "spin" | null;
}

/** Its place and its turn (degrees), the thread's tie and way out, opacity, share of the thread drawn */
interface Pose {
  x: number;
  y: number;
  tieX: number;
  tieY: number;
  outX: number;
  outY: number;
  turn: number;
  opacity: number;
  drawn: number;
}
const KEYS = ["x", "y", "tieX", "tieY", "outX", "outY", "turn", "opacity", "drawn"] as const;
/** Time each takes to come two thirds of the way, ms; then how close counts as there */
const TIME: Pose = { x: 85, y: 85, tieX: 75, tieY: 75, outX: 75, outY: 75, turn: 105, opacity: 70, drawn: 115 };
const CLOSE: Pose = {
  x: 0.08,
  y: 0.08,
  tieX: 0.08,
  tieY: 0.08,
  outX: 0.002,
  outY: 0.002,
  turn: 0.02,
  opacity: 0.003,
  drawn: 0.003,
};
const ARRIVES = 56,
  RESTS = 5,
  LEAVES = 24;
const AWAY: Pose = { x: 0, y: 0, tieX: 0, tieY: 0, outX: 1, outY: 0, turn: 0, opacity: 0, drawn: 0 };

export function StepCard({ spot, height }: { spot: Spot | null; height: number }) {
  const reduced = useReducedMotion();
  const card = useRef<HTMLDivElement>(null);
  const thread = useRef<SVGPathElement>(null);
  const knot = useRef<SVGCircleElement>(null);
  // What is written stays while it leaves; `entry` counts its arrivals
  const [shown, setShown] = useState<{ spot: Spot; entry: number } | null>(null);
  const motion = useRef({
    now: AWAY,
    goal: AWAY,
    state: "away" as "away" | "here" | "leaving",
    side: 1,
    size: { width: 232, height: 100 },
    waiting: null as Spot | null,
    arriving: false,
    frame: 0,
    last: 0,
  });

  const place = useCallback(() => {
    const { now, side, size, state } = motion.current;
    if (!card.current || !thread.current || !knot.current) return;
    card.current.style.transform = `translate3d(${now.x.toFixed(2)}px, ${now.y.toFixed(2)}px, 0) perspective(760px) rotateY(${now.turn.toFixed(2)}deg)`;
    card.current.style.opacity = now.opacity.toFixed(3);
    card.current.style.visibility = now.opacity < 0.004 && state !== "here" ? "hidden" : "visible";
    // The thread leaves the step straight outwards (upwards behind, downwards in front), then turns to the card
    const endX = now.x + (side > 0 ? 0 : size.width),
      endY = now.y + size.height / 2;
    const reach = Math.hypot(endX - now.tieX, endY - now.tieY);
    const out = Math.min(34, reach * 0.45) / (Math.hypot(now.outX, now.outY) || 1),
      bend = Math.min(30, reach * 0.35);
    const points = [
      [now.tieX, now.tieY],
      [now.tieX + now.outX * out, now.tieY + now.outY * out],
      [endX - side * bend, endY],
      [endX, endY],
    ].map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`);
    thread.current.setAttribute("d", `M ${points[0]} C ${points[1]}, ${points[2]}, ${points[3]}`);
    thread.current.style.strokeDashoffset = (1 - now.drawn).toFixed(3);
    thread.current.style.opacity = now.opacity.toFixed(3);
    knot.current.setAttribute("cx", now.tieX.toFixed(1));
    knot.current.setAttribute("cy", now.tieY.toFixed(1));
    knot.current.style.opacity = (now.opacity * now.drawn).toFixed(3);
  }, []);

  const arrive = useCallback((to: Spot) => {
    Object.assign(motion.current, { state: "here", arriving: true, waiting: null });
    setShown((before) => ({ spot: to, entry: (before?.entry ?? 0) + 1 }));
  }, []);

  const run = useCallback(() => {
    const m = motion.current;
    if (m.frame) return;
    m.last = performance.now();
    const step = (time: number) => {
      const dt = Math.min(48, Math.max(0, time - m.last));
      m.last = time;
      const now = { ...m.now };
      let busy = false;
      for (const key of KEYS) {
        const left = m.goal[key] - now[key];
        if (reduced || Math.abs(left) <= CLOSE[key]) now[key] = m.goal[key];
        else {
          now[key] += left * (1 - Math.exp(-dt / (TIME[key] * (m.state === "leaving" ? 0.6 : 1))));
          busy = true;
        }
      }
      m.now = now;
      m.frame = 0;
      if (m.state === "leaving" && now.opacity < 0.08 && m.waiting) arrive(m.waiting);
      else if (m.state === "leaving" && now.opacity < 0.004) m.state = "away";
      place();
      if (busy && !m.frame) m.frame = requestAnimationFrame(step);
    };
    m.frame = requestAnimationFrame(step);
  }, [arrive, place, reduced]);

  // Where it is asked to be: it arrives, glides there, or leaves (to come back on the other side)
  useLayoutEffect(() => {
    const m = motion.current;
    if (spot && m.state === "away") return arrive(spot);
    if (spot?.side === m.side) {
      m.waiting = null;
      m.state = "here";
      return setShown((before) => ({ spot, entry: before?.entry ?? 1 }));
    }
    m.waiting = spot;
    if (m.state !== "here") return;
    m.state = "leaving";
    m.goal = { ...m.goal, opacity: 0, drawn: 0, turn: m.side * LEAVES, x: m.goal.x - m.side * 10 };
    run();
  }, [spot, arrive, run]);

  // Once written, its height is known: there it goes
  useLayoutEffect(() => {
    const m = motion.current;
    if (!shown || !card.current || m.state !== "here") return;
    const { side, x, top, width, tie } = shown.spot;
    m.size = { width, height: card.current.offsetHeight };
    m.goal = {
      x,
      y: top(m.size.height),
      tieX: tie.x,
      tieY: tie.y,
      outX: tie.outX,
      outY: tie.outY,
      turn: side * RESTS,
      opacity: 1,
      drawn: 1,
    };
    if (m.arriving) {
      m.arriving = false;
      m.side = side;
      m.now = { ...m.goal, x: x - side * 22, turn: side * ARRIVES, opacity: 0, drawn: 0 };
      place();
    }
    run();
  }, [shown, place, run]);
  useEffect(() => () => cancelAnimationFrame(motion.current.frame), []);

  const content = shown?.spot.content;
  return (
    <div className="ows-stair-over" aria-hidden="true">
      <svg width="100%" height={height}>
        <path ref={thread} pathLength={1} />
        <circle ref={knot} r={2.4} />
      </svg>
      <div
        ref={card}
        className="ows-stair-card"
        data-side={shown?.spot.side === -1 ? "left" : "right"}
        data-lit={shown?.spot.lit ?? undefined}
        style={{ width: shown?.spot.width }}
      >
        {content && <Content key={`${shown.entry}:${content.kind}`} content={content} />}
      </div>
    </div>
  );
}

function Content({ content }: { content: CardContent }) {
  // Bars that go shrink away: they stay, at zero
  const [most, setMost] = useState(0);
  const steps = content.kind === "group" ? content.steps : [];
  if (steps.length > most) setMost(steps.length);
  if (content.kind === "window") {
    return (
      <>
        <div className="ows-card-dates ows-num" data-long={content.title.length > 24 || undefined}>
          <SwapText text={content.title} pace={14} />
        </div>
        <div className="ows-card-bar">
          {content.spin > 0 && <i className="ows-card-spin" style={{ width: `${content.spin * 100}%` }} />}
          <i
            className="ows-card-useful"
            data-alt={content.alt || undefined}
            style={{ width: `${content.useful * 100}%` }}
          />
        </div>
        <div className="ows-card-words">
          <span>
            {content.spinWord}
            {content.spinHours !== null && <b className="ows-num">{content.spinHours}</b>}
          </span>
          <b className="ows-num">{content.hours}</b>
        </div>
      </>
    );
  }
  return (
    <>
      <div className="ows-card-name">
        <SwapText text={content.title} pace={14} />
      </div>
      <div className="ows-card-row">
        <div className="ows-card-count">
          <b className="ows-num">
            <SwapText text={content.count} pace={40} />
          </b>
          <span>{content.word}</span>
        </div>
        <div className="ows-card-steps">
          {Array.from({ length: Math.max(most, steps.length) }, (_, k) => {
            const step = steps[k];
            const last = steps.length - 1;
            return (
              <i
                key={k}
                data-alt={step?.alt || undefined}
                style={
                  {
                    "--k": k,
                    flexGrow: step ? step.share : 0,
                    height: step ? `${(24 + (76 * k) / Math.max(1, last)).toFixed(1)}%` : 0,
                    marginRight: k < last ? 2 : 0,
                    opacity: step ? 1 : 0,
                  } as CSSProperties
                }
              />
            );
          })}
        </div>
      </div>
    </>
  );
}
