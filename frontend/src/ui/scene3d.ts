/**
 * Small WebGL renderer of the 3D view, drawn on demand: orbit camera (drag, shift or right drag,
 * wheel; a press may be taken by the scene instead, see `grab`), opaque then transparent meshes,
 * heights scaled on the GPU, light haze. A mesh is coloured as it is (lines, points, flat
 * triangles), lit by a low sun (surfaces with their normals), or the sea (its depth, the sky and
 * the sun on small waves). Around the box, a décor: a sky darkening upward over a floor that melts
 * into it at the horizon, a soft light under the box and its shadow.
 */
import { prefersReducedMotion } from "../motion";
import { AHEAD, model } from "../pages/project/turbines/turbineModel";
import { linkProgram } from "./webgl";

export type Rgba = [number, number, number, number];
type Rgb = [number, number, number];

/** The sea: its colour near the coast and out at sea, the sky it reflects, the foam along the coast */
export interface SeaTones {
  shallow: Rgb;
  deep: Rgb;
  sky: Rgb;
  foam: Rgb;
}

export interface Mesh {
  /** x, y, z of each vertex (km, z already exaggerated) */
  positions: Float32Array;
  /** r, g, b, a of each vertex, 0 to 1 (none for the sea) */
  colors?: Float32Array;
  mode: "triangles" | "lines" | "points";
  transparent?: boolean;
  /** Higher is drawn later among transparent meshes */
  order?: number;
  /** Not drawn while true (may change between frames) */
  hidden?: boolean;
  /** Diameter of round points, CSS pixels */
  pointSize?: number;
  /** Lit by the sun: the normal of each vertex (z unscaled, or as drawn whatever the exaggeration
      when `fixed`: the relief keeps its own light), the share of light from the sky, the shine, and
      a fine grain on the surface (its frequency, per km) */
  lit?: { normals: Float32Array; ambient: number; shine?: number; grain?: number; fixed?: boolean };
  /** The sea: the depth of each vertex (m) and its colours */
  sea?: { depths: Float32Array; tones: SeaTones };
  /** A sheet of values (the map in relief), lit by its normals: the value of each vertex (its land
      share rides in the alpha of its colour); drawn on it one pixel wide, the cells (first corner,
      size, strength), the coast, and a thin line at each step of value, stronger every `major` */
  sheet?: {
    normals: Float32Array;
    values: Float32Array;
    cells: [number, number, number, number];
    coast: Rgba;
    step: number;
    major: number;
  };
}

/** The décor around the box: the sky (top, horizon), the floor (far, under the box) and the shadow
    of the box (rgb and strength); the box's middle and half sizes (km) and its floor (km). */
interface Decor {
  top: Rgb;
  horizon: Rgb;
  floor: Rgb;
  pool: Rgb;
  shadow: Rgba;
  box: [number, number, number, number];
  base: number;
}

type Kind = "flat" | "lit" | "sea" | "sheet" | "sky" | "ground";
const ATTRIBUTES: Record<Kind, [name: string, size: number][]> = {
  flat: [
    ["position", 3],
    ["color", 4],
  ],
  lit: [
    ["position", 3],
    ["normal", 3],
    ["color", 4],
  ],
  sea: [
    ["position", 3],
    ["depth", 1],
  ],
  sheet: [
    ["position", 3],
    ["normal", 3],
    ["color", 4],
    ["value", 1],
  ],
  sky: [["corner", 2]],
  ground: [["position", 3]],
};

interface Uploaded {
  mesh: Mesh;
  kind: Kind;
  buffers: Map<string, WebGLBuffer>;
  count: number;
}

