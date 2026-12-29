/**
 * What is written around the block of sea: on the ground before its two faces, the dates of the
 * project, then its turbines and its domains; in the water, its state when it is not done. The texts
 * are drawn once, then the graphics card lays them on the scene. A text changes where it is: the one
 * before leaves by the top while the new one rises.
 */
import { clamp, smoothstep } from "../../motion";
import { FLOOR, HALF, onPage, type Pose, WATER } from "./block";
import { type Card, type Program, UNIT } from "./card";
import { FONT, widthOf } from "./letters";
import { landing } from "./numbers";

/** Width of the sheet they are drawn on, in points, and height of a line, in the size of its letters */
const SHEET = 1024,
  LINE = 1.5;
/** Seconds for a text to replace another */
const CHANGE = 0.62;
/** The longest a line may be along the block, in its units: a longer one is written smaller, and the other with it */
const LONGEST = 9.4;
/** How far from the faces the ground is written on */
const BEFORE = 0.97;

/** Each line: its size in the block's units, its weight, its middle, which way it is read and which way is down, and when it changes */
const PLACES = [
  { size: 0.8, weight: 500, at: [-HALF - BEFORE, FLOOR, -0.5], along: [0, 0, 1], down: [-1, 0, 0], late: 0.1 },
  { size: 0.8, weight: 500, at: [0.5, FLOOR, HALF + BEFORE], along: [1, 0, 0], down: [0, 0, 1], late: 0.16 },
  { size: 0.66, weight: 550, at: [-HALF - 0.02, -WATER * 0.56, 0], along: [0, 0, 1], down: [0, -1, 0], late: 0.22 },
] as const;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uSheet; uniform vec2 uPoint; uniform vec3 uInk; uniform float uShade;
uniform vec4 uOld, uNew; // for each text: the middle of its line on the sheet, its size there, how far it is moved, how opaque it is
in vec2 vAt;
out vec4 colour;
float read(vec4 text, vec2 at, float blur) {
  float y = at.y - text.z, ink = texture(uSheet, vec2(.5 * ${SHEET}. + at.x * text.y, text.x + y * text.y) * uPoint, blur).r;
  return abs(y) < ${LINE / 2} ? ink * text.w : 0.;
}
void main() {
  float a = max(read(uOld, vAt, 0.), read(uNew, vAt, 0.)), s = 0.;
  if (uShade > 0.) s = uShade * max(read(uOld, vAt - vec2(0., .05), 2.4), read(uNew, vAt - vec2(0., .05), 2.4)) * (1. - a);
  colour = vec4(uInk * a + vec3(.18, .11, .05) * s, a + s);
}`;

interface Line {
  text: string;
  next: string;
  wait: number;
  since: number;
  /** Which of its two rows holds the text */
  row: 0 | 1;
  sizes: [number, number];
  long: number;
  scale: number;
}

export class Facts {
  /** Colour of what is written on the ground */
  ink: [number, number, number] = [0, 0, 0];
  private readonly made: Program;
  private readonly texture: WebGLTexture;
  private readonly sheet = document.createElement("canvas");
  private readonly lines: Line[] = PLACES.map(() => ({
    text: "",
    next: "",
    wait: 0,
    since: CHANGE,
    row: 0,
    sizes: [1, 1],
    long: 0,
    scale: 1,
  }));
  /** Size of the letters on the sheet, and height of a row, in points */
  private letters = 0;
  private high = 0;

  /** `eye`: what the vertices need to be seen as the block is. */
  constructor(
    private readonly card: Card,
    eye: string,
  ) {
    const { gl } = card;
    this.made = card.make(
      `#version 300 es
