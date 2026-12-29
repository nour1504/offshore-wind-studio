/**
 * The grains of the word of the projects page: the wind lifts a few of them near the pointer, takes the
 * whole word away in grains, and brings it back the way it went. The graphics card works out where each grain is from the
 * time alone: nothing is kept from one image to the next.
 */
import { AIR, type Air } from "./air";
import { type Card, type Program, rgb } from "./card";
import { seeded } from "./numbers";

/** Grains of the word */
const LETTERS = 9000;
/** Places of the page that the grains keep clear (texts) */
const CLEAR = 3;

const FRAGMENT = `#version 300 es
precision mediump float;
in float vAlpha, vTint, vHalo;
uniform float uGain, uLight; uniform vec3 uTint[4];
out vec4 colour;
void main() {
  vec2 d = gl_PointCoord - .5;
  float r = dot(d, d) * 4.;
  if (r > 1.) discard;
  float a = mix(1. - smoothstep(.2, 1., r), exp(-r * 2.6), vHalo) * vAlpha;
  a = min(a * uGain, max(a, 1.));
  vec3 c = vTint < 1. ? mix(uTint[0], uTint[1], vTint) : vTint < 2. ? mix(uTint[1], uTint[2], vTint - 1.) : mix(uTint[2], uTint[3], min(vTint - 2., 1.));
  colour = vec4(c * a, a * (1. - uLight));
}`;

const WORD_VERTEX = `#version 300 es
precision highp float; precision highp int;
layout(location = 0) in vec2 aPlace; // where it is in the word, in its size
layout(location = 1) in vec3 aOwn; // two numbers of its own, its size
uniform vec2 uView; uniform vec3 uWord; uniform float uFine, uTime, uGrow, uGone, uHalf, uNear, uHover, uPointer;
${AIR}
out float vAlpha, vTint, vHalo;
void main() {
  float h = aOwn.x, h2 = aOwn.y, along = aPlace.x / uHalf * .5 + .5, a = 0., unit = uWord.z / 130.;
  vec2 p = uWord.xy + aPlace * uWord.z;
  vTint = 1.; vHalo = 0.;
  if (uGone > 0. && uGone < 1.) {
    // taken by the wind: the end of the word goes first, as a flag that frays
    float t = uGone * 1.66 - .62 * (1. - along) - .18 * h;
    if (t > 0.) {
      p += vec2(t * t * (760. + 1150. * h2) + t * 70., -190. * t * t + (h - .5) * 210. * t * (.35 + t) + (34. * sin(t * 6. + aPlace.x * 2.6 + h * 2.) + 12. * sin(t * 13. + h * 25.)) * t) * unit;
      a = .95 * (1. - smoothstep(.30, 1.02, t));
      vTint = 1.6 + 1.2 * h2;
    }
  } else if (uHover > 0. && h < .24) {
    // near the pointer, a dust that leaves the letters and goes with the wind
    float d = (aPlace.x - uPointer) / .62, t = fract(uTime * (.40 + .30 * h2) + h * 97.);
    p += vec2(t * (.22 + t * (.70 + 1.20 * h2)), -t * (.04 + .46 * h2) + .04 * t * sin(t * 7. + h * 90.)) * uWord.z;
    a = uHover * exp(-d * d) * smoothstep(0., .10, t) * (1. - smoothstep(.42, 1., t));
    vTint = 1.3 + 1.4 * h2;
  }
  p += air(p) * .35;
  p = (p - .5 * uView) * uNear + .5 * uView;
  vAlpha = a;
  gl_PointSize = max(aOwn.z * uFine * uGrow * sqrt(uNear), 1.6);
  gl_Position = a < .004 ? vec4(2., 2., 2., 1.) : vec4(p.x / uView.x * 2. - 1., 1. - p.y / uView.y * 2., 0., 1.);
}`;

/** The tints of the grains, how strong and how large they are, and how much they add as light */
const LOOK = {
  light: { tints: ["#4fb981", "#1c8a50", "#17663b", "#0a3a20"], gain: 1.7, grow: 1.18, light: 0 },
  dark: { tints: ["#0f6b39", "#34c472", "#a6f5c6", "#f4fff8"], gain: 1.05, grow: 1, light: 0.5 },
} as const;

/** What the grains of the word need to know: its middle and its size, in pixels; then, in its size, how far it is gone (0 … 1), the pointer on it, how much closer it is */
export interface WordGrains {
  x: number;
  y: number;
  size: number;
  gone: number;
  hover: number;
  pointer: number;
  near: number;
}

