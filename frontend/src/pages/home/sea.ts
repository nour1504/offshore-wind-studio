/**
 * The block of sea of a project: a square cut out of the sea, with its ground, and all the wind farms
 * of the project on it, where they are to each other. It is drawn aside, smoothed, then laid on the
 * page. The light comes from the left and stays there when the block turns.
 */
import { clamp, mix, smoothstep } from "../../motion";
import {
  blockMesh,
  closeBand,
  CORNER,
  CORNER_POINT,
  FAR,
  FLOOR,
  GROUND,
  HALF,
  LIFT,
  onPage,
  type Part,
  type Pose,
  WATER,
} from "./block";
import { type Card, DITHER, lightOf, NOISE, type Program, UNIT } from "./card";
import { Facts } from "./facts";
import { type Layout, WIND } from "./farms";
import { Aside, type Frame, type Laid } from "./laid";
import { approach, same, TAU } from "./numbers";
import { HUB, POINT, turbineMesh } from "./turbine";

/** The colours of the water (its top by day and by night, its sides, its edge) and of the layers of the ground */
const TOP = { light: lightOf("#2f7f90"), dark: lightOf("#12697c") };
const SIDES = { uHigh: lightOf("#7fbfcb"), uLow: lightOf("#23687f"), uRim: lightOf("#f3fafa") };
const LAYERS = ["#efe2bd", "#b8976f", "#9a7a59", "#8d6d51", "#6d5040"].map(lightOf);
const BED = LAYERS[0].map((v, i) => mix(v, SIDES.uLow[i], 0.5));
const WHITE = lightOf("#f1f5f4"),
  YELLOW = lightOf("#f1c444");
/** How strong the sun, the sky and the room are, then how lit the sides and the bed */
const LIGHTS = { light: [2.5, 0.8, 0.62, 1, 1], dark: [2.1, 0.3, 0.2, 0.56, 0.6] } as const;

const vec = (v: readonly number[]) => `vec${v.length}(${v.map((n) => n.toFixed(5)).join(", ")})`;
const unit = (v: readonly number[]) => v.map((n) => n / Math.hypot(...v));

/** Where the sun is, and the two sides of what it sees */
const SUN = unit([-9, 13, 8]),
  ACROSS = unit([SUN[2], 0, -SUN[0]]);
const OVER = [0, 1, 2].map((k) => SUN[(k + 1) % 3] * ACROSS[(k + 2) % 3] - SUN[(k + 2) % 3] * ACROSS[(k + 1) % 3]);
/** Half of what the sun sees, in the units of the block */
const SEEN = 7.6;

const EYE = `
uniform vec4 uTurn; // the turn of the block, then the height of the eye: a cosine and a sine each
uniform vec4 uPlace; // its image: scale, then shift
vec3 world(vec3 p) { return vec3(uTurn.x * p.x + uTurn.y * p.z, p.y, uTurn.x * p.z - uTurn.y * p.x); }
vec4 seen(vec3 w) {
  float up = w.y + ${LIFT}, d = 1. - (uTurn.w * up + uTurn.z * w.z) / ${FAR}.;
  return vec4(w.x * uPlace.x + uPlace.z * d, (uTurn.z * up - uTurn.w * w.z) * uPlace.y + uPlace.w * d, 4.5454 * d - 4.3254, d);
}`;

const SHOWN = `
vec3 shown(vec3 c) { c = clamp(c, 0., 1.); return mix(1.055 * pow(c, vec3(.41666)) - .055, c * 12.92, vec3(lessThanEqual(c, vec3(.0031308)))); }`;

/** The light that comes from everywhere: the sky, and a bright room written as a sum of slow waves */
const AROUND = `
const vec3 SUN = ${vec(SUN)}, SUNLIGHT = ${vec(lightOf("#fffaf2").map((v) => v / Math.PI))};
uniform vec3 uLights; // the sun, the sky, the room
vec3 around(vec3 n) {
  vec3 room = vec3(.7513, .8012, .7761) - vec3(.0551, .0541, .0546) * n.x + vec3(.3660, .3542, .3602) * n.y + vec3(.0219, .0227, .0223) * n.z
    - vec3(.0212, .0210, .0211) * n.x * n.y + vec3(.0096, .0099, .0097) * n.y * n.z - vec3(.0412, .0401, .0407) * n.x * n.z
    + vec3(.2052, .2000, .2027) * n.y * n.y + vec3(.0380, .0371, .0376) * (n.x * n.x - n.z * n.z);
  return mix(${vec(lightOf("#dfe9e4").map((v) => v / Math.PI))}, vec3(${(1 / Math.PI).toFixed(5)}), .5 * n.y + .5) * uLights.y + room * uLights.z;
}`;