const HAZE = "float haze = smoothstep(hazeRange.x, hazeRange.y, depth) * 0.35;";
const DITHER = "(fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0";
const PROGRAMS: Record<Kind, [string, string]> = {
  flat: [
    `
attribute vec3 position;
attribute vec4 color;
uniform mat4 matrix;
uniform float zScale;
uniform mediump float pointSize;
varying vec4 tint;
varying float depth;
void main() {
  gl_Position = matrix * vec4(position.xy, position.z * zScale, 1.0);
  gl_PointSize = pointSize;
  tint = color;
  depth = gl_Position.w;
}`,
    `
precision mediump float;
uniform vec3 hazeColor;
uniform vec2 hazeRange;
uniform float pointSize;
varying vec4 tint;
varying float depth;
void main() {
  if (pointSize > 0.0) {
    vec2 c = gl_PointCoord - 0.5;
    if (dot(c, c) > 0.25) discard;
  }
  ${HAZE}
  gl_FragColor = vec4(mix(tint.rgb, hazeColor, haze), tint.a);
}`,
  ],
  lit: [
    `
attribute vec3 position;
attribute vec3 normal;
attribute vec4 color;
uniform mat4 matrix;
uniform float zScale;
uniform mediump float kept;
varying vec4 tint;
varying vec3 facing;
varying vec3 place;
varying float depth;
void main() {
  place = vec3(position.xy, position.z * zScale);
  facing = vec3(normal.xy, normal.z / mix(max(zScale, 0.001), 1.0, kept));
  tint = color;
  gl_Position = matrix * vec4(place, 1.0);
  depth = gl_Position.w;
}`,
    `
precision mediump float;
uniform vec3 hazeColor;
uniform vec2 hazeRange;
uniform vec3 sun;
uniform vec3 eye;
uniform float ambient;
uniform float shine;
uniform float grain;
uniform float kept;
varying vec4 tint;
varying vec3 facing;
varying vec3 place;
varying float depth;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec3 n = normalize(facing);
  // Lit on the side seen, whatever the winding (blades are thin); not the relief, whose normals
  // follow its own exaggeration
  if (kept < 0.5 && dot(n, eye - place) < 0.0) n = -n;
  vec3 c = tint.rgb;
  if (grain > 0.0) c *= 0.93 + 0.14 * (noise(place.xy * grain) * 0.6 + noise(place.xy * grain * 4.1) * 0.4);
  c *= ambient * (0.86 + 0.14 * n.z) + (1.0 - ambient) * max(dot(n, sun), 0.0);
  if (shine > 0.0) c += shine * pow(max(dot(n, normalize(sun + normalize(eye - place))), 0.0), 40.0);
  ${HAZE}
  gl_FragColor = vec4(mix(c, hazeColor, haze), tint.a);
}`,
  ],
  sea: [
    `
attribute vec3 position;
attribute float depth;
uniform mat4 matrix;
uniform float zScale;
varying vec3 place;
varying float below;
varying float far;
void main() {
  place = vec3(position.xy, position.z * zScale);
  below = depth;
  gl_Position = matrix * vec4(place, 1.0);
  far = gl_Position.w;
}`,
    `
precision highp float;
uniform vec3 hazeColor;
uniform vec2 hazeRange;
uniform vec3 sun;
uniform vec3 eye;
uniform float time;
uniform float pixel;
uniform vec3 shallow;
uniform vec3 deep;
uniform vec3 sky;
uniform vec3 foam;
varying vec3 place;
varying float below;
varying float far;
// A small wave: its slope, faded where it is smaller than a few pixels
vec2 wave(vec2 d, float k, float a, float reach) {
  float phase = dot(d, place.xy) * k - time * sqrt(0.00981 * k);
  return d * a * cos(phase) * (1.0 - smoothstep(0.12, 0.4, k * reach * pixel / 6.2832));
}
void main() {
  vec3 v = normalize(eye - place);
  float reach = length(eye - place) / max(0.1, v.z);
  vec2 g = wave(normalize(vec2(0.8, 0.6)), 95.0, 0.022, reach) + wave(normalize(vec2(-0.5, 0.86)), 41.0, 0.03, reach)
    + wave(normalize(vec2(0.95, -0.3)), 63.0, 0.02, reach) + wave(normalize(vec2(0.6, 0.8)), 17.0, 0.028, reach);
  vec3 n = normalize(vec3(-g, 1.0));
  float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 c = mix(mix(shallow, deep, 1.0 - exp(-below / 70.0)), sky, fresnel * 0.55);
  float nh = max(dot(n, normalize(sun + v)), 0.0);
  c += 0.8 * (pow(nh, 160.0) * 0.35 + pow(nh, 14.0) * 0.05) * vec3(1.0, 0.97, 0.9);
  c = mix(c, foam, (1.0 - smoothstep(0.0, 2.5, below)) * 0.28);
  float depth = far;
  ${HAZE}
  gl_FragColor = vec4(mix(c, hazeColor, haze), 1.0);
}`,
  ],
  sheet: [
    `
attribute vec3 position;
attribute vec3 normal;
attribute vec4 color;
attribute float value;
uniform mat4 matrix;
uniform float zScale;
varying vec4 tint;
varying vec3 facing;
varying vec3 place;
varying float level;
varying float depth;
void main() {
  place = vec3(position.xy, position.z * zScale);
  facing = vec3(normal.xy, normal.z / max(zScale, 0.001));
  tint = color;
  level = value;
  gl_Position = matrix * vec4(place, 1.0);
  depth = gl_Position.w;
}`,
    `#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform vec3 hazeColor;
uniform vec2 hazeRange;
uniform vec3 sun;
uniform float ratio;
uniform vec4 cells;
uniform vec4 coast;
uniform vec2 steps;
varying vec4 tint;
varying vec3 facing;
varying vec3 place;
varying float level;
varying float depth;
// How near a line of a regular grid, in pixels (0 on it)
float near(float q) { return abs(fract(q - 0.5) - 0.5) / max(fwidth(q), 1e-5); }
void main() {
  vec3 n = normalize(facing);
  vec3 c = tint.rgb * (0.6 + 0.55 * max(dot(n, sun), 0.0));
  float light = dot(c, vec3(0.3, 0.59, 0.11));
  // The cells of WRF, faded out where they would crowd
  vec2 g = (place.xy - cells.xy) / cells.z;
  vec2 crowd = fwidth(g);
  float cell = (1.0 - smoothstep(0.45 * ratio - 0.5, 0.45 * ratio + 0.5, min(near(g.x), near(g.y)))) * (1.0 - smoothstep(0.06, 0.2, max(crowd.x, crowd.y) * ratio));
  c = mix(c, mix(vec3(1.0), c * 0.55, smoothstep(0.62, 0.8, light)), cell * mix(cells.w, 0.55, smoothstep(0.62, 0.8, light)));
  // The coast: where the land share crosses one half
  float shore = abs(tint.a - 0.5) / max(fwidth(tint.a), 1e-5);
  c = mix(c, coast.rgb, (1.0 - smoothstep(0.7 * ratio - 0.5, 0.7 * ratio + 0.5, shore)) * coast.a);
  // A thin line at each step of value, a stronger one every few, on the slopes only
  float q = level / steps.x;
  float minor = (1.0 - smoothstep(0.5 * ratio - 0.5, 0.5 * ratio + 0.5, near(q))) * (1.0 - smoothstep(0.2, 0.5, fwidth(q)));
  float major = (1.0 - smoothstep(0.75 * ratio - 0.5, 0.75 * ratio + 0.5, near(q / steps.y))) * (1.0 - smoothstep(0.2, 0.5, fwidth(q / steps.y)));
  float slope = smoothstep(0.004, 0.05, 1.0 - abs(n.z));
  c = mix(c, light < 0.42 ? vec3(1.0) : vec3(0.0), max(minor * 0.55, major) * 0.5 * slope);
  ${HAZE}
  gl_FragColor = vec4(mix(c, hazeColor, haze), 1.0);
}`,
  ],
  sky: [
    `
attribute vec2 corner;
varying float height;
void main() { height = corner.y * 0.5 + 0.5; gl_Position = vec4(corner, 0.9999, 1.0); }`,
    `
precision mediump float;
uniform vec3 top;
uniform vec3 horizon;
uniform float level;
varying float height;
void main() {
  float t = clamp((height - level) / max(0.35, 1.0 - level), 0.0, 1.0);
  gl_FragColor = vec4(mix(horizon, top, pow(t, 0.75)) + ${DITHER}, 1.0);
}`,
  ],
  ground: [
    `
attribute vec3 position;
uniform mat4 matrix;
uniform float zScale;
varying vec2 place;
void main() { place = position.xy; gl_Position = matrix * vec4(position.xy, position.z * zScale, 1.0); }`,
    `
precision highp float;
uniform vec3 horizon;
uniform vec3 plain;
uniform vec3 pool;
uniform vec4 shadow;
uniform vec4 box;
varying vec2 place;
void main() {
  vec2 p = place - box.xy, d2 = abs(p) - box.zw;
  float d = length(max(d2, 0.0)) + min(max(d2.x, d2.y), 0.0), s = max(box.z, box.w);
  vec3 c = mix(pool, plain, smoothstep(0.0, 1.1 * s, max(d, 0.0)));
  c = mix(c, shadow.rgb, shadow.a * (1.0 - smoothstep(-0.04 * s, 0.22 * s, d)));
  c = mix(c, horizon, smoothstep(1.6 * s, 9.0 * s, length(p)));
  gl_FragColor = vec4(c + ${DITHER}, 1.0);
}`,
  ],
};

