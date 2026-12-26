/**
 * The 3D emblems of the pages (their models: ui/emblemModels.ts), drawn with one WebGL1 context for
 * the whole application (no library).
 *
 * The context draws on a canvas of its own, out of the page; each image is handed to the canvas
 * of the emblem shown without a copy (an image bitmap), or, where the browser cannot, copied.
 * So that it costs little on any machine:
 * - the loop runs only while that emblem is in view, the window shown and in front;
 * - at rest (the slow swing, its help open or not) it draws 30 images a second, whatever the
 *   screen; while it follows the pointer or pops in, at most 60;
 * - where WebGL is missing or drawn by the processor (SwiftShader, llvmpipe, Microsoft Basic
 *   Render…), nothing is drawn: the page keeps the still of its model;
 * - where an image takes too long several times running, it stops in its base view;
 * - with reduced motion, one still image;
 * - several emblems on a page (the one of the head, the larger one of an empty page): one moves
 *   at a time, the one under the pointer, else the latest shown; the others keep their image.
 * The projects page draws its own, the same ball, in its scene (pages/home): its model here is for
 * where that scene cannot be drawn.
 * Each model has a program of its own, where the model is a constant: compiled with the eighteen at
 * once (a model picked by a uniform), the shader took 42 s to link on Windows (Direct3D), the page
 * waiting all along. The programs are compiled one after the other while the window rests
 * (emblemsAhead), or when a page is shown before its own is there, out of the page's way where the
 * browser can (KHR_parallel_shader_compile); until then the page shows the still of its model,
 * which starts to move where it is.
 */
import { covered, COVERS, prefersReducedMotion } from "../motion";
import { EMBLEM_FS, EMBLEM_MODELS, EMBLEM_VIEW } from "./emblemModels";

interface Renderer {
  /** Where the program of `model` is (asked for at the first call); `mayWait`: where the browser
      cannot compile out of the page's way, whether the page may wait for it. */
  status: (model: number, mayWait: boolean) => "waiting" | "ready" | "failed";
  /** Whether the browser compiles out of the page's way */
  parallel: boolean;
  /** Draws one pixel of `model`, out of sight: the graphics card is then ready for the others. */
  try: (model: number) => void;
  /** Draws `model`, whose program is ready, in an image of `size` pixels. */
  draw: (model: number, size: number, time: number, yaw: number, pitch: number, pop: number) => void;
  /** Puts the image just drawn in the emblem's canvas. */
  put: (target: Target) => void;
  /** The kind of context the emblem's canvas takes. */
  kind: "bitmaprenderer" | "2d";
  /** How long the image just drawn took to be finished, in ms (a wait: for a few images only). */
  finish: () => number;
}
interface Target {
  canvas: HTMLCanvasElement;
  context: ImageBitmapRenderingContext | CanvasRenderingContext2D;
  model: number;
  /** How far it swings at rest (1: the emblem of the head) */
  swing: number;
  seen: boolean;
  /** Its model's program is ready and its first image drawn. */
  ready: boolean;
  /** Its images take too long (several running): it stays in its base view */
  slow: boolean;
  late: number;
  drawn: number;
}
interface Program {
  program: WebGLProgram;
  state: "waiting" | "ready" | "failed";
  u: Record<string, WebGLUniformLocation | null>;
}

/** The one context, made for the first emblem; null where WebGL is missing, drawn by the processor
    or lost. */
let renderer: Renderer | null | undefined;
const lost = new Set<() => void>();

/** The names of what draws on the processor when there is no graphics card */
export const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

