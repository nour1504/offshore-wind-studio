/**
 * The graphics card of the projects page: one canvas, its WebGL 2 context, and its programs, which
 * it compiles on its side while the page does the rest. Nothing is drawn before all are ready.
 */
import { SOFTWARE } from "../../ui/emblem3d";
import { GAS_GRID } from "./gasGrid";

export interface Program {
  readonly program: WebGLProgram;
  /** Where its uniforms are; empty until it is ready */
  u: Record<string, WebGLUniformLocation | null>;
}

/** The place of each texture among those the card reads at once: each keeps its own. */
export const UNIT = { gas: 0, noise: 1, air: 2, block: 3, shadow: 4, facts: 5, ball: 6, help: 7 } as const;

/** One triangle over the whole view */
export const FULL = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2. - 1., 0., 1.);
}`;

/** A number from 0 to 1 for each pixel, spread evenly: it breaks the steps of a slow change of colour */
export const DITHER = `
float dither(vec2 at) { return fract(52.9829189 * fract(dot(at, vec2(.06711056, .00583715)))); }`;

/**
 * Smooth noise, read from the table of gasGrid.ts and not computed: the same on every card. Each
 * point of the table holds its number and those of its three neighbours: one reading for each noise.
 */
export const NOISE = `
uniform highp sampler2D uNoise;
float noise(vec2 p) {
  vec2 cell = floor(p), f = p - cell;
  vec4 c = texelFetch(uNoise, (ivec2(cell) + ivec2(${-GAS_GRID.x0}, ${-GAS_GRID.y0})) & ${GAS_GRID.size - 1}, 0);
  f = f * f * (3. - 2. * f);
  return mix(mix(c.x, c.y, f.x), mix(c.z, c.w, f.x), f.y);
}`;

let table: Float32Array | undefined;
function noiseTable(): Float32Array {
  if (table) return table;
  const { size, values } = GAS_GRID, text = atob(values);
  const at = (x: number, y: number) => {
    const k = ((y & (size - 1)) * size + (x & (size - 1))) * 2;
    return (text.charCodeAt(k) | (text.charCodeAt(k + 1) << 8)) / 65536;
  };
  table = new Float32Array(size * size * 4);
  for (let y = 0, k = 0; y < size; y++) {
    for (let x = 0; x < size; x++, k += 4) table.set([at(x, y), at(x + 1, y), at(x, y + 1), at(x + 1, y + 1)], k);
  }
  return table;
}

let probe: CanvasRenderingContext2D | null | undefined;
/** Any CSS colour as red, green and blue from 0 to 1 (the build may write #ffffff as #fff: the browser reads it). */
export function rgb(colour: string): [number, number, number] {
  probe ??= document.createElement("canvas").getContext("2d");
  let hex = colour;
  if (probe) {
    probe.fillStyle = "#808080";
    probe.fillStyle = colour;
    hex = String(probe.fillStyle);
  }
  if (!/^#[0-9a-f]{6}$/i.test(hex)) hex = "#808080";
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
}
/** The same as light: what lighting is computed with. */
export const lightOf = (colour: string) => rgb(colour).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];

export class Card {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  /** The processor draws in the card's place: the scene asks for less */
  readonly software: boolean;
  /** It can draw images of fractional numbers */
  readonly fractions: boolean;
  /** Vertices known by their number only */
  readonly bare: WebGLVertexArrayObject;
  private readonly programs: Program[] = [];
  private readonly parallel: { COMPLETION_STATUS_KHR: number } | null;
  private waiting = true;

  /** A card that draws nothing, where the browser has none: what is written on the page works all the same. */
  static blank(): Card {
    const nothing = new Proxy({}, { get: () => () => null }) as unknown as WebGL2RenderingContext;
    return new Card(document.createElement("canvas"), nothing, true);
  }

  /** Null without WebGL 2. */
  static open(): Card | null {
    const canvas = document.createElement("canvas");
    canvas.className = "ows-home-canvas";
    canvas.setAttribute("aria-hidden", "true");
    // Edges are smoothed in the images that need it, not over the whole page
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: "low-power" });
    return gl ? new Card(canvas, gl) : null;
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, readonly blank = false) {
    this.canvas = canvas;
    this.gl = gl;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    this.software = SOFTWARE.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
    this.fractions = Boolean(gl.getExtension("EXT_color_buffer_float"));
    this.parallel = gl.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null;
    this.bare = gl.createVertexArray();
    this.texture(UNIT.noise, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, GAS_GRID.size, GAS_GRID.size, 0, gl.RGBA, gl.FLOAT, noiseTable());
  }

  /** A program handed to the card, which compiles it. */
  make(vertex: string, fragment: string): Program {
    const { gl } = this, program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    const made: Program = { program, u: {} };
    this.programs.push(made);
    return made;
  }

  /** True once all its programs can run, false while they compile; throws when the card refuses one. */
  ready(): boolean {
    if (!this.waiting || this.blank) return true;
    const { gl, parallel, programs } = this;
    // Asked for its result, a program that still compiles would stop the page until it is done
    if (parallel && !programs.every(({ program }) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR))) return false;
    for (const made of programs) {
      const { program } = made;
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const shaders = (gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader));
        throw new Error([...shaders, gl.getProgramInfoLog(program)].filter(Boolean).join("\n"));
      }
      gl.useProgram(program);
      for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
        const name = gl.getActiveUniform(program, i)!.name.replace("[0]", "");
        made.u[name] = gl.getUniformLocation(program, name);
      }
      // The table of noise stays in its place, whatever the program
      if (made.u.uNoise) gl.uniform1i(made.u.uNoise, UNIT.noise);
    }
    this.waiting = false;
    return true;
  }

  /** A texture that stays in its place (`unit`), read as it is or smoothed. */
  texture(unit: number, near: number, far = near): WebGLTexture {
    const { gl } = this, made = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, near);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, far);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return made;
  }

  /** What is drawn next goes over the page, its colours already multiplied by how opaque it is. */
  over() {
    const { gl } = this;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
}