precision highp float; precision highp int;
uniform vec3 uAt, uAlong, uDown; uniform vec2 uHalf;
${eye}
out vec2 vAt;
void main() {
  vAt = (vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.) * uHalf;
  gl_Position = seen(world(uAt + uAlong * vAt.x + uDown * vAt.y));
}`,
      FRAGMENT,
    );
    this.texture = card.texture(UNIT.facts, gl.LINEAR, gl.LINEAR_MIPMAP_LINEAR);
    const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
    if (sharp)
      gl.texParameterf(
        gl.TEXTURE_2D,
        sharp.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(8, gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number),
      );
  }

  /** The texts, in the order of their places; "" for none. */
  say(texts: readonly [dates: string, numbers: string, state: string]) {
    texts.forEach((text, i) => {
      const line = this.lines[i];
      line.next = text;
      line.wait = PLACES[i].late;
    });
  }

  /** Nothing written, at once. */
  clear() {
    this.lines.forEach((line, i) => {
      Object.assign(line, { text: "", next: "", long: 0, since: CHANGE });
      this.write(i, line.row);
    });
  }

  /** Draws the letters as large as the page shows them; `unit`: that of the block, in points of the screen. */
  size(unit: number) {
    const letters = Math.min(72, Math.max(16, Math.ceil(unit * PLACES[0].size * 1.05)));
    if (letters === this.letters) return;
    const { gl } = this.card;
    this.letters = letters;
    this.high = Math.ceil(letters * LINE);
    this.sheet.width = SHEET;
    this.sheet.height = this.high;
    gl.activeTexture(gl.TEXTURE0 + UNIT.facts);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, SHEET, this.high * PLACES.length * 2, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    this.lines.forEach((line, i) => this.write(i, line.row));
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** One text on its row of the sheet. */
  private write(i: number, row: 0 | 1) {
    const { gl } = this.card,
      { sheet, high, lines } = this,
      g = sheet.getContext("2d", { willReadFrequently: true }),
      { weight } = PLACES[i],
      line = lines[i];
    if (!g || !high) return;
    const size = Math.min(this.letters, (SHEET - 16) / Math.max(0.1, widthOf(line.text, weight)));
    line.sizes[row] = size;
    g.fillStyle = "#000";
    g.fillRect(0, 0, SHEET, high);
    g.fillStyle = "#fff";
    g.font = `${weight} ${size}px ${FONT}`;
    g.textAlign = "center";
    g.fillText(line.text, SHEET / 2, high / 2 + size * 0.364);
    gl.activeTexture(gl.TEXTURE0 + UNIT.facts);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, high * (i * 2 + row), gl.RED, gl.UNSIGNED_BYTE, sheet);
  }

  step(dt: number) {
    let fresh = false;
    this.lines.forEach((line, i) => {
      line.since = Math.min(CHANGE, line.since + dt);
      if (line.next === line.text || line.since < CHANGE || (line.wait -= dt) > 0) return;
      line.text = line.next;
      line.row = line.row ? 0 : 1;
      line.long = widthOf(line.text, PLACES[i].weight);
      line.since = 0;
      this.write(i, line.row);
      fresh = true;
    });
    if (!fresh) return;
    // the two lines of the ground are written alike
    const [dates, numbers] = this.lines,
      scale = Math.min(1, LONGEST / Math.max(0.1, Math.max(dates.long, numbers.long) * PLACES[0].size));
    dates.scale = numbers.scale = scale;
    if (!this.high) return;
    const { gl } = this.card;
    gl.activeTexture(gl.TEXTURE0 + UNIT.facts);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** How low on the page what is written on the ground goes. */
  lowest(pose: Pose): number {
    let low = -Infinity;
    for (const i of [0, 1]) {
      const { at, along, down, size } = PLACES[i],
        { long, scale } = this.lines[i],
        one = size * scale,
        bottom = one * 0.38;
      for (const end of long ? [(-long / 2) * one, (long / 2) * one] : [])
        low = Math.max(
          low,
          onPage(pose, at[0] + along[0] * end + down[0] * bottom, FLOOR, at[2] + along[2] * end + down[2] * bottom)[1],
        );
    }
    return low;
  }

  /** Over the block's image, whose eye `look` gives to a program. */
  draw(look: (made: Program) => void) {
    const { gl, bare } = this.card,
      { u, program } = this.made,
      { high } = this;
    if (!high) return;
    gl.useProgram(program);
    look(this.made);
    gl.bindVertexArray(bare);
    gl.uniform1i(u.uSheet, UNIT.facts);
    gl.uniform2f(u.uPoint, 1 / SHEET, 1 / (high * PLACES.length * 2));
    this.lines.forEach((line, i) => {
      const k = line.since / CHANGE,
        away = landing(k * 1.5),
        here = landing(k * 1.35 - 0.35);
      const shown = line.text ? smoothstep(0.15, 0.9, here) : 0,
        gone = 1 - smoothstep(0.1, 0.8, away);
      if (shown + gone < 0.004) return;
      const { at, along, down, size } = PLACES[i],
        one = size * line.scale,
        middle = (row: number) => high * (i * 2 + row + 0.5),
        other = line.row ? 0 : 1;
      gl.uniform3f(u.uAt, at[0], at[1], at[2]);
      gl.uniform3f(u.uAlong, along[0] * one, along[1] * one, along[2] * one);
      gl.uniform3f(u.uDown, down[0] * one, down[1] * one, down[2] * one);
      gl.uniform2f(u.uHalf, (SHEET / 2 - 2) / Math.max(line.sizes[0], line.sizes[1]), LINE / 2);
      gl.uniform4f(u.uOld, middle(other), line.sizes[other], -1.1 * away, gone);
      gl.uniform4f(u.uNew, middle(line.row), line.sizes[line.row], 1.1 * (1 - clamp(here, 0, 1)), shown);
      if (i < 2) gl.uniform3fv(u.uInk, this.ink);
      else gl.uniform3f(u.uInk, 1, 1, 1);
      gl.uniform1f(u.uShade, i < 2 ? 0 : 0.5);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    });
  }
}
