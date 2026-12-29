/**
 * The turbines standing in 3D on the map once it is close (display only): they rise from the sea as
 * the map tilts, then their blades turn.
 */
import { type CustomLayerInterface, type Map as MapLibreMap, MercatorCoordinate } from "maplibre-gl";

import type { FeatureCollection } from "../../api/types";
import { smoothstep } from "../../motion";
import { AHEAD, lit, model } from "../../pages/project/turbines/turbineModel";
import { linkProgram, parallelCompile } from "../webgl";

/** Close to the farms the map stands up, in step with the zoom: flat up to zoom 12.1 (a farm is
    framed at 12 at most), three quarters at 12.8 (the camera 31.5 degrees above the sea). */
export const STAND = { from: 12.1, to: 12.8, pitch: 58.5 };
export const standing = (zoom: number) => smoothstep(STAND.from, STAND.to, zoom);
/** The flat marks of the turbines are gone as they stand up: between the zooms where standing()
    reaches 0.04 and 0.4. */
export const MARKS_GONE: [number, number] = [12.18, 12.4];
/** How much the flat marks are seen at a zoom, by steps of a twentieth. */
export const marksSeen = (zoom: number) => Math.round((1 - smoothstep(MARKS_GONE[0], MARKS_GONE[1], zoom)) * 20) / 20;

/** The turbines in 3D, drawn 2.5 times larger to be seen, as in the 3D view of the domains. */
const GROW = 2.5;
const RPM = 14;
/** Tower and blades, in the dark and the light theme */
const TONES = { dark: [0.84, 0.88, 0.86, 0.94, 0.96, 0.95], light: [0.66, 0.71, 0.69, 0.8, 0.84, 0.82] };
/** Per vertex of a model: point (metres: across, up, ahead); hub height, for a blade; light, blade
    tone. Per turbine: foot of the tower (mercator from the origin) and metre (mercator units); turn
    of its rotor, opacity */
const POINT = [
    ["part", 3],
    ["hub", 1],
    ["look", 2],
  ] as const,
  POINT_FLOATS = 6;
const TURBINE = [
    ["site", 3],
    ["own", 2],
  ] as const,
  TURBINE_FLOATS = 5;

const VERTEX = `
attribute vec3 site;
attribute vec2 own;
attribute vec3 part;
attribute float hub;
attribute vec2 look;
uniform mat4 matrix;
uniform vec2 ahead;
uniform float grow;
uniform float turn;
uniform vec3 body;
uniform vec3 blade;
varying vec4 tint;
void main() {
  vec3 p = part;
  if (hub > 0.0) {
    float a = own.x - turn, c = cos(a), s = sin(a);
    vec2 r = vec2(p.x, p.y - hub);
    p.xy = vec2(r.x * c - r.y * s, hub + r.x * s + r.y * c);
  }
  vec2 ground = p.x * vec2(-ahead.y, ahead.x) + p.z * ahead;
  float k = site.z * grow;
  gl_Position = matrix * vec4(site.x + ground.x * k, site.y - ground.y * k, p.y * k, 1.0);
  tint = vec4(mix(body, blade, look.y) * look.x * own.y, own.y);
}`;

const FRAGMENT = `
precision mediump float;
varying vec4 tint;
void main() { gl_FragColor = tint; }`;

/** Hub height and rotor diameter of a turbine drawn in 3D */
export interface StandingSize {
  hub_height_m: number;
  rotor_diameter_m: number;
}

/** The faces of a turbine of this size, cut in triangles, its blades at rest */
function mesh(hub: number, rotor: number): Float32Array {
  const values: number[] = [];
  for (const face of model(rotor, hub, 0, { tower: 10, spinner: 8 }).F) {
    const same = [face.k === "b" ? hub : 0, lit(face), face.k === "w" || face.k === "n" ? 0 : 1];
    for (let q = 1; q < face.p.length - 1; q++)
      for (const v of [face.p[0], face.p[q], face.p[q + 1]]) values.push(...v, ...same);
  }
  return new Float32Array(values);
}

/** Turbines that follow one another with the same size: one model, drawn once for each of them */
interface Run {
  size: string;
  first: number;
  count: number;
}

/** The layer `id` that draws them; the blades turn while `turning()` allows it. Every turbine stands
    up; one whose type has no table takes the size `standard`. */