/** The sun of the lit surfaces and of the sea: low in the north-west */
const SUN = normalize([-0.62, 0.62, 0.48]);

type Mat4 = Float32Array;

function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

function perspective(fovy: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovy / 2);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

function lookAt(eye: number[], target: number[], up: number[]): Mat4 {
  const z = normalize([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
  const x = normalize(cross(up, z));
  const y = cross(z, x);
  const out = new Float32Array(16);
  out[0] = x[0];
  out[4] = x[1];
  out[8] = x[2];
  out[1] = y[0];
  out[5] = y[1];
  out[9] = y[2];
  out[2] = z[0];
  out[6] = z[1];
  out[10] = z[2];
  out[12] = -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]);
  out[13] = -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]);
  out[14] = -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]);
  out[15] = 1;
  return out;
}

function cross(a: number[], b: number[]): number[] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalize(v: number[]): number[] {
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
}

export interface Camera {
  azimuth: number;
  elevation: number;
  distance: number;
  target: [number, number, number];
}

/** Vertical angle of view of the scenes, radians */
const FIELD_OF_VIEW = Math.PI / 4.5;

/**
 * The camera at this azimuth and elevation that sees all the points from as close as it can, in a
 * frame of this width/height ratio: the points are centred and fill the frame (less the margin)
 * on the side that binds, top and bottom for a column taller than wide.
 */
export function fitCamera(
  azimuth: number,
  elevation: number,
  points: [number, number, number][],
  aspect: number,
  margin = 0.06,
): Camera {
  // Axes of the camera: w from the target to the eye, r to the right of the frame, u up it, f into it
  const w = [Math.cos(elevation) * Math.sin(azimuth), -Math.cos(elevation) * Math.cos(azimuth), Math.sin(elevation)];
  const r = normalize(cross([0, 0, 1], w));
  const u = cross(w, r);
  const f = [-w[0], -w[1], -w[2]];
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const tanV = Math.tan(FIELD_OF_VIEW / 2) * (1 - margin);
  const tanH = tanV * aspect;
  // Each edge of the frame is a plane through the eye, every point on its inner side: how far
  // forward the eye may stand for each edge
  let top = Infinity,
    bottom = Infinity,
    right = Infinity,
    left = Infinity;
  for (const p of points) {
    const pr = dot(p, r),
      pu = dot(p, u),
      pf = dot(p, f);
    top = Math.min(top, tanV * pf - pu);
    bottom = Math.min(bottom, tanV * pf + pu);
    right = Math.min(right, tanH * pf - pr);
    left = Math.min(left, tanH * pf + pr);
  }
  const forward = Math.min((top + bottom) / (2 * tanV), (right + left) / (2 * tanH));
  const up = (bottom - top) / 2;
  const across = (left - right) / 2;
  const eye = [0, 1, 2].map((k) => across * r[k] + up * u[k] + forward * f[k]);
  // The camera turns around the middle of the points
  const centre = [0, 1, 2].map((k) => points.reduce((sum, p) => sum + p[k], 0) / Math.max(1, points.length));
  const distance = Math.max(1e-3, dot(centre, f) - forward);
  return {
    azimuth,
    elevation,
    distance,
    target: [eye[0] + distance * f[0], eye[1] + distance * f[1], eye[2] + distance * f[2]],
  };
}

interface Program {
  program: WebGLProgram;
  uniforms: Map<string, WebGLUniformLocation | null>;
  attributes: Map<string, number>;
}

export class SceneRenderer {
  private gl: WebGLRenderingContext;
  private programs = new Map<Kind, Program>();
  private meshes: Uploaded[] = [];
  private sky: WebGLBuffer | null = null;
  private ground: { of: Decor; buffer: WebGLBuffer } | null = null;
  private born = performance.now();
  private frame = 0;
  private destroyed = false;
  camera: Camera;
  private dispose: () => void;
  /** Called after each drawn frame with the matrix, e.g. to place HTML labels */
  onFrame: ((matrix: Mat4, width: number, height: number) => void) | null = null;
  /** Asked where a press starts (pixels of the canvas): what it returns follows the pointer until
      the release, instead of the camera */
  grab: ((x: number, y: number) => ((x: number, y: number) => void) | null) | null = null;
  /** The pointer over the canvas without a press (pixels); null when it leaves */
  onPoint: ((at: [number, number] | null) => void) | null = null;
  /** Vertical exaggeration applied to every z, on the GPU */
  zScale = 1;
  /** Background, also the colour of the haze, 0 to 1 */
  background: [number, number, number] = [0.07, 0.08, 0.09];
  /** The décor drawn around the box, or none */
  decor: Decor | null = null;
  /** Bounds of the camera distance for the wheel (zooming out stops at maxDistance) */
  minDistance = 0;
  maxDistance = Infinity;
  /** Called when a hand moves the camera (drag or wheel) */
  onHand: (() => void) | null = null;
  private move = 0;
  /** The attribute locations left on by the last program used, from one image to the next */
  private enabled = new Set<number>();

