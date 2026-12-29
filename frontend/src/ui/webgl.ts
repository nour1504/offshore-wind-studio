/** What every drawing on the graphics card starts from (emblems, opening, Projets, maps, 3D views). */
type Context = WebGLRenderingContext | WebGL2RenderingContext;

/** True when the processor draws, for want of a graphics card. */
export function drawnByProcessor(gl: Context): boolean {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(
    String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
  );
}

/** Tells when a program is compiled without waiting for it; null where the browser cannot. */
export const parallelCompile = (gl: Context) =>
  gl.getExtension("KHR_parallel_shader_compile") as { COMPLETION_STATUS_KHR: number } | null;

/** A program handed to the card, which compiles it on its side. */
export function linkProgram(gl: Context, vertex: string, fragment: string): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return program;
}
