/**
 * The ball of the opening (openingEngine.ts): seven slices on one axis, that open, close again and
 * become the rounded square of the logo. The graphics card draws it as a mesh: only what is seen is
 * lit, once per pixel, and its edges are smoothed by the card. A ray followed through the same shape
 * for every pixel costs a laptop ten times as much.
 *
 * Unit: half the logo; y up; the eye looks along -z.
 */
import { BALL_LIGHT, ballFaces, rowsOf, SLICE, sliceRow, SLICES } from "../ui/ball";

/** How the ball is at one instant. */
export interface Pose {
  /** Its half size, in pixels of the canvas */
  half: number;
  /** How it is turned: a rotation, row by row */
  turn: number[];
  /** Its roundness: 2 a ball … 5 the rounded square of the logo */
  round: number;
  /** 1 seven slices … 0 a single body */
  sliced: number;
  /** How far apart the slices are: 0 closed … 1 nothing left of them */
  gap: number;
  /** How much of the sea of the logo shows */
  sea: number;
  /** 0 lit … 1 the plain colours of the logo */
  flat: number;
  /** How much nearer parts look larger */
  depth: number;
}

const ARC = 15; // rows of the rounded edge of a slice, on each side
const ROWS = rowsOf(ARC);
const AROUND = 129; // points of a row, the last one on the first
const LOW = `const float SLICE = ${SLICE.toFixed(7)}; const float TOP = ${((SLICES - 1) / 2).toFixed(1)};`;

// The shape: distance to it, seen from the ball (q, its axis along y)
const SHAPE = `
uniform float uRound, uSliced, uGap;
${LOW}
float body(vec3 q) {
  q = abs(q) + 1e-4;
  float m = max(q.x, max(q.y, q.z));
  q /= m;
  return m * pow(pow(q.x, uRound) + pow(q.y, uRound) + pow(q.z, uRound), 1. / uRound) - 1.;
}
// a slice: its radius, half its height, the radius of its edge
vec3 cut(float i) {
  float y = i * SLICE, h = SLICE * .5 * (1. - uGap);
  return vec3(sqrt(max(0., 1.03 - y * y)) * (1. - .05 * uGap), h, h * .94);
}
float slice(float around, float y, float i) {
  vec3 c = cut(i);
  vec2 d = vec2(around - c.x, abs(y - i * SLICE) - c.y) + c.z;
  return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - c.z;
}
float shape(vec3 q) {
  if (uSliced <= 0.) return body(q);
  float around = length(q.xz), i = clamp(floor(q.y / SLICE + .5), -TOP, TOP), side = q.y > i * SLICE ? 1. : -1.;
  float d = min(slice(around, q.y, i), slice(around, q.y, clamp(i + side, -TOP, TOP)));
  if (uSliced >= 1.) return d;
  // far from the slices the one on the other side may be the nearest
  return mix(body(q), min(d, slice(around, q.y, clamp(i - side, -TOP, TOP))), uSliced);
}`;

/**
 * Each point is known from its number: its slice, its row, its place around the axis. As long as the
 * slices are whole they are drawn as they are; as they melt into one body, the same rows are brought
 * from outside onto the shape (straight to the axis; for the two end slices, to the end of it).
 */
const VERTEX = `#version 300 es
precision highp float; precision highp int;
uniform mat3 uTurn; uniform float uView, uDepth;
out vec3 vAt, vOut;
${SHAPE}${sliceRow(ARC)}
void main() {
  int row = gl_VertexID / ${AROUND};
  float a = float(gl_VertexID % ${AROUND}) * 6.283185307 / ${(AROUND - 1).toFixed(1)};
  float i = float(row / ${ROWS}) - TOP;
  int r = row % ${ROWS};
  vec2 round = vec2(cos(a), sin(a));
  vec3 q, n = vec3(0.);
  if (uSliced >= 1.) {
    vec2 p, edge;
    sliceRow(r, cut(i), p, edge);
    q = vec3(round.x * p.x, i * SLICE + p.y, round.y * p.x);
    n = vec3(round.x * edge.x, edge.y, round.y * edge.x);
  } else {
    // the last row of a slice is the first one of the next, to the bit: no light between them
    float s = float(r) / ${(ROWS - 1).toFixed(1)};
    vec3 from = vec3(0., r == ${ROWS - 1} ? (i + .5) * SLICE : (i - .5 + s) * SLICE, 0.), way = vec3(round.x, 0., round.y);
    if (abs(i) == TOP) {
      // more rows near its edge, where the corner of the square comes
      float up = i > 0. ? s : s - 1.;
      up *= 1.570796327 * abs(up);
      from.y = sign(i) * (TOP - .5) * SLICE;
      way = vec3(way.x * cos(up), sin(up), way.z * cos(up));
    }
    float far = 1.6;
    for (int k = 0; k < 24; k++) far -= .9 * shape(from + way * far);
    q = from + way * far;
  }
  vAt = q; vOut = n;
  vec3 p = uTurn * q;
  float w = 1. - uDepth * p.z;
  gl_Position = vec4(p.xy / uView, -.4 * p.z * w, w);
}`;