function create(): Renderer | null {
  // A canvas out of the page (OffscreenCanvas, its images handed over without a copy), else an
  // ordinary one whose images are copied
  const bitmaps = typeof OffscreenCanvas !== "undefined" && "transferToImageBitmap" in OffscreenCanvas.prototype
    && typeof ImageBitmapRenderingContext !== "undefined";
  const make = () => {
    if (bitmaps) return new OffscreenCanvas(128, 128);
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    return c;
  };
  const canvas = make();
  const gl = canvas.getContext("webgl", {
    premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: !bitmaps, failIfMajorPerformanceCaveat: true,
  }) as WebGLRenderingContext | null;
  if (!gl) return null;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  if (SOFTWARE.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))) return null;
  const ctx = gl;
  const vertex = ctx.createShader(ctx.VERTEX_SHADER)!;
  ctx.shaderSource(vertex, "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}");
  ctx.compileShader(vertex);
  const buf = ctx.createBuffer(); ctx.bindBuffer(ctx.ARRAY_BUFFER, buf);
  ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), ctx.STATIC_DRAW);
  ctx.enableVertexAttribArray(0); ctx.vertexAttribPointer(0, 2, ctx.FLOAT, false, 0, 0);
  // Compiled out of the page's way where the browser can: the page never waits for a program
  const parallel = ctx.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null;
  const programs: Program[] = [];
  let used = -1;
  const draw = (model: number, size: number, time: number, yaw: number, pitch: number, pop: number) => {
    const { program, u } = programs[model];
    if (used !== model) { ctx.useProgram(program); used = model; }
    ctx.viewport(0, 0, size, size);
    const v = EMBLEM_VIEW[model];
    ctx.uniform2f(u.uRes, size, size);
    ctx.uniform1f(u.uTime, time);
    ctx.uniform2f(u.uRot, v[0] + yaw, v[1] + pitch);
    ctx.uniform1f(u.uPop, pop);
    ctx.drawArrays(ctx.TRIANGLES, 0, 3);
  };
  (canvas as EventTarget).addEventListener("webglcontextlost", () => {
    renderer = null;
    for (const tell of lost) tell();
  });
  let started = 0;
  return {
    kind: bitmaps ? "bitmaprenderer" : "2d",
    parallel: parallel !== null,
    status(model, mayWait) {
      let p = programs[model];
      if (!p) {
        const fragment = ctx.createShader(ctx.FRAGMENT_SHADER)!;
        ctx.shaderSource(fragment, `#define MODEL ${model}\n${EMBLEM_FS}`);
        ctx.compileShader(fragment);
        const program = ctx.createProgram()!;
        ctx.attachShader(program, vertex);
        ctx.attachShader(program, fragment);
        ctx.bindAttribLocation(program, 0, "a");
        ctx.linkProgram(program);
        p = programs[model] = { program, state: "waiting", u: {} };
      }
      if (p.state !== "waiting") return p.state;
      if (parallel ? !ctx.getProgramParameter(p.program, parallel.COMPLETION_STATUS_KHR) : !mayWait) return "waiting";
      if (!ctx.getProgramParameter(p.program, ctx.LINK_STATUS)) {
        p.state = "failed";
        return p.state;
      }
      for (const k of ["uRes", "uTime", "uRot", "uPop"]) p.u[k] = ctx.getUniformLocation(p.program, k);
      p.state = "ready";
      return p.state;
    },
    try(model) {
      draw(model, 1, 0, 0, 0, 1);
      ctx.flush();
    },
    draw(model, size, ...view) {
      started = performance.now();
      if (canvas.width !== size) { canvas.width = size; canvas.height = size; }
      draw(model, size, ...view);
    },
    put(target) {
      if (canvas instanceof HTMLCanvasElement) {
        const c = target.context as CanvasRenderingContext2D;
        c.clearRect(0, 0, target.canvas.width, target.canvas.height);
        c.drawImage(canvas, 0, 0, target.canvas.width, target.canvas.height);
      } else {
        (target.context as ImageBitmapRenderingContext).transferFromImageBitmap(canvas.transferToImageBitmap());
      }
    },
    finish() {
      ctx.finish();
      return performance.now() - started;
    },
  };
}

/** Whether emblems can be drawn here (the context is made at the first call). */
export function emblemsDrawn(): boolean {
  if (renderer === undefined) {
    try {
      renderer = create();
    } catch {
      renderer = null;
    }
  }
  return renderer !== null;
}