/** 1 in the sun, 0 in a shade: read at five places, that turn from one pixel to the next */
const SHADE = `
uniform highp sampler2DShadow uShadow;
${DITHER}
float sunny(vec3 w) {
  vec3 at = vec3(dot(w, ${vec(ACROSS)}), dot(w, ${vec(OVER)}), 0.) / ${(SEEN * 2).toFixed(1)} + .5;
  at.z = .5 - dot(w, SUN) / 20. - .00137;
  float a = dither(gl_FragCoord.xy) * ${TAU.toFixed(5)}, c = cos(a) * .0013, s = sin(a) * .0013, lit = 0.;
  ${[0, 1, 2, 3, 4]
    .map((i) => {
      const r = Math.sqrt((i + 0.5) / 5),
        a = i * 2.399963;
      return `lit += texture(uShadow, at + vec3(mat2(c, s, -s, c) * ${vec([Math.cos(a) * r, Math.sin(a) * r])}, 0.));`;
    })
    .join("\n  ")}
  return lit * .2;
}`;

const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aAt; layout(location = 1) in vec3 aSide; // which way its side looks, how deep it is in its layer
uniform float uGrow; // the lines go aside by as much
${EYE}
out vec3 vAt, vWorld, vSide; out float vDeep;
void main() {
  vAt = aAt; vDeep = aSide.z; vWorld = world(aAt); vSide = world(vec3(aSide.x, 0., aSide.y));
  gl_Position = seen(world(aAt + vec3(aSide.x, 0., aSide.y) * uGrow));
}`;

const PLAIN = `#version 300 es
precision mediump float;
uniform vec4 uColour; out vec4 colour;
void main() { colour = uColour; }`;

const LIT_SIDE = `
in vec3 vAt, vSide; in float vDeep;
uniform float uLit; out vec4 colour;
float side() { return uLit * (.84 + .19 * max(0., dot(normalize(vSide), ${vec(unit([-0.62, 0.1, 0.78]))}))); }`;

const GROUND_FRAGMENT = `#version 300 es
precision highp float; precision highp int;
${NOISE}${SHOWN}${LIT_SIDE}
void main() {
  float x = (vAt.x + vAt.z) / ${HALF * 2}., w = (noise(vec2(x * 5., 1.)) - .5) * .09 + (noise(vec2(x * 17., 3.)) - .5) * .03, deep = vDeep / ${GROUND}, u = deep + w;
  vec3 c = ${vec(LAYERS[0])};
  c = mix(c, ${vec(LAYERS[1])}, smoothstep(.115, .13, u));
  c = mix(c, ${vec(LAYERS[2])}, smoothstep(.31, .325, u + w * .8));
  c = mix(c, ${vec(LAYERS[3])}, smoothstep(.56, .575, u - w));
  c = mix(c, ${vec(LAYERS[4])}, smoothstep(.8, .815, u + w * .5));
  c *= .93 + .14 * (noise(vAt.xy * 21. + vAt.zz * 17.) * .6 + noise(vec2(x * 90., vAt.y * 9.)) * .4);
  colour = vec4(shown(c * (1. - .16 * smoothstep(.55, 1., deep)) * side()), 1.);
}`;

const SIDES_FRAGMENT = `#version 300 es
precision highp float; precision highp int;
${NOISE}${SHOWN}${LIT_SIDE}
uniform float uOpaque, uTime; uniform vec3 uHigh, uLow, uRim;
void main() {
  float d = clamp(-vAt.y / ${WATER}, 0., 1.), x = vAt.x - vAt.z;
  vec3 c = mix(uHigh, uLow, pow(d, .8));
  // rays of light that move in the water
  c += uRim * noise(vec2(x * 2.6 + d * .7 + uTime * .18, uTime * .10)) * noise(vec2(x * 5.1 - d * .9 - uTime * .13, 3. + uTime * .07)) * .34 * (1. - d) * (1. - d);
  float a = mix(.95, uOpaque + .12 * d, smoothstep(0., .05, d));
  colour = vec4(shown(mix(uRim, c, smoothstep(0., .04, d)) * side()) * a, a);
}`;

/** The waves of the top: for each, which way it goes, how close its crests are, how high it is, how fast it goes */
const WAVES = Array.from({ length: 8 }, (_, i) => {
  const a = (i * 2.39996 + 0.5 * Math.sin(i * 3.1)) * 0.55 + 0.35,
    close = 3.2 * 1.42 ** i;
  return { x: Math.cos(a), z: Math.sin(a), close, high: 0.86 ** i, pace: 1.1 * Math.sqrt(close), from: i * 1.7 };
});
const DROPS = 6;

const TOP_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vAt, vWorld;
uniform float uWave[${WAVES.length}]; uniform vec4 uDrop[${DROPS}]; // the rings of the pointer: where, since when, how strong
uniform vec3 uWater, uEye;
out vec4 colour;
${AROUND}${SHADE}${SHOWN}
vec2 waves(vec2 p) {
  vec2 g = vec2(0.);
  ${WAVES.map(({ x, z, close, high }, i) => `g += ${vec([x * high, z * high])} * cos(dot(p, ${vec([x * close, z * close])}) + uWave[${i}]);`).join("\n  ")}
  return g;
}
vec2 rings(vec2 p) {
  vec2 g = vec2(0.);
  for (int i = 0; i < ${DROPS}; i++) {
    vec4 q = uDrop[i];
    if (q.w <= .002) continue;
    vec2 d = p - q.xy;
    float r = length(d) + 1e-4, x = r - q.z * 2.3;
    g += d / r * cos(x * 7.5) * exp(-x * x * 4.5) * q.w;
  }
  return g;
}
// what the water reflects: the sky, and the room with a bright panel at the back, another overhead
vec3 mirror(vec3 r) {
  vec3 c = vec3(.570, .627, .599);
  if (r.z < 0.) { vec2 q = r.xy * -11. / r.z; c = mix(c, vec3(.9), smoothstep(-.9, .9, 6. - abs(q.x)) * smoothstep(-.85, .85, 1.5 - abs(q.y - 3.))); }
  if (r.y > 0.) { vec2 q = r.xz * 9. / r.y; c = mix(c, vec3(2.5), smoothstep(-.9, .9, 7. - abs(q.x)) * smoothstep(-.9, .9, 5. - abs(q.y))); }
  return c * uLights.z + uLights.y * ${(1 / Math.PI).toFixed(5)};
}
// the share of the light that a surface reflects, by how rough it is and how it is seen
float share(float rough, float nv) {
  vec4 r = rough * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  return .04 * (r.z - 1.04 * a) + r.w + 1.04 * a;
}
void main() {
  vec2 g = waves(vAt.xz), k = rings(vAt.xz), slope = g * .042 + k * .36, corner = abs(vAt.xz) - ${HALF - CORNER};
  vec3 n = normalize(vec3(-slope.x, 1., -slope.y)), v = normalize(uEye - vWorld);
  float rim = length(max(corner, 0.)) + min(max(corner.x, corner.y), 0.) - ${CORNER};
  vec3 skin = mix(uWater * (1. + .026 * (g.x + g.y) + .34 * (k.x - k.y)), vec3(.78, .93, .93), smoothstep(-.085, -.02, rim) * .75);
  vec3 c = skin * (.96 * SUNLIGHT * uLights.x * max(dot(n, SUN), 0.) * sunny(vWorld + vec3(0., .012, 0.)) + .91 * around(n));
  c += mirror(reflect(-v, n)) * share(.15, max(dot(n, v), 0.));
  c = c * (1. - .55 * (.04 + .96 * pow(1. - v.y, 5.))) + mirror(vec3(-v.x, v.y, -v.z)) * share(.08, v.y) * .47;
  colour = vec4(shown(c) * .93, .93);
}`;

