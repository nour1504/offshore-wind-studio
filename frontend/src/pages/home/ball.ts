/**
 * The ball of the opening on the projects page: seven slices, and the one under the pointer comes out
 * like a drawer. Small, it is the help of the page; large, it keeps an empty page company, and its
 * slices come one after the other while a project is imported.
 */
import { clamp, smoothstep } from "../../motion";
import { BALL_LIGHT, ballFaces, rowsOf, SLICE, sliceRow, SLICES } from "../../ui/ball";
import type { Card, Program } from "./card";
import { Aside, type Frame, type Laid } from "./laid";
import { approach, Spring } from "./numbers";
import type { Stage } from "./stage";

const ARC = 6,
  ROWS = rowsOf(ARC),
  AROUND = 65;
const MIDDLE = (SLICES - 1) / 2;
/** How much nearer parts look larger */
const DEPTH = 0.16;
/** How far a slice comes out, and how far a new one comes from */
const DRAWER = 0.56,
  FALL = 1.9;
/** How long its slices take to come to rest, in seconds */
const SETTLES = 1.5;

const SHAPE = `
uniform float uUp[${SLICES}], uSize[${SLICES}]; uniform vec2 uOut[${SLICES}];
// a slice: its radius, half its height, the radius of its edge
vec3 cut(int i) {
  float y = (float(i) - ${MIDDLE.toFixed(1)}) * ${SLICE.toFixed(7)}, h = ${(SLICE * 0.5 * 0.93).toFixed(7)};
  return vec3(sqrt(max(0., 1.03 - y * y)), h, h * .86) * uSize[i];
}
float slice(vec3 q, int i) {
  vec3 c = cut(i);
  if (c.x < .01) return 9.;
  vec2 d = vec2(length(q.xz - uOut[i]) - c.x, abs(q.y - uUp[i]) - c.y) + c.z;
  return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - c.z;
}
float shape(vec3 q) {
  int i = 0;
  for (int k = 1; k < ${SLICES}; k++) if (q.y > .5 * (uUp[k - 1] + uUp[k])) i = k;
  return min(slice(q, i), min(slice(q, max(i - 1, 0)), slice(q, min(i + 1, ${SLICES - 1}))));
}`;

const VERTEX = `#version 300 es
precision highp float; precision highp int;
uniform mat3 uTurn; uniform vec4 uPlace; // its middle in its image, then its scale
centroid out vec3 vAt, vWay; flat out int vSlice;
${SHAPE}${sliceRow(ARC)}
void main() {
  int row = gl_VertexID / ${AROUND}, i = row / ${ROWS};
  float a = float(gl_VertexID % ${AROUND}) * 6.283185307 / ${(AROUND - 1).toFixed(1)};
  vec2 round = vec2(cos(a), sin(a)), p, way;
  sliceRow(row % ${ROWS}, cut(i), p, way);
  vAt = vec3(round.x * p.x + uOut[i].x, uUp[i] + p.y, round.y * p.x + uOut[i].y);
  vWay = vec3(round.x * way.x, way.y, round.y * way.x);
  vSlice = i;
  vec3 v = uTurn * vAt;
  float w = 1. - ${DEPTH} * v.z;
  gl_Position = vec4(uPlace.xy * w + v.xy * uPlace.zw, -.22 * v.z * w, w);
}`;

const FRAGMENT = `#version 300 es
precision highp float; precision highp int;
uniform mat3 uTurn; uniform vec3 uMiddle; uniform float uBright[${SLICES}]; uniform bool uDark; // its middle and its radius, in points
centroid in vec3 vAt, vWay; flat in int vSlice;
out vec4 colour;
${SHAPE}${BALL_LIGHT}
void main() {
  vec3 eye = normalize(vec3((gl_FragCoord.xy - uMiddle.xy) / uMiddle.z * ${DEPTH}, -1.)) * uTurn;
  vec3 paint = (uDark ? mix(vec3(27., 112., 65.), vec3(39., 143., 86.), uBright[vSlice]) : mix(vec3(23., 102., 59.), vec3(36., 142., 84.), uBright[vSlice])) / 255.;
  colour = vec4(clamp(lit(paint, uDark ? vec3(1.20, 1.18, 1.14) : vec3(1.40, 1.34, 1.30), vAt, normalize(vWay), eye, uTurn, 3.4), 0., 1.), 1.);
}`;