// One state for the emblem that moves, kept from page to page: a new model pops in (as in the mockup)
const st = { model: 0, yaw: 0, pitch: 0, vy: 0, vp: 0, tx: 0, ty: 0, inside: false, pop: 1, vpop: 0, t0: performance.now(), raf: 0, timer: 0 };
/** The emblems shown, the latest last; the one under the pointer */
const shown: Target[] = [];
let hovered: Target | null = null;
/** The emblem that moves */
const active = (): Target | null => hovered ?? shown[shown.length - 1] ?? null;
let last = performance.now();
/** The time of the next image. */
let due = 0;
let focused = document.hasFocus();

const REST = 1000 / 30;
const MOVING = 1000 / 60;
/** An image that takes longer than this to be finished is too long (several running: slow). */
const TOO_LONG = 10;
/** The images measured when a model is first shown at a size, then one in so many */
const FIRST = 6, EVERY = 240;
/** The models and sizes whose first images were quick enough */
const quick = new Set<string>();

function copy(target: Target, time: number) {
  if (!renderer) return;
  st.model = target.model;
  renderer.draw(target.model, target.canvas.width, time, st.yaw, st.pitch, st.pop);
  // The time an image takes, measured on the first ones then now and then (it waits for the image)
  const key = `${target.model} ${target.canvas.width}`;
  if (!target.slow && (target.drawn < FIRST ? !quick.has(key) : target.drawn % EVERY === 0)) {
    target.late = renderer.finish() > TOO_LONG ? target.late + 1 : 0;
    if (target.late >= 3) target.slow = true;
  }
  target.drawn++;
  if (target.drawn === FIRST && !target.slow) quick.add(key);
  renderer.put(target);
}

function schedule() {
  // Woken a little before the time, the image comes with the screen's next refresh
  const wait = due - performance.now() - 2;
  if (wait > 4) st.timer = window.setTimeout(() => { st.timer = 0; st.raf = requestAnimationFrame(frame); }, wait);
  else st.raf = requestAnimationFrame(frame);
}

/** The base view, at rest */
function settle() {
  st.yaw = 0; st.pitch = 0; st.vy = 0; st.vp = 0; st.pop = 1; st.vpop = 0;
}

function frame(now: number) {
  st.raf = 0;
  const target = active();
  if (!target) return;
  // Found slow while it moved (images too long): it stops in its base view
  if (target.slow) { settle(); copy(target, (now - st.t0) / 1000); return; }
  if (now < due - 3) { schedule(); return; }
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  const time = (now - st.t0) / 1000;
  // At rest the model swings slowly
  const idleYaw = st.inside ? 0 : .14 * target.swing * Math.sin(time * .55), idlePitch = st.inside ? 0 : .05 * target.swing * Math.sin(time * .4);
  const gy = st.inside ? st.tx * .75 : idleYaw, gp = st.inside ? -st.ty * .4 : idlePitch;
  // springs (stiff, well damped)
  st.vy += ((gy - st.yaw) * 90 - st.vy * 14) * dt; st.yaw += st.vy * dt;
  st.vp += ((gp - st.pitch) * 90 - st.vp * 14) * dt; st.pitch += st.vp * dt;
  st.vpop += ((1 - st.pop) * 160 - st.vpop * 12) * dt; st.pop += st.vpop * dt;
  const popping = Math.abs(1 - st.pop) > .002 || Math.abs(st.vpop) > .02;
  const moving = st.inside || popping || Math.abs(gy - st.yaw) > .02 || Math.abs(gp - st.pitch) > .02;
  copy(target, time);
  due = now + (moving ? MOVING : REST);
  schedule();
}

/** The loop turns only for an emblem in view, in a window shown and in front, nothing open over it,
    without reduced motion, its images quick enough. */