export class Grains {
  /** The pane: its edges, and how much it keeps clear; the same for the names, on the blades */
  readonly pane: [number, number, number] = [0, 0, 0];
  readonly names: [number, number, number] = [0, 0, 0];
  /** Texts kept clear: the middle and half the size of each, four numbers by four */
  readonly clear = new Float32Array(CLEAR * 4);
  dark = false;
  private width = 1;
  private height = 1;
  private fine = 1;
  private half = 1;
  private letters = 0;
  private readonly word: Program;
  private readonly wordBuffer: WebGLBuffer;
  private readonly wordArray: WebGLVertexArrayObject;
  private readonly tints = { light: LOOK.light.tints.flatMap(rgb), dark: LOOK.dark.tints.flatMap(rgb) };

  constructor(
    private readonly card: Card,
    private readonly air: Air,
  ) {
    const { gl } = card;
    this.word = card.make(WORD_VERTEX, FRAGMENT);
    const lay = (buffer: WebGLBuffer, parts: number[]) => {
      const array = gl.createVertexArray(),
        stride = parts.reduce((a, b) => a + b, 0) * 4;
      gl.bindVertexArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      parts.reduce((from, size, k) => {
        gl.enableVertexAttribArray(k);
        gl.vertexAttribPointer(k, size, gl.FLOAT, false, stride, from);
        return from + size * 4;
      }, 0);
      gl.bindVertexArray(null);
      return array;
    };
    this.wordBuffer = gl.createBuffer();
    this.wordArray = lay(this.wordBuffer, [2, 3]);
  }

  size(width: number, height: number, fine: number) {
    this.width = width;
    this.height = height;
    this.fine = fine;
  }

  /** Sows the grains of the word in its letters, where the page draws them: each with its place, in the word's size. */
  sowWord(letters: { text: string; at: number }[], half: number, base: number, font: string) {
    const { gl } = this.card,
      size = 110,
      sheet = document.createElement("canvas"),
      r = seeded(9);
    const w = (sheet.width = Math.ceil((half * 2 + 0.6) * size)),
      h = (sheet.height = 2 * size),
      g = sheet.getContext("2d", { willReadFrequently: true });
    if (!g) return;
    g.font = `300 ${size}px ${font}`;
    for (const { text, at } of letters) g.fillText(text, w / 2 + (at - half) * size, h / 2 + base * size);
    const { data } = g.getImageData(0, 0, w, h),
      inside: number[] = [];
    for (let i = 0; i < w * h; i++) if (data[i * 4 + 3] > 140) inside.push(i);
    if (!inside.length) return;
    const all = new Float32Array(LETTERS * 5);
    for (let i = 0; i < LETTERS; i++) {
      const at = inside[Math.floor(r() * inside.length)];
      all.set(
        [((at % w) + r() - w / 2) / size, (Math.floor(at / w) + r() - h / 2) / size, r(), r(), 1.3 + r() * 0.9],
        i * 5,
      );
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.wordBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, all, gl.STATIC_DRAW);
    this.half = half;
    this.letters = LETTERS;
  }

  private begin(made: Program, time: number) {
    const { gl } = this.card,
      { u, program } = made,
      look = this.dark ? LOOK.dark : LOOK.light;
    this.card.over();
    gl.useProgram(program);
    this.air.give(made);
    gl.uniform3fv(u.uTint, this.dark ? this.tints.dark : this.tints.light);
    gl.uniform1f(u.uGain, look.gain);
    gl.uniform1f(u.uGrow, look.grow);
    gl.uniform1f(u.uLight, look.light);
    gl.uniform1f(u.uFine, this.fine);
    gl.uniform1f(u.uTime, time);
  }

  drawWord(time: number, { x, y, size, gone, hover, pointer, near }: WordGrains) {
    if (!this.letters || (!(gone > 0 && gone < 1) && hover < 0.004)) return;
    const { gl } = this.card,
      { u } = this.word;
    this.begin(this.word, time);
    gl.uniform2f(u.uView, this.width, this.height);
    gl.uniform3f(u.uWord, x, y, size);
    gl.uniform1f(u.uHalf, this.half);
    gl.uniform1f(u.uGone, gone);
    gl.uniform1f(u.uNear, near);
    gl.uniform1f(u.uHover, hover);
    gl.uniform1f(u.uPointer, pointer);
    gl.bindVertexArray(this.wordArray);
    gl.drawArrays(gl.POINTS, 0, this.letters);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}