  constructor(
    private canvas: HTMLCanvasElement,
    camera: Camera,
  ) {
    const gl = canvas.getContext("webgl", { antialias: true, premultipliedAlpha: false, alpha: true });
    if (!gl) throw new Error("WebGL is not available");
    // For the lines drawn on a sheet, one pixel wide whatever the distance
    gl.getExtension("OES_standard_derivatives");
    this.gl = gl;
    this.camera = camera;
    for (const kind of Object.keys(PROGRAMS) as Kind[]) this.programs.set(kind, this.compile(kind));
    this.dispose = this.listen();
  }

  private compile(kind: Kind): Program {
    const gl = this.gl;
    const program = linkProgram(gl, ...PROGRAMS[kind]);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "program");
    const uniforms = new Map<string, WebGLUniformLocation | null>();
    for (let n = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; n >= 0; n--) {
      const name = gl.getActiveUniform(program, n)!.name;
      uniforms.set(name, gl.getUniformLocation(program, name));
    }
    return {
      program,
      uniforms,
      attributes: new Map(ATTRIBUTES[kind].map(([name]) => [name, gl.getAttribLocation(program, name)])),
    };
  }

  private upload(data: Float32Array): WebGLBuffer {
    const gl = this.gl;
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return buffer;
  }

  setMeshes(meshes: Mesh[]) {
    if (this.destroyed) return;
    const gl = this.gl;
    // A mesh already there keeps its buffers: only the new ones go to the graphics card (a level
    // lit, the curtain moved: the terrain is not sent again)
    const kept = new Map(this.meshes.map((item) => [item.mesh, item]));
    this.meshes = meshes
      .filter((mesh) => mesh.positions.length > 0)
      .map((mesh) => {
        const known = kept.get(mesh);
        if (known) {
          kept.delete(mesh);
          return known;
        }
        const kind: Kind = mesh.sea ? "sea" : mesh.sheet ? "sheet" : mesh.lit ? "lit" : "flat";
        const data: Record<string, Float32Array | undefined> = {
          position: mesh.positions,
          color: mesh.colors,
          normal: mesh.lit?.normals ?? mesh.sheet?.normals,
          depth: mesh.sea?.depths,
          value: mesh.sheet?.values,
        };
        const buffers = new Map(
          ATTRIBUTES[kind].flatMap(([name]) => (data[name] ? [[name, this.upload(data[name])] as const] : [])),
        );
        return { mesh, kind, buffers, count: mesh.positions.length / 3 };
      });
    for (const old of kept.values()) old.buffers.forEach((buffer) => gl.deleteBuffer(buffer));
    this.request();
  }

  /** Moves the camera smoothly to a new view (at once when animations are reduced). */
  animateTo(target: Camera, duration = 650) {
    cancelAnimationFrame(this.move);
    const from = { ...this.camera, target: [...this.camera.target] as [number, number, number] };
    if (prefersReducedMotion() || duration <= 0) {
      this.camera = { ...target, target: [...target.target] as [number, number, number] };
      this.request();
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      if (this.destroyed) return;
      const t = Math.min(1, (now - start) / duration);
      const e = 1 - Math.pow(1 - t, 3);
      const lerp = (a: number, b: number) => a + (b - a) * e;
      this.camera = {
        azimuth: lerp(from.azimuth, target.azimuth),
        elevation: lerp(from.elevation, target.elevation),
        distance: lerp(from.distance, target.distance),
        target: [
          lerp(from.target[0], target.target[0]),
          lerp(from.target[1], target.target[1]),
          lerp(from.target[2], target.target[2]),
        ],
      };
      this.request();
      if (t < 1) this.move = requestAnimationFrame(step);
    };
    this.move = requestAnimationFrame(step);
  }

  private spin = 0;

  /** Turns the camera slowly around its target (a turn a minute), or stops. */
  orbit(on: boolean) {
    cancelAnimationFrame(this.spin);
    this.spin = 0;
    if (!on || prefersReducedMotion()) return;
    let last = performance.now();
    const turn = (now: number) => {
      if (this.destroyed) return;
      this.camera = { ...this.camera, azimuth: this.camera.azimuth + ((now - last) / 60000) * 2 * Math.PI };
      last = now;
      this.request();
      this.spin = requestAnimationFrame(turn);
    };
    this.spin = requestAnimationFrame(turn);
  }

  request() {
    if (this.destroyed || this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  private eye(): number[] {
    const c = this.camera;
    return [
      c.target[0] + c.distance * Math.cos(c.elevation) * Math.sin(c.azimuth),
      c.target[1] - c.distance * Math.cos(c.elevation) * Math.cos(c.azimuth),
      c.target[2] + c.distance * Math.sin(c.elevation),
    ];
  }

  matrix(width: number, height: number): Mat4 {
    const c = this.camera;
    const projection = perspective(FIELD_OF_VIEW, width / Math.max(1, height), c.distance / 200, c.distance * 20);
    return multiply(projection, lookAt(this.eye(), c.target, [0, 0, 1]));
  }

  /** The eye and the way through a point of the canvas (pixels), in the scene's units (heights exaggerated). */
  ray(x: number, y: number): { eye: number[]; way: number[] } {
    const eye = this.eye();
    const width = this.canvas.clientWidth,
      height = Math.max(1, this.canvas.clientHeight);
    const back = normalize([
      eye[0] - this.camera.target[0],
      eye[1] - this.camera.target[1],
      eye[2] - this.camera.target[2],
    ]);
    const right = normalize(cross([0, 0, 1], back));
    const up = cross(back, right);
    const reach = Math.tan(FIELD_OF_VIEW / 2);
    const sx = ((2 * x) / Math.max(1, width) - 1) * reach * (width / height),
      sy = (1 - (2 * y) / height) * reach;
    return { eye, way: [0, 1, 2].map((k) => -back[k] + right[k] * sx + up[k] * sy) };
  }

  private draw() {
    const gl = this.gl;
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(this.canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * ratio));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clearColor(...this.background, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const matrix = this.matrix(width, height);
    const eye = this.eye();
    // What every program may read; each takes the values it uses
    const shared: Record<string, number | number[]> = {
      zScale: this.zScale,
      hazeColor: this.background,
      hazeRange: [this.camera.distance * 0.75, this.camera.distance * 2.4],
      sun: SUN,
      eye,
      time: (performance.now() - this.born) / 1000,
      pixel: (2 * Math.tan(FIELD_OF_VIEW / 2)) / height,
      ratio,
    };
    const enabled = this.enabled;
    const bind = (kind: Kind, values: Record<string, number | number[]>, buffers: Map<string, WebGLBuffer>) => {
      const { program, uniforms, attributes } = this.programs.get(kind)!;
      gl.useProgram(program);
      gl.uniformMatrix4fv(uniforms.get("matrix") ?? null, false, matrix);
      for (const [name, value] of Object.entries({ ...shared, ...values })) {
        const at = uniforms.get(name);
        if (at === undefined) continue;
        const v = typeof value === "number" ? [value] : value;
        if (v.length === 1) gl.uniform1f(at, v[0]);
        else if (v.length === 2) gl.uniform2f(at, v[0], v[1]);
        else if (v.length === 3) gl.uniform3f(at, v[0], v[1], v[2]);
        else gl.uniform4f(at, v[0], v[1], v[2], v[3]);
      }
      // Locations left on by another program are turned off: their buffer may be gone
      const used = new Set<number>();
      for (const [name, size] of ATTRIBUTES[kind]) {
        const at = attributes.get(name)!,
          buffer = buffers.get(name);
        if (at < 0 || !buffer) continue;
        used.add(at);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0);
      }
      for (const at of enabled) if (!used.has(at)) gl.disableVertexAttribArray(at);
      enabled.clear();
      used.forEach((at) => enabled.add(at));
    };
    // The décor first, behind everything
    const decor = this.decor;
    if (decor) {
      // The ground: a square sixty times the box, uploaded again only for another décor
      if (this.ground?.of !== decor) {
        const [cx, cy, hx, hy] = decor.box,
          r = 60 * Math.max(hx, hy),
          z = decor.base;
        if (this.ground) gl.deleteBuffer(this.ground.buffer);
        this.ground = {
          of: decor,
          buffer: this.upload(
            new Float32Array([
              cx - r,
              cy - r,
              z,
              cx + r,
              cy - r,
              z,
              cx + r,
              cy + r,
              z,
              cx - r,
              cy - r,
              z,
              cx + r,
              cy + r,
              z,
              cx - r,
              cy + r,
              z,
            ]),
          ),
        };
      }
      this.sky ??= this.upload(new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]));
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      const level =
        0.5 + (0.5 * Math.tan(Math.min(1.5, Math.max(-1.5, this.camera.elevation)))) / Math.tan(FIELD_OF_VIEW / 2);
      bind("sky", { top: decor.top, horizon: decor.horizon, level }, new Map([["corner", this.sky]]));
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      bind(
        "ground",
        { horizon: decor.horizon, plain: decor.floor, pool: decor.pool, shadow: decor.shadow, box: decor.box },
        new Map([["position", this.ground.buffer]]),
      );
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.enable(gl.DEPTH_TEST);
    }
    const opaque = this.meshes.filter((m) => !m.mesh.transparent);
    // Transparent sheets: from below when the camera looks down, so that the nearest is last
    const transparent = this.meshes
      .filter((m) => m.mesh.transparent)
      .sort((a, b) => ((a.mesh.order ?? 0) - (b.mesh.order ?? 0)) * (this.camera.elevation >= 0 ? 1 : -1));
    for (const [list, depthWrite] of [
      [opaque, true],
      [transparent, false],
    ] as const) {
      gl.depthMask(depthWrite);
      for (const item of list) {
        const { mesh } = item;
        if (mesh.hidden) continue;
        bind(
          item.kind,
          {
            pointSize: mesh.mode === "points" ? (mesh.pointSize ?? 4) * ratio : 0,
            ...(mesh.lit && {
              ambient: mesh.lit.ambient,
              shine: mesh.lit.shine ?? 0,
              grain: mesh.lit.grain ?? 0,
              kept: mesh.lit.fixed ? 1 : 0,
            }),
            ...mesh.sea?.tones,
            ...(mesh.sheet && {
              cells: mesh.sheet.cells,
              coast: mesh.sheet.coast,
              steps: [mesh.sheet.step, mesh.sheet.major],
            }),
          },
          item.buffers,
        );
        gl.drawArrays(
          mesh.mode === "lines" ? gl.LINES : mesh.mode === "points" ? gl.POINTS : gl.TRIANGLES,
          0,
          item.count,
        );
      }
    }
    gl.depthMask(true);
    this.onFrame?.(matrix, this.canvas.clientWidth, this.canvas.clientHeight);
  }

  private listen(): () => void {
    const canvas = this.canvas;
    let last: { x: number; y: number; pan: boolean } | null = null;
    // A hand on the camera stops any move in progress (the opening turn, a glide to a farm)
    let held: ((x: number, y: number) => void) | null = null;
    const at = (event: PointerEvent): [number, number] => {
      const rect = canvas.getBoundingClientRect();
      return [event.clientX - rect.left, event.clientY - rect.top];
    };
    const down = (event: PointerEvent) => {
      cancelAnimationFrame(this.move);
      const pan = event.shiftKey || event.button === 2;
      held = pan ? null : (this.grab?.(...at(event)) ?? null);
      last = held ? null : { x: event.clientX, y: event.clientY, pan };
      canvas.setPointerCapture(event.pointerId);
    };
    const move = (event: PointerEvent) => {
      if (held) return held(...at(event));
      if (!last) return void this.onPoint?.(at(event));
      const dx = event.clientX - last.x;
      const dy = event.clientY - last.y;
      last = { ...last, x: event.clientX, y: event.clientY };
      const c = this.camera;
      if (last.pan) {
        const scale = c.distance / Math.max(200, canvas.clientHeight);
        c.target = [
          c.target[0] - (dx * Math.cos(c.azimuth) + dy * Math.sin(c.azimuth)) * scale,
          c.target[1] - (dx * Math.sin(c.azimuth) - dy * Math.cos(c.azimuth)) * scale,
          c.target[2],
        ];
      } else {
        c.azimuth -= dx * 0.008;
        c.elevation = Math.min(1.55, Math.max(-0.2, c.elevation + dy * 0.008));
      }
      this.onHand?.();
      this.request();
    };
    const up = () => {
      last = null;
      held = null;
    };
    const leave = () => {
      if (!last && !held) this.onPoint?.(null);
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      cancelAnimationFrame(this.move);
      this.camera.distance = Math.min(
        this.maxDistance,
        Math.max(this.minDistance, this.camera.distance * Math.exp(event.deltaY * 0.0012)),
      );
      this.onHand?.();
      this.request();
    };
    const menu = (event: Event) => event.preventDefault();
    const resize = new ResizeObserver(() => this.request());
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("pointerleave", leave);
    canvas.addEventListener("wheel", wheel, { passive: false });
    canvas.addEventListener("contextmenu", menu);
    resize.observe(canvas);
    return () => {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("wheel", wheel);
      canvas.removeEventListener("contextmenu", menu);
      resize.disconnect();
    };
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.move);
    cancelAnimationFrame(this.spin);
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.dispose();
    for (const mesh of this.meshes) mesh.buffers.forEach((buffer) => this.gl.deleteBuffer(buffer));
    for (const buffer of [this.sky, this.ground?.buffer]) if (buffer) this.gl.deleteBuffer(buffer);
    this.meshes = [];
    this.onFrame = this.grab = this.onPoint = null;
    this.programs.forEach(({ program }) => this.gl.deleteProgram(program));
  }
}