function run() {
  const target = active();
  const go = !!renderer && !!target?.seen && target.ready && !document.hidden && focused && !covered() && !prefersReducedMotion() && !target.slow;
  if (go && !st.raf && !st.timer) {
    last = performance.now();
    due = 0;
    st.raf = requestAnimationFrame(frame);
  } else if (!go) {
    cancelAnimationFrame(st.raf);
    clearTimeout(st.timer);
    st.raf = 0;
    st.timer = 0;
  }
}
document.addEventListener("visibilitychange", run);
new MutationObserver(run).observe(document.documentElement, { attributes: true, attributeFilter: COVERS });
window.addEventListener("focus", () => { focused = true; run(); });
window.addEventListener("blur", () => { focused = false; run(); });

/** The model of a page, by its key */
const modelOf = (key: string) => Math.max(0, EMBLEM_MODELS.indexOf(key));

/** The programs of the models, to make ready one after the other (app/ahead.ts) */
export const emblemsAhead = EMBLEM_MODELS.map((_, model) => async () => {
  if (!emblemsDrawn() || !renderer?.parallel) return;
  while (renderer?.status(model, false) === "waiting") await new Promise((resolve) => window.setTimeout(resolve, 100));
  if (renderer?.status(model, false) === "ready") renderer.try(model);
});

/** Shows the emblem of `model` in `canvas` (the latest one shown moves; `swing`: how far it swings
    at rest); `onLost` is told if the context goes, `onReady` when its first image is drawn.
    Returns what follows the pointer, what pops it, what draws it again after its canvas changed
    size and what lets the canvas go. */
export function showEmblem(canvas: HTMLCanvasElement, model: string, onLost: () => void, onReady: () => void, swing = 1) {
  const context = !emblemsDrawn() ? null : renderer!.kind === "2d" ? canvas.getContext("2d") : canvas.getContext("bitmaprenderer");
  if (!renderer || !context) {
    onLost();
    return { pointer: () => undefined, pop: () => undefined, resized: () => undefined, release: () => undefined };
  }
  const i = modelOf(model);
  const mine: Target = { canvas, context, model: i, swing, seen: false, ready: false, slow: false, late: 0, drawn: 0 };
  shown.push(mine);
  lost.add(onLost);
  // Its first image: at once it pops in; after its still, it starts from there
  const begin = (atOnce: boolean) => {
    mine.ready = true;
    const now = performance.now();
    if (!atOnce || prefersReducedMotion()) {
      settle();
      st.t0 = now;
    } else if (i !== st.model) {
      st.pop = .72; st.vpop = 0;
    }
    copy(mine, (now - st.t0) / 1000);
    onReady();
    run();
  };
  // Until its program is ready, asked again every 32 ms
  let poll = 0;
  const wait = () => {
    poll = 0;
    const state = renderer?.status(i, true);
    if (state === "ready") begin(false);
    else if (state === "waiting") poll = window.setTimeout(wait, 32);
  };
  if (renderer.status(i, false) === "ready") begin(true);
  else poll = window.setTimeout(wait, 32);
  const watch = new IntersectionObserver((entries) => {
    mine.seen = entries[entries.length - 1].isIntersecting;
    if (active() === mine) run();
  });
  watch.observe(canvas);
  return {
    pointer(x: number, y: number, inside: boolean) {
      if (inside) hovered = mine;
      else if (hovered === mine) hovered = null;
      st.tx = x; st.ty = y; st.inside = inside;
      run();
    },
    pop() {
      if (active() !== mine || mine.slow || prefersReducedMotion()) return;
      st.pop = .86; st.vpop = 0;
      run();
    },
    /** Its canvas took another size (and lost its image): drawn again at once, unless the loop draws it */
    resized() {
      if (mine.ready && !(active() === mine && (st.raf || st.timer))) copy(mine, (performance.now() - st.t0) / 1000);
    },
    release() {
      clearTimeout(poll);
      watch.disconnect();
      lost.delete(onLost);
      const was = active() === mine;
      shown.splice(shown.indexOf(mine), 1);
      if (hovered === mine) hovered = null;
      if (was) {
        st.inside = false;
        run();
      }
    },
  };
}