// All that is lit is seen from the ball: its points, its light, the eye
const FRAGMENT = `#version 300 es
precision highp float; precision highp int;
uniform mat3 uTurn; uniform float uView, uDepth, uSea, uFlat; uniform vec2 uSize;
centroid in vec3 vAt, vOut; out vec4 colour;
const vec3 GREEN = vec3(23., 102., 59.) / 255., DEEP = vec3(14., 77., 44.) / 255.;
${SHAPE}${BALL_LIGHT}
// the way out of the shape, as its slices melt into one body: out of that body, and out of the nearest slice
vec3 outward(vec3 q) {
  vec3 a = abs(q) + 1e-4;
  a /= max(a.x, max(a.y, a.z));
  vec3 whole = sign(q) * pow(a, vec3(uRound - 1.)) * pow(pow(a.x, uRound) + pow(a.y, uRound) + pow(a.z, uRound), 1. / uRound - 1.);
  if (uSliced <= 0.) return normalize(whole);
  float around = length(q.xz), i = clamp(floor(q.y / SLICE + .5), -TOP, TOP), next = clamp(i + (q.y > i * SLICE ? 1. : -1.), -TOP, TOP);
  if (slice(around, q.y, next) < slice(around, q.y, i)) i = next;
  vec3 c = cut(i);
  float up = q.y - i * SLICE;
  vec2 d = vec2(around - c.x, abs(up) - c.y) + c.z;
  d = max(d.x, d.y) > 0. ? normalize(max(d, 0.)) : d.x > d.y ? vec2(1., 0.) : vec2(0., 1.);
  return normalize(mix(whole, vec3(q.x * d.x / around, sign(up) * d.y, q.z * d.x / around), uSliced));
}
void main() {
  vec3 q = vAt, c = mix(GREEN, DEEP, uSea * smoothstep(.004, -.004, (uTurn * q).y + .1875));
  if (uFlat < 1.) {
    vec3 eye = normalize(vec3((gl_FragCoord.xy / uSize * 2. - 1.) * uView * uDepth, -1.)) * uTurn, n;
    if (uSliced >= 1.) n = normalize(vOut);
    else {
      for (int k = 0; k < 2; k++) q += eye * .8 * shape(q);
      n = outward(q);
    }
    c = clamp(mix(lit(c, vec3(1.46, 1.40, 1.36), q, n, eye, uTurn, uSliced < 1. ? 2. : 1.2), c, uFlat), 0., 1.);
  }
  colour = vec4(c, 1.);
}`;

const UNIFORMS = ["uTurn", "uView", "uDepth", "uRound", "uSliced", "uGap", "uSea", "uFlat", "uSize"] as const;

export class Ball {
  /** Where it is drawn: a square, the ball in its middle */
  readonly canvas = document.createElement("canvas");
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null> | null = null;
  private smooth: WebGLFramebuffer | null = null;
  private store: WebGLRenderbuffer[] = [];

  /** The ball, its program being compiled out of the page's way where the browser can; null without WebGL 2. */
  static make(): Ball | null {
    try {
      return new Ball();
    } catch {
      return null;
    }
  }

  private constructor() {
    // smoothed here (size) rather than by the canvas, which does without on some graphics cards
    const gl = this.canvas.getContext("webgl2", { antialias: false, depth: false, premultipliedAlpha: true });
    if (!gl) throw new Error("no WebGL 2");
    this.gl = gl;
    this.program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(this.program, shader);
    }
    gl.linkProgram(this.program);
  }

  /** Resolves once its program is compiled, or after `limit` ms. */
  compiled(limit: number) {
    const { gl, program } = this;
    const parallel = gl.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null;
    const asked = performance.now();
    return new Promise<void>((done) => {
      const look = () => {
        if (!parallel || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR) || performance.now() - asked > limit) done();
        else window.setTimeout(look, 16);
      };
      look();
    });
  }

  /** Makes its mesh; false when the graphics card cannot draw it. */
  prepare() {
    const { gl, program } = this;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    this.u = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]));
    gl.useProgram(program);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ballFaces(ROWS, AROUND), gl.STATIC_DRAW);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    this.smooth = gl.createFramebuffer();
    this.store = [gl.createRenderbuffer(), gl.createRenderbuffer()];
    return true;
  }

  /** Sets the side of its canvas, in pixels. */
  size(side: number) {
    const { gl, canvas, store: [colour, depth] } = this;
    canvas.width = canvas.height = side;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.smooth);
    for (const [buffer, format, point] of [[colour, gl.RGBA8, gl.COLOR_ATTACHMENT0], [depth, gl.DEPTH_COMPONENT16, gl.DEPTH_ATTACHMENT]] as const) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, format, side, side);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, buffer);
    }
    gl.viewport(0, 0, side, side);
  }

  draw(pose: Pose) {
    const { gl, u, canvas: { width: side } } = this;
    if (!u) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.smooth);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (pose.half >= 1) {
      gl.uniformMatrix3fv(u.uTurn, true, pose.turn);
      gl.uniform1f(u.uView, side / 2 / pose.half);
      gl.uniform2f(u.uSize, side, side);
      gl.uniform1f(u.uDepth, pose.depth);
      gl.uniform1f(u.uRound, pose.round);
      gl.uniform1f(u.uSliced, pose.sliced);
      gl.uniform1f(u.uGap, pose.gap);
      gl.uniform1f(u.uSea, pose.sea);
      gl.uniform1f(u.uFlat, pose.flat);
      // the nearest slice first: what it hides of the others is not lit for nothing
      const each = (ROWS - 1) * (AROUND - 1) * 6, down = pose.turn[7] > 0;
      for (let k = 0; k < SLICES; k++) gl.drawElements(gl.TRIANGLES, each, gl.UNSIGNED_SHORT, 2 * each * (down ? SLICES - 1 - k : k));
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.smooth);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(0, 0, side, side, 0, 0, side, side, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  }

  /** Waits for the graphics card to have drawn all it was given. */
  settle() {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  dispose() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