export function standingTurbines(id: string, turning: () => boolean) {
  let map: MapLibreMap | null = null,
    gl: WebGL2RenderingContext | null = null;
  let program: WebGLProgram | null = null,
    ready = false,
    waiting: { COMPLETION_STATUS_KHR: number } | null = null;
  let sites: WebGLBuffer | null = null;
  const meshes = new Map<string, { buffer: WebGLBuffer; count: number }>();
  let runs: Run[] = [];
  let origin: [number, number] = [0, 0],
    tones = TONES.dark;
  // The turbines asked for (maybe before the layer is added)
  let asked: { data: FeatureCollection | null; standard: StandingSize | null } = { data: null, standard: null };
  let angle = 0,
    last = 0;
  const attribute: Record<string, number> = {},
    uniform: Record<string, WebGLUniformLocation | null> = {};

  const build = (context: WebGL2RenderingContext) => {
    const { data, standard } = asked;
    const turbines = (data?.features ?? []).filter((f) => f.properties.kind === "turbine");
    const values = new Float32Array(turbines.length * TURBINE_FLOATS);
    runs = [];
    turbines.forEach((f, n) => {
      const at = MercatorCoordinate.fromLngLat((f.geometry as { coordinates: [number, number] }).coordinates);
      if (n === 0) origin = [at.x, at.y];
      const hub = f.properties.hub_m ?? standard!.hub_height_m,
        rotor = f.properties.rotor_m ?? standard!.rotor_diameter_m;
      const size = `${hub} ${rotor}`;
      if (!meshes.has(size)) {
        const points = mesh(hub, rotor),
          buffer = context.createBuffer();
        context.bindBuffer(context.ARRAY_BUFFER, buffer);
        context.bufferData(context.ARRAY_BUFFER, points, context.STATIC_DRAW);
        meshes.set(size, { buffer, count: points.length / POINT_FLOATS });
      }
      if (runs.at(-1)?.size === size) runs.at(-1)!.count += 1;
      else runs.push({ size, first: n, count: 1 });
      values.set(
        [
          at.x - origin[0],
          at.y - origin[1],
          at.meterInMercatorCoordinateUnits(),
          (n * 2.399) % (2 * Math.PI),
          f.properties.enabled === false ? 0.42 : 1,
        ],
        n * TURBINE_FLOATS,
      );
    });
    context.bindBuffer(context.ARRAY_BUFFER, sites);
    context.bufferData(context.ARRAY_BUFFER, values, context.STATIC_DRAW);
  };

  /** True once the program can draw: it is made out of the page's way where the browser can */
  const compiled = (context: WebGL2RenderingContext) => {
    if (ready || !program) return ready;
    if (waiting && !context.getProgramParameter(program, waiting.COMPLETION_STATUS_KHR)) return false;
    for (const [name] of [...POINT, ...TURBINE]) attribute[name] = context.getAttribLocation(program, name);
    for (const name of ["matrix", "ahead", "grow", "turn", "body", "blade"])
      uniform[name] = context.getUniformLocation(program, name);
    return (ready = true);
  };

  const point = (
    context: WebGL2RenderingContext,
    layout: readonly (readonly [string, number])[],
    stride: number,
    from: number,
    divisor: number,
  ) => {
    let offset = from * stride;
    for (const [name, size] of layout) {
      context.enableVertexAttribArray(attribute[name]);
      context.vertexAttribPointer(attribute[name], size, context.FLOAT, false, stride * 4, offset * 4);
      context.vertexAttribDivisor(attribute[name], divisor);
      offset += size;
    }
  };

  const layer: CustomLayerInterface & {
    show(data: FeatureCollection | null, dark: boolean, standard: StandingSize): void;
  } = {
    id,
    type: "custom",
    renderingMode: "3d",
    onAdd(m, context) {
      map = m;
      gl = context;
      waiting = parallelCompile(gl);
      ready = false;
      program = linkProgram(gl, VERTEX, FRAGMENT);
      sites = gl.createBuffer();
      if (asked.standard) build(gl);
    },
    onRemove() {
      gl?.deleteProgram(program);
      gl?.deleteBuffer(sites);
      for (const { buffer } of meshes.values()) gl?.deleteBuffer(buffer);
      meshes.clear();
      program = sites = map = gl = null;
      runs = [];
    },
    /** The turbines of a geometry (built again only when it changes), in the colours of the theme */
    show(data, dark, standard) {
      const next = dark ? TONES.dark : TONES.light,
        was = asked.standard;
      const same =
        data === asked.data &&
        was?.hub_height_m === standard.hub_height_m &&
        was.rotor_diameter_m === standard.rotor_diameter_m;
      if (same && next === tones) return;
      tones = next;
      map?.triggerRepaint();
      if (same) return;
      asked = { data, standard };
      if (gl) build(gl);
    },
    render(context, args) {
      const now = performance.now(),
        dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const g = map ? smoothstep(0.08, 0.85, standing(map.getZoom())) : 0;
      if (!map || !gl || !runs.length || g < 0.002) return;
      if (!compiled(gl)) return map.triggerRepaint();
      // The origin of the turbines moved into the matrix, in double precision
      const m = args.defaultProjectionData.mainMatrix,
        matrix = Float32Array.from(m);
      for (let i = 0; i < 4; i++) matrix[12 + i] = m[i] * origin[0] + m[4 + i] * origin[1] + m[12 + i];
      const turns = turning() && g > 0.6;
      if (turns) angle = (angle + dt * (RPM / 60) * 2 * Math.PI * smoothstep(0.6, 1, g)) % (2 * Math.PI);
      context.useProgram(program);
      context.uniformMatrix4fv(uniform.matrix, false, matrix);
      context.uniform2f(uniform.ahead, AHEAD[0], AHEAD[1]);
      context.uniform1f(uniform.grow, GROW * g);
      context.uniform1f(uniform.turn, angle);
      context.uniform3f(uniform.body, tones[0], tones[1], tones[2]);
      context.uniform3f(uniform.blade, tones[3], tones[4], tones[5]);
      for (const { size, first, count } of runs) {
        const { buffer, count: points } = meshes.get(size)!;
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        point(gl, POINT, POINT_FLOATS, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, sites);
        point(gl, TURBINE, TURBINE_FLOATS, first, 1);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, points, count);
      }
      // MapLibre's own layers count on attributes without a divisor
      for (const [name] of [...POINT, ...TURBINE]) {
        gl.vertexAttribDivisor(attribute[name], 0);
        gl.disableVertexAttribArray(attribute[name]);
      }
      if (turns) map.triggerRepaint();
    },
  };
  return layer;
}