const HEADING = Math.atan2(-WIND[0], -WIND[1]);
/** A turbine where it stands: it rises from the water, and its rotor turns before the wind */
const TURBINE = `
layout(location = 0) in vec3 aAt; layout(location = 1) in vec4 aOut; // its normal, and what it belongs to
layout(location = 2) in vec4 aSpot; // where it stands, where its rotor starts, how late it rises
layout(location = 3) in vec2 aNear; // the pointer near it, and what it has added to its turns
uniform vec3 uTurbine; // how far they are risen, how far the rotors have turned, their size
${EYE}
vec3 turned(vec3 p) { return vec3(p.x * ${Math.cos(HEADING).toFixed(5)} + p.z * ${Math.sin(HEADING).toFixed(5)}, p.y, p.z * ${Math.cos(HEADING).toFixed(5)} - p.x * ${Math.sin(HEADING).toFixed(5)}); }
vec3 stands(out vec3 n) {
  float q = clamp(uTurbine.x * 1.55 - aSpot.w * .55, 0., 1.), k = 1. - q, up = 1. - k * k * k * (1. + 2.2 * q);
  vec3 p = aAt; n = aOut.xyz;
  if (aOut.w > 1.5) {
    float a = uTurbine.y + aNear.y + aSpot.z, c = cos(a), s = sin(a);
    mat2 round = mat2(c, s, -s, c), tilt = mat2(${Math.cos(-0.07).toFixed(5)}, ${Math.sin(-0.07).toFixed(5)}, ${Math.sin(0.07).toFixed(5)}, ${Math.cos(-0.07).toFixed(5)});
    p.xy = round * p.xy; n.xy = round * n.xy;
    p.yz = tilt * p.yz + vec2(${HUB[0]}, ${HUB[1]}); n.yz = tilt * n.yz;
  }
  n = world(turned(n));
  return world(turned(p) * (q < .01 ? 0. : uTurbine.z * (1. + .2 * aNear.x)) + vec3(aSpot.x, (up - 1.) * uTurbine.z * 1.5, aSpot.y));
}`;

