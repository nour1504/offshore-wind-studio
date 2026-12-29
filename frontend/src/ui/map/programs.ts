/**
 * The programs of a map. MapLibre makes each one as it first draws with it and waits for it: several
 * in the same image, the page stopped all along. Here the browser compiles them out of the page's
 * way, where it can (KHR_parallel_shader_compile); until they are there, a map that is new or out of
 * sight is drawn without them. They come one per image: Direct3D compiles a part of a program again
 * when it is first drawn with, and all that is on screen waits for it.
 */
import type { Map as MapLibreMap } from "maplibre-gl";

import { whenIdle } from "../../motion";

type Programs = MapLibreMap["painter"]["programCache"];
type Program = ReturnType<Programs["getProgram"]>;
type Variant = Parameters<Programs["getProgram"]>[0];

/** Draws the slopes of a tile once, in an image the tile keeps: this one cannot be missing */
const SLOPES = "hillshadePrepare";
/** Asked for long before their first use: the slopes, and the fields of the results */
const AHEAD = [SLOPES, "raster"];
/** How often the page looks at what is compiled and drawn, ms */
const PAUSE = 8;
const NOT_YET = { draw: () => undefined } as unknown as Program;

const keyOf = ({ name, programConfiguration, projectionShaderVariant, useTerrain, defines }: Variant) =>
  [name, programConfiguration?.cacheKey, projectionShaderVariant.name, useTerrain, ...defines].join("/");

/** Runs `run` with other methods in `gl`, then puts its own back */
function through<T>(gl: WebGL2RenderingContext, methods: Partial<WebGL2RenderingContext>, run: () => T): T {
  const own = Object.fromEntries(Object.keys(methods).map((name) => [name, gl[name as keyof typeof methods]]));
  Object.assign(gl, methods);
  try {
    return run();
  } finally {
    Object.assign(gl, own);
  }
}

/** Returns whether no program is missing: the map is drawn again as they come. Once whole, a map in
    sight (`shown`) waits for those that a change asks for: no layer goes missing. */
export function programsAhead(map: MapLibreMap, shown: () => boolean): () => boolean {
  const cache = map.painter.programCache,
    { getProgram } = cache,
    { gl } = map.painter.context;
  const parallel = gl.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null;
  if (!parallel) return () => true;
  const make = (variant: Variant) => getProgram.call(cache, variant);
  const coming = new Map<string, { variant: Variant; program: WebGLProgram }>();
  let asked = false,
    whole = false;
  /** The image drawn with the last program that came: "due", then, for a map out of sight, until the
      graphics card has done it */
  let image: "due" | WebGLSync | null = null;

  /** MapLibre's own program, or none yet: it has only started to be linked */
  const ask = (variant: Variant): Program => {
    const key = keyOf(variant);
    if (coming.has(key)) return NOT_YET;
    let linking: WebGLProgram | null = null;
    const getProgramParameter = (program: WebGLProgram) => {
      linking = program;
      throw new Error("The program is being linked");
    };
    try {
      return through(gl, { getProgramParameter }, () => make(variant));
    } catch (cause) {
      if (!linking) throw cause;
      gl.getAttachedShaders(linking)?.forEach((shader) => gl.deleteShader(shader));
      if (!coming.size) whenIdle(follow, PAUSE);
      coming.set(key, { variant, program: linking });
      return NOT_YET;
    }
  };
  /** Gives MapLibre the program that is linked, as the one it makes */
  const adopt = (key: string) => {
    const { variant, program } = coming.get(key)!,
      done = () => undefined;
    coming.delete(key);
    through(gl, { createProgram: () => program, compileShader: done, attachShader: done, linkProgram: done }, () =>
      make(variant),
    );
  };
  /** Takes one of the programs that are compiled, once the image of the last one is done */
  const take = () => {
    if (image && image !== "due" && gl.getSyncParameter(image, gl.SYNC_STATUS) === gl.SIGNALED) image = null;
    const next = image
      ? undefined
      : [...coming.keys()].find((key) =>
          gl.getProgramParameter(coming.get(key)!.program, parallel.COMPLETION_STATUS_KHR),
        );
    if (!next) return;
    adopt(next);
    image = "due";
    map.triggerRepaint();
  };
  const follow = () => {
    take();
    if (coming.size) window.setTimeout(() => whenIdle(follow, PAUSE), PAUSE);
  };
  map.on("render", () => {
    if (image !== "due") return;
    // In sight, the next one at once: the map is waited for
    image = shown() ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (image) gl.flush();
    else take();
  });
  map.on("remove", () => coming.clear());

  cache.getProgram = (variant) => {
    if (!asked) for (const name of AHEAD) ask({ ...variant, name, programConfiguration: null, defines: [] });
    asked = true;
    if (variant.name !== SLOPES && !(whole && shown())) return ask(variant);
    if (coming.size && coming.has(keyOf(variant))) adopt(keyOf(variant));
    return make(variant);
  };
  const first = () => {
    if (coming.size) return;
    map.off("idle", first);
    whole = true;
  };
  map.on("idle", first);
  return () => coming.size === 0;
}
