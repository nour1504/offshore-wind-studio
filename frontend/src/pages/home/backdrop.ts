/**
 * What the projects page is made of: green gas behind bars of fluted glass, that lean by 45 degrees.
 * The gas is computed small, then seen through the bars at the full size of the screen. Seen closer,
 * the bars are the blades of the projects; one of them, the pane, opens by its middle: the same
 * glass, flat and clear, where the chosen project stands.
 */
import { type Card, DITHER, FULL, NOISE, type Program, rgb, UNIT } from "./card";
import { DIAGONAL, same } from "./numbers";

/** The page, then the gas from the thinnest to the thickest */
const COLOURS = {
  light: ["#ffffff", "#d3f0df", "#4fba80", "#17663b"],
  dark: ["#010402", "#08381d", "#1ba556", "#8ff5bd"],
} as const;

/** The gas is computed a little past the edges of the page: a bar shows the gas beside it */
const MARGIN = 0.13;
/** Lines of gas, at most: it is soft, more would not show */
const LINES = 760;
/** When the processor draws: the share of the page's lines that the glass is drawn on, then laid on them all */
const FEWER = 0.5;

const GAS = `#version 300 es
precision highp float;
uniform vec2 uSize, uReach, uPan; uniform float uTime;
out vec4 density;
${NOISE}
float cloud(vec2 p) {
  float v = 0., a = .5;
  for (int j = 0; j < 5; j++) { v += a * noise(p); p = p * 2.02 + vec2(1.7, 9.2); a *= .5; }
  return v;
}
void main() {
  vec2 q = (gl_FragCoord.xy / uSize * 2. - 1.) * uReach;
  float t = uTime * .06;
  vec2 b = (q + uPan) * 1.3 + vec2(-t * .9, -t * .3);
  vec2 w = vec2(cloud(b * 1.1 + vec2(0., t)), cloud(b * 1.1 + vec2(5.2, 1.3) - t));
  // the gas, and the thin threads in it
  density = vec4(cloud(b + 1.9 * w), cloud((q + uPan * 1.5) * 3.4 + 2.6 * w + vec2(-t * 1.7, t * .7)), 0., 1.);
}`;