/** What every ball of the page shares: its program and its faces */
export class BallKind {
  readonly made: Program;
  readonly faces: WebGLVertexArrayObject;
  /** Of one slice */
  readonly count = (ROWS - 1) * (AROUND - 1) * 6;

  constructor(
    readonly card: Card,
    readonly laid: Laid,
  ) {
    const { gl } = card;
    this.made = card.make(VERTEX, FRAGMENT);
    this.faces = gl.createVertexArray();
    gl.bindVertexArray(this.faces);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ballFaces(ROWS, AROUND), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }
}

export class Ball {
  /** Its middle and its radius, in pixels of the page */
  x = 0;
  y = 0;
  r = 30;
  /** How many of its slices are there */
  full = SLICES;
  /** The pointer does nothing to it */
  still = false;
  /** How far a slice may come out on the right, in radii: the edge of the window may be near */
  room = 1;
  dark = false;
  private readonly image: Aside;
  private frame: Frame = [0, 0, 1, 1];
  private readonly up = new Float32Array(SLICES);
  private readonly out = new Float32Array(SLICES * 2);
  private readonly sizes = new Float32Array(SLICES).fill(1);
  private readonly bright = new Float32Array(SLICES);
  private readonly heights = Array.from({ length: SLICES }, (_, i) => new Spring((i - MIDDLE) * SLICE, 70, 13));
  private readonly drawers = Array.from({ length: SLICES }, () => new Spring(0, 95, 13.5));
  private turn: number[] = [];
  private tilt = 0.33;
  private leanX = 0;
  private leanY = 0;
  /** The slice under the pointer, and how long ago a click opened them all */
  private aimed = -1;
  private burst: number | null = null;
  /** Its picture is the right one, but for its slow breath */
  private drawn = false;
  /** How long ago something touched it, in seconds */
  private quiet = 0;

  /** `ground`: how strong the shade under it is; `rests`: when nothing touches it, one still is enough. */
  constructor(
    private readonly stage: Stage,
    private readonly kind: BallKind,
    unit: number,
    private readonly ground = 0,
    private readonly rests = false,
  ) {
    this.image = new Aside(kind.card, unit, 4);
    this.lean(0);
  }

  private lean(time: number) {
    this.tilt = 0.33 + clamp(this.leanY, -2, 2) * 0.07 + 0.03 * Math.sin(time * 0.5);
    const around = -0.05 * Math.sin(time * 0.37) - clamp(this.leanX, -2, 2) * 0.07;
    const ca = Math.cos(this.tilt),
      sa = Math.sin(this.tilt),
      cb = Math.cos(around),
      sb = Math.sin(around);
    this.turn = [cb, -sb, 0, ca * sb, ca * cb, -sa, sa * sb, sa * cb, ca];
  }

  /** The slice under a point of the page. */
  private below(px: number, py: number): number {
    const { turn: t, r, tilt } = this,
      high = SLICE * 0.5 * r * Math.cos(tilt);
    let found = -1;
    for (let i = 0; i < SLICES; i++) {
      if (this.sizes[i] < 0.5) continue;
      const x = this.out[i * 2],
        y = this.up[i],
        z = this.out[i * 2 + 1],
        w = 1 - DEPTH * (t[6] * x + t[7] * y + t[8] * z),
        wide = Math.sqrt(1.03 - ((i - MIDDLE) * SLICE) ** 2);
      const cx = this.x + ((t[0] * x + t[1] * y + t[2] * z) * r) / w,
        cy = this.y - ((t[3] * x + t[4] * y + t[5] * z) * r) / w;
      const a = (px - cx) / (wide * r),
        face = Math.sqrt(Math.max(0, 1 - a * a)) * wide * Math.sin(tilt) * r;
      if (Math.abs(a) < 1 && py > cy - high - face && py < cy + high + face) found = i;
    }
    return found;
  }

  /** The slices come out one after the other, then go back. */
  open() {
    this.burst = 0;
  }

