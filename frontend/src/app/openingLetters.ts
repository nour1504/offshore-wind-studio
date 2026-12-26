/*
 * The letters of the opening, those of the name and those of its signature: where each stands on its line, and how it
 * comes there. All are of one font, one weight and one colour, and step up to their line in the same way.
 */
import { font as FONT } from "../theme";
import { outBack, outCubic } from "./openingCurves";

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