const TURBINE_VERTEX = `#version 300 es
precision highp float;
${TURBINE}${AROUND}
centroid out vec3 vWorld, vAround, vSun; centroid out float vBody; // a thin blade is lit where it is, not beside it
void main() {
  vec3 n, w = stands(n), skin = aOut.w > .5 && aOut.w < 1.5 ? ${vec(YELLOW)} : ${vec(WHITE)};
  vWorld = w + n * .012; vBody = aOut.w < 1.5 ? 1. : 0.;
  vAround = skin * around(n) * .96; vSun = skin * SUNLIGHT * uLights.x * max(dot(n, SUN), 0.);
  gl_Position = seen(w);
}`;

const TURBINE_FRAGMENT = `#version 300 es
precision highp float;
centroid in vec3 vWorld, vAround, vSun; centroid in float vBody;
out vec4 colour;
const vec3 SUN = ${vec(SUN)};
${SHADE}${SHOWN}
void main() { colour = vec4(shown(vAround + vSun * (vBody > .5 ? sunny(vWorld) : 1.)), 1.); }`;

const SHADOW_VERTEX = `#version 300 es
precision highp float;
${TURBINE}
void main() {
  vec3 n, w = stands(n);
  gl_Position = vec4(dot(w, ${vec(ACROSS)}) / ${SEEN}, dot(w, ${vec(OVER)}) / ${SEEN}, -.1 * dot(w, ${vec(SUN)}), 1.);
}`;
const SHADOW_FRAGMENT = `#version 300 es
precision lowp float;
void main() {}`;