/** Screen position (pixels) of a point, or null behind the camera. */
export function project(
  matrix: Mat4,
  point: [number, number, number],
  width: number,
  height: number,
): [number, number] | null {
  const [x, y, z] = point;
  const cx = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
  const cy = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
  const cw = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
  if (cw <= 0) return null;
  return [((cx / cw + 1) / 2) * width, ((1 - cy / cw) / 2) * height];
}

/** Builders of meshes from simple shapes; given normals, the mesh is lit (`light`). */
export class MeshBuilder {
  private positions: number[] = [];
  private colors: number[] = [];
  private normals: number[] = [];

  constructor(
    private mode: "triangles" | "lines" | "points",
    private transparent = false,
    private order = 0,
    private light?: Omit<NonNullable<Mesh["lit"]>, "normals">,
  ) {}

  vertex(x: number, y: number, z: number, color: Rgba, normal?: readonly [number, number, number]) {
    this.positions.push(x, y, z);
    this.colors.push(...color);
    if (normal) this.normals.push(...normal);
  }

  line(a: [number, number, number], b: [number, number, number], color: Rgba) {
    this.vertex(...a, color);
    this.vertex(...b, color);
  }

  build(extra: Partial<Mesh> = {}): Mesh {
    const lit = this.light && { ...this.light, normals: new Float32Array(this.normals) };
    return {
      positions: new Float32Array(this.positions),
      colors: new Float32Array(this.colors),
      mode: this.mode,
      transparent: this.transparent,
      order: this.order,
      ...(lit && { lit }),
      ...extra,
    };
  }
}