  step(dt: number) {
    const { pointer: p, time } = this.stage,
      dx = (p.x - this.x) / this.r,
      dy = (p.y - this.y) / this.r,
      far = Math.hypot(dx, dy),
      near = p.inside && !this.still && far < 2.4;
    const under = near ? this.below(p.x, p.y) : -1;
    // between two slices, the last one stays
    if (under >= 0 || !near || far >= 1.5) this.aimed = under;
    this.leanX = approach(this.leanX, near ? dx : 0, 4, dt);
    this.leanY = approach(this.leanY, near ? dy : 0, 4, dt);
    this.lean(time);
    if (this.burst !== null && (this.burst += dt) > 1.5) this.burst = null;
    this.quiet = near || this.burst !== null || this.full < SLICES ? 0 : this.quiet + dt;
    for (let i = 0; i < SLICES; i++) {
      const { aimed, burst } = this,
        there = clamp(this.full - i, 0, 1),
        apart = aimed < 0 ? 0 : Math.sign(i - aimed) * 0.1;
      const since = (burst ?? 0) - i * 0.07,
        opened = burst === null ? 0 : smoothstep(0, 0.12, since) * (1 - smoothstep(0.34, 0.6, since));
      this.heights[i].goal = (i - MIDDLE) * SLICE + apart + 0.012 * Math.sin(time * 0.8 - i * 0.5);
      this.up[i] = this.heights[i].step(dt) + (1 - there) ** 2 * FALL;
      this.drawers[i].goal = Math.max(i === aimed ? 1 : 0, opened);
      const out = this.drawers[i].step(dt) * DRAWER;
      this.out[i * 2] = i % 2 ? Math.min(out, this.room) : -out;
      this.out[i * 2 + 1] = Math.abs(out) * 0.25;
      this.bright[i] = approach(this.bright[i], i === aimed || opened > 0.3 ? 0.75 : 0, 7, dt);
      this.sizes[i] = smoothstep(0, 0.35, there);
    }
  }

  /** In its image, out of the page: before anything is drawn in it. */
  prepare() {
    if (this.rests && this.quiet > SETTLES && this.drawn) return;
    this.drawn = true;
    const {
        kind: {
          card,
          made: { u, program },
          faces,
          count,
        },
        stage: { fine },
        image,
        r,
      } = this,
      { gl } = card;
    const x = this.x * fine,
      y = card.canvas.height - this.y * fine,
      one = r * fine,
      high = this.full < SLICES ? 2.75 : 1.45;
    const left = Math.floor(x - 1.75 * one),
      low = Math.floor(y - 1.45 * one),
      w = Math.ceil(3.5 * one) + 2,
      h = Math.ceil((1.45 + high) * one) + 2;
    this.frame = [left, low, w, h];
    image.begin(w, h);
    gl.useProgram(program);
    gl.uniformMatrix3fv(u.uTurn, true, this.turn);
    gl.uniform4f(u.uPlace, ((x - left) * 2) / w - 1, ((y - low) * 2) / h - 1, (one * 2) / w, (one * 2) / h);
    gl.uniform3f(u.uMiddle, x - left, y - low, one);
    gl.uniform1i(u.uDark, this.dark ? 1 : 0);
    gl.uniform1fv(u.uUp, this.up);
    gl.uniform2fv(u.uOut, this.out);
    gl.uniform1fv(u.uSize, this.sizes);
    gl.uniform1fv(u.uBright, this.bright);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.bindVertexArray(faces);
    // the nearest slice first: what it hides of the others is not lit for nothing
    for (let i = SLICES - 1; i >= 0; i--)
      if (this.sizes[i] > 0.01) gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 2 * count * i);
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    image.end(w, h);
  }

  /** On the page, over its shade. */
  draw(share: number) {
    const {
      kind: { laid, card },
      stage: { fine },
      r,
      dark,
      ground,
    } = this;
    if (share <= 0.003 || r < 1) return;
    if (ground)
      laid.shade(
        this.x * fine,
        card.canvas.height - (this.y + r * 1.42) * fine,
        r * 1.42 * fine,
        r * 0.2 * fine,
        [0.02, 0.16, 0.09, ground * (dark ? 0.7 : 0.26) * smoothstep(0, 3, this.full)],
        share,
      );
    laid.image(this.image, this.frame, share);
  }

  /** Its picture is out of date whatever happens (its size, or the light, is another one). */
  again() {
    this.drawn = false;
  }
}