/** The trail that each turbine leaves on the water: two strokes, one in the other, that fade away */
const TRAIL_VERTEX = `#version 300 es
precision highp float; precision highp int;
layout(location = 2) in vec4 aSpot;
uniform vec2 uTrail; // its length, half its width
${EYE}
out vec2 vAt;
void main() {
  vAt = vec2(mix(-uTrail.y, uTrail.x, float(gl_VertexID & 1)), (float(gl_VertexID >> 1) * 2. - 1.) * uTrail.y);
  gl_Position = seen(world(vec3(aSpot.x, .012, aSpot.y) + vec3(${WIND[0]}, 0., ${WIND[1]}) * vAt.x + vec3(${-WIND[1]}, 0., ${WIND[0]}) * vAt.y));
}`;
const TRAIL_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vAt; uniform vec2 uTrail; uniform float uShare;
out vec4 colour;
void main() {
  float away = vAt.x < 0. ? length(vAt) : abs(vAt.y), soft = fwidth(away) + 1e-5, left = .55 * (1. - clamp(vAt.x / uTrail.x, 0., 1.));
  float a = 1. - (1. - .32 * left * smoothstep(uTrail.y, uTrail.y - soft, away)) * (1. - .5 * left * smoothstep(.5 * uTrail.y + .5 * soft, .5 * uTrail.y - .5 * soft, away));
  colour = vec4(a * uShare);
}`;

/** The turbines of a project on the graphics card, and what the pointer does to them */
export class Field {
  /** How far the rotors have turned, and which farm is under the pointer (-1: none) */
  phase: number;
  aimed = -1;
  readonly count: number;
  readonly fine: boolean;
  /** For each turbine: how near the pointer is, and the turns it added */
  readonly near: Float32Array;
  /** For each farm: its line, what is inside, and how much both show */
  readonly borders: { line: Part; inside: Part; shown: number }[] = [];
  readonly spots: WebGLBuffer;
  readonly nearer: WebGLBuffer;
  readonly lines: WebGLVertexArrayObject;
  readonly bodies: WebGLVertexArrayObject;
  readonly trails: WebGLVertexArrayObject;
  private readonly buffers: WebGLBuffer[];
  private moved = false;

  constructor(
    readonly gl: WebGL2RenderingContext,
    readonly layout: Layout,
    mesh: { points: WebGLBuffer; faces: WebGLBuffer },
  ) {
    const { turbines, farms, size } = layout;
    this.count = turbines.length / 4;
    this.fine = size > 0.62;
    this.near = new Float32Array(this.count * 2);
    this.phase = (this.count * 0.618) % 9;
    const fill = (target: number, data: Float32Array | Uint16Array, use: number) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(target, buffer);
      gl.bufferData(target, data, use);
      return buffer;
    };
    const points: number[] = [],
      faces: number[] = [];
    for (const { border, middle } of farms) {
      const n = border.length,
        first = points.length / CORNER_POINT,
        from = faces.length;
      for (const [x, z, nx, nz] of border) points.push(x, 0.02, z, -nx, -nz, 0, x, 0.02, z, nx, nz, 0);
      closeBand(faces, first, n);
      const inside = faces.length,
        centre = points.length / CORNER_POINT;
      points.push(middle[0], 0.016, middle[1], 0, 0, 0);
      for (const [x, z] of border) points.push(x, 0.016, z, 0, 0, 0);
      for (let i = 0; i < n; i++) faces.push(centre, centre + 1 + i, centre + 1 + ((i + 1) % n));
      this.borders.push({ line: [from, inside - from], inside: [inside, faces.length - inside], shown: 0 });
    }
    gl.bindVertexArray(null);
    this.spots = fill(gl.ARRAY_BUFFER, turbines, gl.STATIC_DRAW);
    this.nearer = fill(gl.ARRAY_BUFFER, this.near, gl.DYNAMIC_DRAW);
    this.lines = gl.createVertexArray();
    gl.bindVertexArray(this.lines);
    const outline = fill(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
    corners(gl);
    const around = fill(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(faces), gl.STATIC_DRAW);
    this.buffers = [this.spots, this.nearer, outline, around];
    const each = (buffer: WebGLBuffer, place: number, size: number) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, size, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(place, 1);
    };
    this.trails = gl.createVertexArray();
    gl.bindVertexArray(this.trails);
    each(this.spots, 2, 4);
    this.bodies = gl.createVertexArray();
    gl.bindVertexArray(this.bodies);
    each(this.spots, 2, 4);
    each(this.nearer, 3, 2);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.points);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, POINT * 4, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, POINT * 4, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.faces);
    gl.bindVertexArray(null);
  }

  /** The rotors turn; near the pointer, a little larger and faster. */
  step(dt: number, touch: readonly [number, number] | null) {
    const { near, count, gl } = this,
      { turbines, size } = this.layout;
    this.phase = (this.phase + (dt * 1.5) / Math.sqrt(Math.max(0.5, size))) % TAU;
    this.borders.forEach((border, i) => {
      border.shown = approach(border.shown, i === this.aimed ? 1 : 0, 8, dt);
    });
    if (!touch && !this.moved) return;
    let most = 0;
    for (let i = 0; i < count; i++) {
      const dx = touch ? turbines[i * 4] - touch[0] : 0,
        dz = touch ? turbines[i * 4 + 1] - touch[1] : 0;
      near[i * 2] = approach(near[i * 2], touch ? Math.exp(-(dx * dx + dz * dz) / (1.1 + size)) : 0, 7, dt);
      near[i * 2 + 1] = (near[i * 2 + 1] + (dt * near[i * 2] * 3.2) / Math.sqrt(Math.max(0.5, size))) % TAU;
      most = Math.max(most, near[i * 2]);
    }
    this.moved = most > 0.002;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.nearer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, near);
  }

  drop() {
    for (const array of [this.lines, this.trails, this.bodies]) this.gl.deleteVertexArray(array);
    for (const buffer of this.buffers) this.gl.deleteBuffer(buffer);
  }
}

/** The points of the block and of the lines, in the array that is bound. */
function corners(gl: WebGL2RenderingContext) {
  for (const place of [0, 1]) {
    gl.enableVertexAttribArray(place);
    gl.vertexAttribPointer(place, 3, gl.FLOAT, false, CORNER_POINT * 4, place * 12);
  }
}

/** A field on the block, and how far its turbines are risen */
export type Shown = readonly [field: Field, rise: number];

export class Sea {
  dark = false;
  readonly facts: Facts;
  private readonly plain: Program;
  private readonly ground: Program;
  private readonly sides: Program;
  private readonly top: Program;
  private readonly turbine: Program;
  private readonly shadow: Program;
  private readonly trail: Program;
  private readonly block: ReturnType<typeof blockMesh> & { array: WebGLVertexArrayObject };
  private readonly meshes: Record<"fine" | "light", { points: WebGLBuffer; faces: WebGLBuffer; count: number }>;
  private readonly shade: { frame: WebGLFramebuffer; size: number };
  private readonly image: Aside;
  private readonly drops = Array.from({ length: DROPS }, () => ({ x: 0, z: 0, since: 9, strength: 0 }));
  private readonly dropped = new Float32Array(DROPS * 4);
  private readonly waves = new Float32Array(WAVES.length);
  private time = 0;
  /** Where its image goes on the page */
  private frame: Frame = [0, 0, 1, 1];
  private look: { turn: number[]; place: number[]; eye: number[] } = { turn: [], place: [], eye: [] };
  /** What its image was drawn with */
  private imageOf: number[] = [];

  constructor(
    private readonly card: Card,
    private readonly laid: Laid,
    samples = 4,
  ) {
    const { gl } = card;
    this.plain = card.make(VERTEX, PLAIN);
    this.ground = card.make(VERTEX, GROUND_FRAGMENT);
    this.sides = card.make(VERTEX, SIDES_FRAGMENT);
    this.top = card.make(VERTEX, TOP_FRAGMENT);
    this.turbine = card.make(TURBINE_VERTEX, TURBINE_FRAGMENT);
    this.shadow = card.make(SHADOW_VERTEX, SHADOW_FRAGMENT);
    this.trail = card.make(TRAIL_VERTEX, TRAIL_FRAGMENT);
    this.facts = new Facts(card, EYE);

    gl.bindVertexArray(null);
    const load = (target: number, data: Float32Array | Uint16Array) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(target, buffer);
      gl.bufferData(target, data, gl.STATIC_DRAW);
      return buffer;
    };
    const kind = (fine: boolean) => {
      const { points, faces } = turbineMesh(fine);
      return {
        points: load(gl.ARRAY_BUFFER, points),
        faces: load(gl.ELEMENT_ARRAY_BUFFER, faces),
        count: faces.length,
      };
    };
    this.meshes = { fine: kind(true), light: kind(false) };
    const mesh = blockMesh(),
      array = gl.createVertexArray();
    gl.bindVertexArray(array);
    load(gl.ARRAY_BUFFER, mesh.points);
    corners(gl);
    load(gl.ELEMENT_ARRAY_BUFFER, mesh.faces);
    gl.bindVertexArray(null);
    this.block = { ...mesh, array };

    const size = card.software ? 768 : 1536,
      shade = card.texture(UNIT.shadow, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT16, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.shade = { frame: gl.createFramebuffer(), size };
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shade.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shade, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.image = new Aside(card, UNIT.block, samples);
  }

  /** The turbines of a project, made ready to be drawn. */
  field(layout: Layout): Field {
    return new Field(this.card.gl, layout, layout.size > 0.62 ? this.meshes.fine : this.meshes.light);
  }

  /** The pointer makes a ring on the water. */
  drop(x: number, z: number, strength: number) {
    Object.assign(
      this.drops.reduce((a, b) => (b.strength < a.strength ? b : a)),
      { x, z, since: 0, strength },
    );
  }

  step(dt: number) {
    this.time += dt * 0.55;
    WAVES.forEach(({ pace, from }, i) => {
      this.waves[i] = (this.time * pace + from) % TAU;
    });
    this.drops.forEach((drop, i) => {
      drop.since += dt;
      drop.strength *= Math.exp(-1.45 * dt);
      this.dropped.set([drop.x, drop.z, drop.since, drop.strength < 0.004 ? 0 : drop.strength], i * 4);
    });
    this.facts.step(dt);
  }

  /** What the block takes of the page: only this is drawn. */
  private place(pose: Pose, fine: number, height: number) {
    const spots: [number, number, number][] = [];
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        spots.push([x * HALF, FLOOR, z * HALF], [x * HALF, 0, z * HALF], [x * 4.7, 1.62, z * 4.7]);
        spots.push([-HALF - 0.97 + x * 0.62, FLOOR, -0.5 + z * 4.8], [0.5 + x * 4.8, FLOOR, HALF + 0.97 + z * 0.62]);
      }
    const seen = spots.map(([x, y, z]) => onPage(pose, x, y, z)),
      xs = seen.map(([x]) => x * fine),
      ys = seen.map(([, y]) => height - y * fine);
    const left = Math.floor(Math.min(...xs)) - 2,
      low = Math.floor(Math.min(...ys)) - 2,
      w = Math.ceil(Math.max(...xs)) + 2 - left,
      h = Math.ceil(Math.max(...ys)) + 2 - low;
    this.frame = [left, low, w, h];
    const { turn, tilt, unit: size } = pose,
      scale = size * fine * 2,
      c = [Math.cos(turn), Math.sin(turn), Math.cos(tilt), Math.sin(tilt)];
    this.look = {
      turn: c,
      place: [scale / w, scale / h, ((pose.x * fine - left) * 2) / w - 1, ((height - pose.y * fine - low) * 2) / h - 1],
      eye: [0, c[3] * FAR - LIFT, c[2] * FAR],
    };
  }

  private readonly seen = ({ u }: Program) => {
    const { gl } = this.card,
      { turn, place } = this.look;
    gl.uniform4fv(u.uTurn, turn);
    gl.uniform4fv(u.uPlace, place);
  };
  private use(made: Program): Program["u"] {
    this.card.gl.useProgram(made.program);
    this.seen(made);
    return made.u;
  }

  /**
   * The block in its image, out of the page: before anything is drawn in it. `fine`: points of the screen for a pixel of
   * the page; `fresh`: false when the image before will do, unless the block has moved.
   */
  prepare(shown: readonly Shown[], pose: Pose, fine: number, fresh: boolean) {
    const from = [
      pose.x,
      pose.y,
      pose.unit,
      pose.turn * 100,
      pose.tilt * 100,
      fine * 100,
      this.card.canvas.height,
      this.dark ? 1 : 0,
      ...shown.map(([, rise]) => rise * 10),
    ];
    if (!fresh && same(from, this.imageOf, 0.25)) return;
    this.imageOf = from;
    const { card, image, block, meshes, shade, dark } = this,
      { gl } = card,
      [sun, sky, room, litSides, litBed] = dark ? LIGHTS.dark : LIGHTS.light;
    this.place(pose, fine, card.canvas.height);
    this.facts.size(pose.unit * fine);
    const [, , w, h] = this.frame;
    const part = ([from, count]: Part) => gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, from * 2);
    const turbines = (u: Program["u"]) => {
      for (const [field, rise] of shown) {
        if (!field.count || rise <= 0) continue;
        gl.uniform3f(u.uTurbine, rise, field.phase, field.layout.size);
        gl.bindVertexArray(field.bodies);
        gl.drawElementsInstanced(
          gl.TRIANGLES,
          (field.fine ? meshes.fine : meshes.light).count,
          gl.UNSIGNED_SHORT,
          0,
          field.count,
        );
      }
    };
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    // what the sun sees
    gl.bindFramebuffer(gl.FRAMEBUFFER, shade.frame);
    gl.viewport(0, 0, shade.size, shade.size);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    turbines(this.use(this.shadow));

    image.begin(w, h);

    let u = this.use(this.turbine);
    gl.uniform3f(u.uLights, sun, sky, room);
    gl.uniform1i(u.uShadow, UNIT.shadow);
    turbines(u);

    gl.bindVertexArray(block.array);
    u = this.use(this.ground);
    gl.uniform1f(u.uLit, litSides);
    part(block.ground);
    u = this.use(this.plain);
    gl.uniform1f(u.uGrow, 0);
    const bed = BED.map((v) => shownAs(v * litBed));
    gl.uniform4f(u.uColour, bed[0], bed[1], bed[2], 1);
    part(block.bed);

    // the water: its far sides, its top, what lies on it, its near sides
    card.over();
    gl.depthMask(false);
    u = this.use(this.sides);
    gl.uniform1f(u.uLit, litSides);
    gl.uniform1f(u.uTime, this.time);
    for (const [name, colour] of Object.entries(SIDES)) gl.uniform3fv(u[name], colour);
    gl.uniform1f(u.uOpaque, 0.9);
    gl.cullFace(gl.FRONT);
    part(block.sides);
    gl.cullFace(gl.BACK);
    gl.depthMask(true);
    u = this.use(this.top);
    gl.uniform3f(u.uLights, sun, sky, room);
    gl.uniform1i(u.uShadow, UNIT.shadow);
    gl.uniform1fv(u.uWave, this.waves);
    gl.uniform4fv(u.uDrop, this.dropped);
    gl.uniform3fv(u.uWater, dark ? TOP.dark : TOP.light);
    gl.uniform3fv(u.uEye, this.look.eye);
    part(block.top);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    u = this.use(this.trail);
    for (const [field, rise] of shown) {
      const { size } = field.layout,
        share = 0.85 * smoothstep(0.55, 1, rise);
      if (!field.count || share <= 0) continue;
      gl.uniform2f(u.uTrail, 10 * mix(0.075, 0.12, smoothstep(0.3, 1, size)), 0.078 * size);
      gl.uniform1f(u.uShare, share);
      gl.bindVertexArray(field.trails);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, field.count);
    }
    const borders = (inside: boolean) => {
      u = this.use(this.plain);
      gl.uniform1f(u.uGrow, inside ? 0 : 0.62 / pose.unit);
      for (const [field, rise] of shown) {
        gl.bindVertexArray(field.lines);
        for (const border of field.borders) {
          const a =
            Math.max(border.shown, field.borders.length > 1 ? 0.34 : 0) *
            smoothstep(0.6, 1, rise) *
            (inside ? 0.13 : 0.92);
          if (a < 0.002) continue;
          gl.uniform4f(u.uColour, a, a, a, a);
          part(inside ? border.inside : border.line);
        }
      }
    };
    borders(true);
    gl.enable(gl.CULL_FACE);
    u = this.use(this.sides);
    gl.uniform1f(u.uOpaque, 0.7);
    gl.bindVertexArray(block.array);
    part(block.sides);
    gl.disable(gl.CULL_FACE);
    borders(false);
    this.facts.draw(this.seen);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.bindVertexArray(null);
    image.end(w, h);
  }

  /** The image on the page, over its shade. */
  draw(pose: Pose, fine: number, share: number) {
    const {
        laid,
        dark,
        card: { canvas },
      } = this,
      size = pose.unit * fine;
    laid.shade(
      pose.x * fine + size * 0.3,
      canvas.height - pose.y * fine - size * 3.9,
      size * 9.4,
      size * 3.7,
      dark ? [0, 0, 0, 0.75] : [0.02, 0.15, 0.09, 0.34],
      share,
    );
    laid.image(this.image, this.frame, share);
  }
}

/** Light as a screen shows it, from 0 to 1. */
const shownAs = (v: number) => {
  const c = clamp(v, 0, 1);
  return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
};
