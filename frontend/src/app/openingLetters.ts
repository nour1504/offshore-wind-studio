/*
 * What the opening writes: the name and its signature, and the curves on which it moves. The letters are all of one
 * font, one weight and one colour, and step up to their line in the same way.
 */
import { clamp } from "../motion";
import { font as FONT } from "../theme";

/* ------------------------------------------------------------------------------- curves, each from 0 to 1 */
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
    let lo = 0,
      hi = 1,
      u = x;
    for (let i = 0; i < 28; i++) {
      u = (lo + hi) / 2;
      if (at(x1, x2, u) < x) lo = u;
      else hi = u;
    }
    return at(y1, y2, u);
  };
}

/* ------------------------------------------------------------------------------- letters */
const WEIGHT = 600;
const TRACKING = -0.018; // em
/** The text of the light theme */
export const INK = "#193126";

/** How long a letter takes to come, in seconds. */
export const STEP = 0.43;

/** A text in letters of `em` pixels: each of them, from the left, where the whole text puts it. */
export function layLetters(ctx: CanvasRenderingContext2D, text: string, em: number) {
  const font = `${WEIGHT} ${em}px ${FONT}`;
  ctx.font = font;
  const before = (n: number) => ctx.measureText(text.slice(0, n)).width + TRACKING * em * n;
  const letters = [...text]
    .map((letter, i) => ({ letter, x: before(i + 1) - ctx.measureText(letter).width - TRACKING * em }))
    .filter(({ letter }) => letter !== " ");
  return { em, font, letters, wide: before(text.length) - TRACKING * em };
}
export type Letters = ReturnType<typeof layLetters>;

/** Draws what steps up to its line from a little under it: `up`, how far it is on its way; `em`, the size of its letters. */
export function stepUp(ctx: CanvasRenderingContext2D, up: number, em: number, draw: () => void) {
  if (!up) return;
  ctx.save();
  ctx.globalAlpha = outCubic(up);
  ctx.translate(0, (1 - outBack(up, 0.9)) * 0.42 * em);
  draw();
  ctx.restore();
}

/* ------------------------------------------------------------------------------- signature
   At the right of the name: "by EDF power solutions", small, in the letters of the name, with the sun of the logo of
   EDF power solutions before the company. Its letters step up one after the other, and the sun in its turn, which
   still turns as it comes, like a rotor that slows down and stops. */
const BY = "by",
  COMPANY = "EDF power solutions";
export const SIGNATURE = `${BY} ${COMPANY}`;

const ORANGE = "#fe5815";
/** The sun of the logo, in its own drawing: its size, what it turns around, its petals from the top one, clockwise. */
const WIDE = 362,
  TALL = 325,
  HEART = [180, 179];