const BARS = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D uGas; uniform vec2 uSize, uView, uReach; uniform float uZoom, uFine, uVeil;
uniform vec3 uPage, uC1, uC2, uC3; uniform bool uDark;
uniform vec4 uBars; // where the bars start, their width, how far the pane pushes those on its right, their scale
uniform vec4 uPane; // its left and right edges, how open it is, how much of the names shows
uniform vec3 uLight; // the light under the pointer: where, how strong, how wide
uniform vec2 uLine; // the line of the names: where, how wide
out vec4 colour;
const float D = ${DIAGONAL};
${DITHER}
// the gas seen through the glass; calm: without its threads
vec3 seen(vec2 g, float shade, float calm) {
  if (uDark) {
    float d = smoothstep(.26, .76, g.x) * (1. - .25 * calm), thread = smoothstep(.5, .85, g.y) * smoothstep(.28, .66, g.x) * (1. - calm);
    vec3 c = mix(mix(uC1, uC2, smoothstep(.42, .86, g.x) * (1. - .25 * calm)), uC3, thread * .8);
    return mix(uPage, c * shade, clamp((.27 + .73 * d) * 1.12, 0., 1.));
  }
  float d = smoothstep(.27, .80, g.x) * (1. - .25 * calm), thread = smoothstep(.48, .82, g.y) * smoothstep(.34, .66, g.x) * (1. - calm);
  vec3 c = mix(uPage, uC1, smoothstep(0., .34, d));
  c = mix(c, uC2, smoothstep(.26, .80, d) * .92);
  c = mix(c, uC3, clamp(smoothstep(.62, 1., d) * .62 + thread * .55, 0., 1.));
  // the shade of a bar is green, never grey
  return c * mix(vec3(.76, .905, .83), vec3(1.), clamp(shade, 0., 1.));
}
// the bar under a point: its left edge, its width, 1 for the pane
vec3 barAt(float s) {
  if (s >= uPane.x && s < uPane.y) return vec3(uPane.x, uPane.y - uPane.x, 1.);
  float from = uBars.x + (s < uPane.x ? 0. : uBars.z);
  return vec3(from + floor((s - from) / uBars.y) * uBars.y, uBars.y, 0.);
}
vec3 glass(vec2 p, float s, vec3 bar) {
  // the pane is a bar like the others, stretched by its middle: the same edges, and plain between them
  float a = s - bar.x, b = bar.x + bar.y - s, open = bar.z * uPane.z;
  float f = bar.z < .5 ? a / uBars.y : a < b ? min(a / uBars.y, .5) : 1. - min(b / uBars.y, .5);
  float plain = open > 0. ? open * smoothstep(.10, 1., min(a, b) / uBars.y) : 0., names = 0.;
  if (uPane.w > 0.) { float away = (p.y - uLine.x) / uLine.y; names = (1. - open) * uPane.w * exp(-away * away); }
  float calm = max(plain, names * .75);
  vec2 q = p / uView.y / uZoom + vec2(D) * (f - .5) * .16;
  vec2 g = textureLod(uGas, q / uReach * .5 + .5, plain * 2.6 + names * 1.4).rg;
  vec3 c = seen(g, .74 + .42 * f - .3 * smoothstep(.88, 1., f), calm);
  if (plain > 0.) {
    float v = smoothstep(.26, .74, g.x);
    c = uDark ? mix(c, mix(uPage, uC1, .45 + .55 * v), plain * .42) : mix(c, mix(uPage, uC1, .35 + .65 * v), plain * .46);
  }
  if (uLight.y > 0.) {
    // the bar under the pointer takes some light
    float away = (bar.x + .5 * bar.y - uLight.x) / uLight.z, lit = (1. - open) * uLight.y * exp(-away * away);
    c = uDark ? c * (1. + .55 * lit) + uC2 * .07 * lit : mix(c, vec3(1.), lit * .42);
  }
  if (uDark) {
    vec2 away = p / uView * vec2(1.1, 1.);
    c = mix(c, uPage, pow(min(length(away) * 1.35, 1.), 2.2) * .42);
  }
  return c;
}
void main() {
  vec2 p = (gl_FragCoord.xy / uSize - .5) * uView;
  float s = (p.x + p.y) * D / uBars.w, reach = .5 / uFine / uBars.w;
  vec3 bar = barAt(s), c = glass(p, s, bar);
  // where two bars meet, the edge is smoothed over a pixel
  float left = bar.z < .5 && s >= uPane.y ? max(bar.x, uPane.y) : bar.x, right = bar.z < .5 && s < uPane.x ? min(bar.x + bar.y, uPane.x) : bar.x + bar.y;
  if (s - left < reach) { float at = left - .01 * reach; c = mix(glass(p, at, barAt(at)), c, .5 + .5 * (s - left) / reach); }
  else if (right - s < reach) { float at = right + .01 * reach; c = mix(glass(p, at, barAt(at)), c, .5 + .5 * (right - s) / reach); }
  // at the top, the page clears under its head
  float down = uView.y * .5 - p.y;
  if (down < 150.) c = mix(c, uPage, uVeil * (1. - smoothstep(0., 150., down)) * (1. - .35 * smoothstep(0., 70., down)));
  colour = vec4(c + (dither(gl_FragCoord.xy) - .5) / 255., 1.);
}`;

export class Backdrop {
  /** How much closer than at rest the bars are seen */
  zoom = 1;
  /** Where the gas is looked at, in heights of the page */
  readonly pan: [number, number] = [0, 0];
  readonly bars: [number, number, number, number] = [0, 60, 0, 1];
  readonly pane: [number, number, number, number] = [0, 60, 0, 0];
  readonly light: [number, number, number] = [0, 0, 60];
  readonly line: [number, number] = [0, 100];
  dark = false;
  /** Half the page across the bars, in its pixels */
  half = 0;
  private width = 1;
  private height = 1;
  private fine = 1;
  private reach: [number, number] = [1, 1];
  private small: [number, number] = [2, 2];
  private readonly gas: Program;
  private readonly glass: Program;
  private readonly field: WebGLTexture;
  private readonly frame: WebGLFramebuffer;
  /** The page on fewer points, when the processor draws */
  private readonly sheet: { frame: WebGLFramebuffer; colour: WebGLRenderbuffer; width: number; height: number } | null;
  /** What the gas and the glass were drawn with */
  private gasOf: number[] = [];
  private glassOf: number[] = [];
  private readonly colours = { light: COLOURS.light.map(rgb), dark: COLOURS.dark.map(rgb) };

  constructor(private readonly card: Card) {
    const { gl } = card;
    this.gas = card.make(FULL, GAS);
    this.glass = card.make(FULL, BARS);
    this.field = card.texture(UNIT.gas, gl.LINEAR, gl.LINEAR_MIPMAP_LINEAR);
    this.frame = gl.createFramebuffer();
    this.sheet = card.software ? { frame: gl.createFramebuffer(), colour: gl.createRenderbuffer(), width: 0, height: 0 } : null;
  }

  size(width: number, height: number, fine: number) {
    const { sheet, card: { gl, canvas, fractions, software } } = this;
    this.width = width;
    this.height = height;
    this.fine = fine;
    this.half = ((width + height) * DIAGONAL) / 2;
    this.reach = [width / height / 2 + MARGIN, 0.5 + MARGIN];
    const lines = Math.min(height * 0.94, software ? LINES / 2 : LINES);
    this.small = [Math.max(2, Math.round(this.reach[0] * lines)), Math.max(2, Math.round(this.reach[1] * lines))];
    gl.activeTexture(gl.TEXTURE0 + UNIT.gas);
    gl.bindTexture(gl.TEXTURE_2D, this.field);
    const [w, h] = this.small;
    if (fractions) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, w, h, 0, gl.RG, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB10_A2, w, h, 0, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.field, 0);
    if (sheet) {
      sheet.width = Math.round(canvas.width * FEWER);
      sheet.height = Math.round(canvas.height * FEWER);
      gl.bindRenderbuffer(gl.RENDERBUFFER, sheet.colour);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, sheet.width, sheet.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.frame);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, sheet.colour);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.gasOf = this.glassOf = [];
  }

  /** The gas, out of the page: before anything is drawn in it. `fresh`: false when that of the image before will do, unless the eye has moved. */
  prepare(time: number, fresh: boolean) {
    const from = [this.zoom, ...this.pan];
    if (!fresh && same(from, this.gasOf, 1e-4)) return;
    this.gasOf = from;
    const { gl, bare } = this.card, { program, u } = this.gas, [w, h] = this.small;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.useProgram(program);
    gl.bindVertexArray(bare);
    gl.uniform2f(u.uSize, w, h);
    gl.uniform2f(u.uReach, this.reach[0] / this.zoom, this.reach[1] / this.zoom);
    gl.uniform2fv(u.uPan, this.pan);
    gl.uniform1f(u.uTime, time + 14);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0 + UNIT.gas);
    // Seen soft in the pane and under the names only
    const soft = this.pane[2] > 0 || this.pane[3] > 0;
    if (soft) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, soft ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  }

  /** The page: every pixel of it. `fresh`: false when the glass of the image before will do, unless something of it has moved. */
  draw(fresh: boolean) {
    const { sheet, card: { gl, canvas } } = this;
    if (!sheet) {
      this.shine(canvas.width, canvas.height, this.fine);
      return;
    }
    const { width, height, frame } = sheet, from = [...this.gasOf, ...this.bars, ...this.pane, ...this.light, ...this.line, this.dark ? 1 : 0];
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    if (fresh || !same(from, this.glassOf, 0.1)) {
      this.glassOf = from;
      gl.viewport(0, 0, width, height);
      this.shine(width, height, this.fine * FEWER);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, canvas.width, canvas.height, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  /** The gas through the glass, on so many points, `fine` for a pixel of the page. */
  private shine(width: number, height: number, fine: number) {
    const { gl, bare } = this.card, { program, u } = this.glass, colours = this.dark ? this.colours.dark : this.colours.light;
    gl.disable(gl.BLEND);
    gl.useProgram(program);
    gl.bindVertexArray(bare);
    gl.uniform1i(u.uGas, UNIT.gas);
    gl.uniform2f(u.uSize, width, height);
    gl.uniform2f(u.uView, this.width, this.height);
    gl.uniform2f(u.uReach, this.reach[0] / this.zoom, this.reach[1] / this.zoom);
    gl.uniform1f(u.uZoom, this.zoom);
    gl.uniform1f(u.uFine, fine);
    gl.uniform1f(u.uVeil, 0.7);
    gl.uniform1i(u.uDark, this.dark ? 1 : 0);
    [u.uPage, u.uC1, u.uC2, u.uC3].forEach((place, k) => gl.uniform3fv(place, colours[k]));
    gl.uniform4fv(u.uBars, this.bars);
    gl.uniform4fv(u.uPane, this.pane);
    gl.uniform3fv(u.uLight, this.light);
    gl.uniform2fv(u.uLine, this.line);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