export function mixTints(a: Rgba, b: Rgba, t: number): Rgba {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
}

/** The colours of the box and of what is around it, by theme: the haze (the horizon of the décor),
    the décor, the walls as glass (clearer upward), the lines of the walls at round heights, the
    edges, the turbines; over the view (CSS) its page, frame, figures, and the ink, plate and rule
    of the names. */
export interface BoxTones {
  background: Rgb;
  decor: Omit<Decor, "box" | "base">;
  glass: Rgba;
  grid: Rgba;
  edge: Rgba;
  turbineBody: Rgba;
  blade: Rgba;
  turbineLine: Rgba;
  page: string;
  frame: string;
  label: string;
  ink: string;
  plate: string;
  rule: string;
}

/** A dark view on a dark page; on a light page a light one with dark lines, as on the map. */
export const BOX_TONES: Record<"dark" | "light", BoxTones> = {
  dark: {
    background: [0.13, 0.15, 0.162],
    decor: {
      top: [0.043, 0.05, 0.056],
      horizon: [0.13, 0.15, 0.162],
      floor: [0.083, 0.094, 0.103],
      pool: [0.118, 0.134, 0.145],
      shadow: [0.03, 0.034, 0.038, 0.78],
    },
    glass: [0.75, 0.82, 0.86, 0.06],
    grid: [0.6, 0.66, 0.7, 0.14],
    edge: [0.7, 0.76, 0.8, 0.42],
    turbineBody: [0.92, 0.94, 0.93, 1],
    blade: [0.97, 0.98, 0.97, 1],
    turbineLine: [0.94, 0.96, 0.95, 0.36],
    page: "rgb(11, 13, 14)",
    frame: "none",
    label: "rgba(205, 214, 220, 0.72)",
    ink: "rgb(232, 238, 235)",
    plate: "rgba(16, 18, 20, 0.82)",
    rule: "rgba(232, 238, 235, 0.28)",
  },
  light: {
    background: [0.985, 0.99, 0.992],
    decor: {
      top: [0.86, 0.885, 0.9],
      horizon: [0.985, 0.99, 0.992],
      floor: [0.94, 0.948, 0.952],
      pool: [0.985, 0.988, 0.99],
      shadow: [0.74, 0.77, 0.78, 0.7],
    },
    glass: [0.1, 0.16, 0.14, 0.05],
    grid: [0, 0, 0, 0.17],
    edge: [0, 0, 0, 0.62],
    turbineBody: [0.3, 0.34, 0.33, 1],
    blade: [0.22, 0.25, 0.24, 1],
    turbineLine: [0.12, 0.15, 0.14, 0.38],
    page: "#dfe4e6",
    frame: "1px solid var(--ows-border)",
    label: "rgba(20, 24, 22, 0.78)",
    ink: "rgb(20, 24, 22)",
    plate: "rgba(255, 255, 255, 0.88)",
    rule: "rgba(20, 24, 22, 0.3)",
  },
};

/** The box of a view (km; floor and top in the units of z, before the view's exaggeration) */
export interface Box {
  west: number;
  east: number;
  south: number;
  north: number;
  floor: number;
  top: number;
}