const PETALS = [
  "M120 75.4c0-2.3 1.4-4.7 1-7-.2-1.7-1.4-3.2-1.8-4.8-1-3.7-.8-8.2 0-12 1.3-6.3 4.2-12.7 7.9-18q3.2-4.4 6.8-8.1c7-8 14.7-16.2 25.6-18.3 3.6-.7 9.3 2.7 13 2.9 4.6.2 22.2-5.3 27.6-6.8 4.3-1.3 20.4-7.3 20.5 1.3-2 4.1-11.6 4.4-15.5 9.8-.7 1-.8 2.2-1.4 3.2-1 1.6-2.6 2.9-3.7 5-3.4 6.5-3.8 19.5-4 27 3.7 3.4 7.7 6.8 8.5 12-7.4 13-5.7 47.5-21 55.1-3.5 1.7-5 .8-7.9 1.4l-1.1.6q-2 .5-4 .6c-4.5.4-11.8.3-16-1.7-2.5-1.2-3.1-4.2-4.9-6.1q-1.7-1.6-3.7-3l-6.4-6.3-3-2.6c-1.1-1.1-1.9-2.8-2.8-4.1q-7-10-13.7-20",
  "M307.1 187.2c-1.7-2.6-.8-6-4.2-10.8-13-17.8-51.4-16.8-71.4-16.3-4.6.2-9.2 1.2-13.8.8-3.8-3-5.6-8-5.8-12.7-.1-2.7 0-5.4 1.3-7.8 2.4-4 6.5-7.1 10.3-9.7q8.5-5.9 18-9.5c34.3-12.7 96.4-16.8 115.6 22.3l1.8 4c1 2.6 3.7 12.5 3.1 14.9-.2 1-2.2 3.1-3 6.7q-.1 2.3-1 4.4c-2.2 3.9-11 5.6-15.1 5.5l.1 3.7c-.7.7-1.5 1.7-2.4 2.1-2.5 1.3-14.4 3.3-17 3.1-3.5-.3-8-2-11.1-2-1.9 0-3.6.7-5.4 1.3",
  "M283.3 324.6c-2.4-1.8-4.4-4.4-6.7-6.4-6.5-5.5-14.7-11.7-22.1-15.7q-2.4-1.5-5-2.3l-3-.3c-1-.3-4.7-2.5-5.2-3.3-.7-1-.9-2.5-1.4-3.5l2.1-2.7c1.3-2.1 2-9.3 1.6-11.8 0-.7-.5-1.4-.6-2.1-.6-2.6.1-5.4-.4-8-.5-2-2.4-3.7-3.3-6-1.3-3.2-2.2-7-4.6-9.6q-1.8-1.5-3.4-3.3c-2.3-3-4.2-6.5-7-9q-1.9-1.7-3.9-2.8c-6.6-4.5-11.5-7.2-15.8-14.2 2.2-5.7 5.2-6.8 10-9.8 1.2-.7 2.5-2.2 4-2.5 2-.4 14.1 1.9 16.8 2.5 30.7 7 62.3 26.9 79.8 53.6 5.5 8.5 9.8 17.9 11 28 .2 2.1 1 5 .5 7l-1.3 2.1c-1.3 2.6-1.6 6-3.9 8s-6 1.3-9 2.6c-13.6 6-11.3 10.6-29.2 9.5",
  "M71.4 318.8c-.3-1.6-.6-3.2-1.9-4.4q-4 .5-8 .6c-2.6-2.2-3-6-4.8-8.6-1.9-2.6-5.3-2.9-6.6-5.8-.9-1.9 0-6.4-.4-9.1-1.1-6.8-3-13.3-4.6-20l-1.4-7c-.5-2-1.5-4-2.2-6 5 2.9 8 5.6 14 7.2 20.4 5.5 48.5-2.2 63-17.6q4.7-5 8.4-10.6c1.7-2.5 4.6-7.8 6.6-9.6 1.7-1.5 4-2.2 6-3.1 1.4-.7 3.8-2.4 5-2.8l3-.3c4.3-.5 8.6 0 11.3 3.9 1.7 2.4 2.5 5.2 3.3 8 4.3 13.5 5 37.7-.2 51-2.7 7-13.2 21-19.4 25.3-3.3 2.3-7.6 2.5-11.1 4.4q-2 1.1-4 2.6c-3.5 2.2-7.7 4.2-11.8 5-3.8.8-7.2 0-11 0l-8.5.4q-1.8.2-3.6.1c-3.2-.5-6.6-3.6-9.9-4-3.2-.3-7.8 1.3-11.2.4",
  "M19.7 122.8q1 2.7 4 2.1c.6-2 2.4-3.5 3-5.5s.5-4.2 1.4-6.2q3 .4 5.7.5c1.2-8-1.4-18 5.8-23.7 2.8 2.6 4.7 9.9 6.6 13.5 5.5 11.3 15 26.2 25.4 33.5q3.6 2.5 7.8 3.8l2 .4 1 .7q3 1.4 6 1.7c12.3 2 36.8-9.2 44.2 3.9 1.7 3 1.6 5.8 2.4 8.8q.4 1.2 1 2.3c1.8 6.7-2.3 13-6.3 17.9-4.5 5.4-15.5 14.3-22.2 16.2-4.3 1.1-8.7 1.5-13 2.5-6 1.2-11.8 2.5-18 2.4q-10.2-.2-20-2.8C38.1 190.1 15 177.2 5 160.6c-2-3.2-5.4-10.2-4.9-14 .3-1.8 1.9-3.4 2.7-5.2l3-6.8c2.7-6.8 6.1-11.6 14-11.8",
].map((d) => new Path2D(d));
/** Its height, in capitals, and the space on each side of it, in em */
const SUN = 1.5,
  SPACE = 0.3;

/** Time between two letters, how far the sun turns as it comes, in turns, and how long it takes to stop */
const GAP = 0.028,
  TURN = 0.4,
  STOP = 0.95;
/** How long the signature takes to come whole: the sun counts as one of its letters. */
export const SIGNED = SIGNATURE.replaceAll(" ", "").length * GAP + STEP;

/** The signature laid out in letters of `em` pixels: where the sun is, and the company after it, from the left. */
export function layoutSign(ctx: CanvasRenderingContext2D, em: number) {
  const by = layLetters(ctx, BY, em),
    company = layLetters(ctx, COMPANY, em);
  // the sun is as far from the y as from the E, and in the middle of the capitals
  const { actualBoundingBoxLeft: before, actualBoundingBoxAscent: capital } = ctx.measureText(COMPANY[0]);
  const scale = (SUN * capital) / TALL,
    sun = by.wide + SPACE * em,
    after = sun + WIDE * scale + SPACE * em + before;
  return {
    em,
    by,
    company,
    scale,
    sun,
    after,
    middle: -capital / 2,
    low: ctx.measureText(BY[0]).actualBoundingBoxDescent,
    w: after + company.wide,
  };
}
export type SignLayout = ReturnType<typeof layoutSign>;

/** Draws the signature `t` seconds after it starts, its line at the origin. */
export function drawSign(
  ctx: CanvasRenderingContext2D,
  { em, by, company, scale, sun, after, middle }: SignLayout,
  t: number,
) {
  let n = 0;
  const step = (draw: () => void) => stepUp(ctx, prog(t, GAP * n++, STEP), em, draw);
  ctx.font = by.font;
  ctx.fillStyle = INK;
  for (const { letter, x } of by.letters) step(() => ctx.fillText(letter, x, 0));
  const turned = outCubic(prog(t, GAP * n, STOP));
  step(() => {
    const [x, y] = HEART;
    ctx.fillStyle = ORANGE;
    ctx.translate(sun, middle);
    ctx.scale(scale, scale);
    ctx.translate(x, y - TALL / 2);
    ctx.rotate(2 * Math.PI * TURN * (turned - 1));
    ctx.translate(-x, -y);
    for (const petal of PETALS) ctx.fill(petal);
  });
  for (const { letter, x } of company.letters) step(() => ctx.fillText(letter, after + x, 0));
}