/** The décor around a box. */
export function decorOf(box: Box, tones: BoxTones): Decor {
  return {
    ...tones.decor,
    box: [
      (box.west + box.east) / 2,
      (box.south + box.north) / 2,
      (box.east - box.west) / 2,
      (box.north - box.south) / 2,
    ],
    base: box.floor,
  };
}

/** The box: its floor outlined and four walls of glass with a line at each round height from
    `from`, every `step`; the walls by pairs of meshes, west, east, south, north (only the two
    far ones are drawn, see boxOverlay). */
export function boxMeshes(box: Box, tones: BoxTones, step: number, from = 0): { meshes: Mesh[]; walls: Mesh[] } {
  const { floor, top } = box;
  const outline = new MeshBuilder("lines");
  const corners: [number, number][] = [
    [box.west, box.south],
    [box.east, box.south],
    [box.east, box.north],
    [box.west, box.north],
  ];
  corners.forEach(([x, y], n) => outline.line([x, y, floor], [...corners[(n + 1) % 4], floor], tones.edge));
  const clearer: Rgba = [tones.glass[0], tones.glass[1], tones.glass[2], 0.012];
  const wall = (x0: number, y0: number, x1: number, y1: number): Mesh[] => {
    const fill = new MeshBuilder("triangles", true, -1);
    const quad: [[number, number, number], Rgba][] = [
      [[x0, y0, floor], tones.glass],
      [[x1, y1, floor], tones.glass],
      [[x1, y1, top], clearer],
      [[x0, y0, top], clearer],
    ];
    for (const v of [0, 1, 2, 0, 2, 3]) fill.vertex(...quad[v][0], quad[v][1]);
    const grid = new MeshBuilder("lines");
    for (let h = from; h <= top + 1e-9; h += step) grid.line([x0, y0, h], [x1, y1, h], tones.grid);
    grid.line([x0, y0, top], [x1, y1, top], tones.edge);
    grid.line([x0, y0, floor], [x0, y0, top], tones.edge);
    grid.line([x1, y1, floor], [x1, y1, top], tones.edge);
    return [fill.build(), grid.build()];
  };
  const walls = [
    ...wall(box.west, box.south, box.west, box.north),
    ...wall(box.east, box.south, box.east, box.north),
    ...wall(box.west, box.south, box.east, box.south),
    ...wall(box.west, box.north, box.east, box.north),
  ];
  return { meshes: [...walls, outline.build()], walls };
}

/** A label of the view: where it points (z before the exaggeration) and what it says */
export interface Label {
  at: [number, number, number];
  text: string;
}

/**
 * Over a box, at each frame: the two far walls drawn, the compass turned with the camera, and the
 * labels: `up` on the far vertical edge (z, text), the distances from the south-west corner every
 * `step` km along the two near edges (`along` writes them, the last with its unit). Each label
 * whole and clear of those placed before it, right of its point or else left of it, or not shown;
 * its width measured once per text, and again once the fonts are in.
 */
export function boxOverlay(
  layer: HTMLElement,
  view: SceneRenderer,
  matrix: Mat4,
  width: number,
  height: number,
  box: Box,
  walls: Mesh[],
  up: { z: number; text: string }[],
  step: number,
  along: (km: number, last: boolean) => string,
  compass?: HTMLElement | null,
) {
  const { west, east, south, north, floor } = box;
  if (compass) compass.style.transform = `rotate(${view.camera.azimuth}rad)`;
  const eastSide = Math.sin(view.camera.azimuth) > 0;
  const northSide = -Math.cos(view.camera.azimuth) > 0;
  const farX = eastSide ? west : east;
  const farY = northSide ? south : north;
  const nearX = eastSide ? east : west;
  const nearY = northSide ? north : south;
  walls[0].hidden = walls[1].hidden = farX !== west;
  walls[2].hidden = walls[3].hidden = farX !== east;
  walls[4].hidden = walls[5].hidden = farY !== south;
  walls[6].hidden = walls[7].hidden = farY !== north;
  const labels: Label[] = up.map(({ z, text }) => ({ at: [farX, nearY, z], text }));
  const marks = (span: number) => {
    const values: number[] = [];
    for (let v = step; v <= span + 1e-9; v += step) values.push(v);
    return values;
  };
  const xs = marks(east - west);
  const ys = marks(north - south);
  xs.forEach((v, n) => labels.push({ at: [west + v, nearY, floor], text: along(v, n === xs.length - 1) }));
  ys.forEach((v, n) => labels.push({ at: [nearX, south + v, floor], text: along(v, n === ys.length - 1) }));
  placeLabels(layer, view, matrix, width, height, labels);
}

/** Labels of the view in a layer of spans, placed as boxOverlay says; spans beyond are hidden. */
export function placeLabels(
  layer: HTMLElement,
  view: SceneRenderer,
  matrix: Mat4,
  width: number,
  height: number,
  labels: Label[],
  className = "ows-scene-label",
) {
  while (layer.children.length < labels.length) {
    const span = document.createElement("span");
    span.className = className;
    layer.appendChild(span);
  }
  const placed: { left: number; right: number; top: number; bottom: number }[] = [];
  labels.forEach((label, n) => {
    const span = layer.children[n] as HTMLElement;
    if (span.textContent !== label.text || span.dataset.fonts !== document.fonts.status) {
      span.textContent = label.text;
      span.style.display = "block";
      span.dataset.width = String(span.offsetWidth);
      span.dataset.fonts = document.fonts.status;
    }
    const point = project(matrix, [label.at[0], label.at[1], label.at[2] * view.zScale], width, height);
    const wide = Number(span.dataset.width);
    const x = point ? Math.round(point[0]) : 0;
    const top = point ? Math.round(point[1]) - 6 : -1;
    const free = (left: number) =>
      left >= 0 &&
      left + wide <= width &&
      top >= 0 &&
      top + 12 <= height &&
      !placed.some((r) => left < r.right && left + wide > r.left && top < r.bottom && top + 12 > r.top);
    const left = !point ? null : free(x + 6) ? x + 6 : free(x - 6 - wide) ? x - 6 - wide : null;
    span.style.display = left === null ? "none" : "block";
    if (left === null) return;
    placed.push({ left, right: left + wide, top, bottom: top + 12 });
    span.style.transform = `translate(${left}px, ${top}px)`;
  });
  for (let n = labels.length; n < layer.children.length; n++) (layer.children[n] as HTMLElement).style.display = "none";
}

/** A name over the view on a thin line down to its place; a press calls `onPress`. */
export function sceneTag(name: string, onPress?: () => void): HTMLElement {
  const tag = document.createElement("div");
  tag.className = "ows-scene-tag";
  const plate = document.createElement(onPress ? "button" : "span");
  plate.textContent = name;
  plate.title = name;
  if (onPress) {
    (plate as HTMLButtonElement).type = "button";
    plate.addEventListener("click", onPress);
  }
  const line = document.createElement("div");
  tag.append(plate, line);
  return tag;
}

/** The tags of a layer (sceneTag) at their points, or hidden (null or out of the view): tags that
    would overlap climb on a longer line, one above the other. */
export function placeTags(layer: HTMLElement, points: ([number, number] | null)[], width: number, height: number) {
  const placed: { left: number; right: number; top: number; bottom: number }[] = [];
  // All shown or hidden, then all measured, then all placed: one layout for all of them
  const shown = points.flatMap((point, n) => {
    const tag = layer.children[n] as HTMLElement | undefined;
    if (!tag) return [];
    const inside = point && point[0] > -40 && point[0] < width + 40 && point[1] > 0 && point[1] < height + 40;
    tag.style.display = inside ? "flex" : "none";
    return inside ? [{ tag, point }] : [];
  });
  const sizes = shown.map(({ tag }) => {
    const plate = tag.firstElementChild as HTMLElement;
    return { half: plate.offsetWidth / 2 + 4, tall: plate.offsetHeight + 4 };
  });
  shown.forEach(({ tag, point }, n) => {
    const line = tag.lastElementChild as HTMLElement;
    const { half, tall } = sizes[n];
    let rise = 30;
    const overlaps = () =>
      placed.some(
        (r) =>
          point[0] - half < r.right &&
          point[0] + half > r.left &&
          point[1] - rise - tall < r.bottom &&
          point[1] - rise > r.top,
      );
    while (overlaps() && rise < 30 + 8 * tall) rise += tall;
    placed.push({
      left: point[0] - half,
      right: point[0] + half,
      top: point[1] - rise - tall,
      bottom: point[1] - rise,
    });
    line.style.height = `${rise}px`;
    tag.style.transform = `translate(${Math.round(point[0])}px, ${Math.round(point[1])}px) translate(-50%, -100%)`;
  });
}

/** A turbine of a 3D view: its place (km), the height of its foot (km, before the view's
    exaggeration), its hub height and rotor diameter (m; without a diameter, its tower and nacelle
    only), and its widths (km per metre, often more than its heights so that it can be seen). */
export interface Site {
  x: number;
  y: number;
  base: number;
  hub: number;
  rotor: number;
  across: number;
}

/**
 * The turbines of a 3D view (ui/scene3d), lit, all facing `ahead` (upwind, toward the east and the
 * north): heights `up` km per metre (before the view's exaggeration), cut at `ceiling` km. One
 * geometry per size; a line along the tower and each blade keeps them visible from afar. The light
 * from the sky (`ambient`) is more where they stand on colours, to stay white.
 */
export function sceneTurbines(
  sites: Site[],
  o: {
    ahead?: readonly [number, number];
    up: number;
    ceiling?: number;
    ambient?: number;
    tones: { turbineBody: Rgba; blade: Rgba; turbineLine: Rgba };
  },
): Mesh[] {
  const ahead = o.ahead ?? AHEAD;
  const across: [number, number] = [-ahead[1], ahead[0]];
  const ambient = o.ambient ?? 0.55;
  const body = new MeshBuilder("triangles", false, 0, { ambient, shine: 0.28 });
  const blades = new MeshBuilder("triangles", false, 0, { ambient: ambient + 0.05, shine: 0.3 });
  const lines = new MeshBuilder("lines");
  const models = new Map<string, ReturnType<typeof model>>();
  for (const t of sites) {
    const radius = t.rotor / 2;
    const size = 2 * radius || t.hub;
    const key = `${size}:${t.hub}`;
    if (!models.has(key)) models.set(key, model(size, t.hub, Math.PI / 2, { tower: 10, spinner: 8 }));
    const { F, zr } = models.get(key)!;
    // A point of the turbine: metres across the rotor plane, ahead (upwind) and above its foot
    const at = (side: number, front: number, height: number): [number, number, number] => [
      t.x + (side * across[0] + front * ahead[0]) * t.across,
      t.y + (side * across[1] + front * ahead[1]) * t.across,
      Math.min(t.base + height * o.up, o.ceiling ?? Infinity),
    ];
    for (const face of F) {
      const rotor = face.k === "b" || face.k === "s";
      if (radius <= 0 && rotor) continue;
      // The face's normal in the view: widths and heights are not stretched alike (the view
      // divides the height by its exaggeration); thin blades are lit as facing the wind
      const [side, up, front] = face.k === "b" ? [0, 0.3, 1] : face.n;
      const normal: [number, number, number] = [
        side * across[0] + front * ahead[0],
        side * across[1] + front * ahead[1],
        (up * t.across) / o.up,
      ];
      const points = face.p.map(([x, height, y]) => at(x, y, height));
      const mesh = rotor ? blades : body;
      const colour = rotor ? o.tones.blade : o.tones.turbineBody;
      for (let n = 1; n < points.length - 1; n++)
        for (const v of [points[0], points[n], points[n + 1]]) mesh.vertex(...v, colour, normal);
    }
    lines.line(at(0, 0, 0), at(0, 0, t.hub), o.tones.turbineLine);
    if (radius <= 0) continue;
    for (const angle of [90, 210, 330]) {
      const a = (angle * Math.PI) / 180;
      lines.line(at(0, zr, t.hub), at(Math.cos(a) * radius, zr, t.hub + Math.sin(a) * radius), o.tones.turbineLine);
    }
  }
  return [body.build(), blades.build(), lines.build()];
}
