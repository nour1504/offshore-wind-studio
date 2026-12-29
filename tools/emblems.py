"""The stills of the emblems: each model of the interface (frontend/src/ui/emblemModels.ts) drawn
once by its own shader, in its base view, transparent, in frontend/src/assets/emblems. The interface
shows them until the 3D is there, and where the graphics card cannot draw it. To run again after a
change of a model.
"""

import base64
import json
from pathlib import Path

from shots import page

SOURCE = Path(__file__).resolve().parents[1] / "frontend" / "src"
FOLDER = SOURCE / "assets" / "emblems"
# At the head of a page: the pixels of its canvas, kept exactly
HEAD = 128
# On an empty page (results, exports): the largest it is shown at
LARGE = 1120
EMPTY_PAGES = ("results", "explorer", "analyses", "export", "media")
DRAW = """(async () => {
  const { EMBLEM_FS, EMBLEM_MODELS, EMBLEM_VIEW } = await import(SOURCE);
  const still = (model, size, quality) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
    const gl = canvas.getContext("webgl", { antialias: false, preserveDrawingBuffer: true });
    const program = gl.createProgram();
    for (const [type, text] of [
      [gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"],
      [gl.FRAGMENT_SHADER, `#define MODEL ${model}\n${EMBLEM_FS}`],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "a");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(gl.getUniformLocation(program, "uRes"), size, size);
    gl.uniform2f(gl.getUniformLocation(program, "uRot"), ...EMBLEM_VIEW[model]);
    gl.uniform1f(gl.getUniformLocation(program, "uPop"), 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return canvas.toDataURL("image/webp", quality).split(",")[1];
  };
  const stills = {};
  EMBLEM_MODELS.forEach((name, model) => {
    stills[name] = still(model, HEAD, 1);
    if (EMPTY_PAGES.includes(name)) stills[`${name}-large`] = still(model, LARGE, 0.92);
  });
  return stills;
})()"""


def main() -> None:
    source = (SOURCE / "ui" / "emblemModels.ts").read_bytes()
    module = "data:text/javascript;base64," + base64.b64encode(source).decode()
    script = DRAW
    for name, value in {
        "SOURCE": module,
        "HEAD": HEAD,
        "LARGE": LARGE,
        "EMPTY_PAGES": EMPTY_PAGES,
    }.items():
        script = script.replace(name, json.dumps(value))
    with page(800, 600) as call:
        answer = call("Runtime.evaluate", expression=script, awaitPromise=True, returnByValue=True)
    if "exceptionDetails" in answer:
        raise SystemExit(answer["exceptionDetails"]["exception"]["description"])
    FOLDER.mkdir(parents=True, exist_ok=True)
    for name, data in answer["result"]["value"].items():
        (FOLDER / f"{name}.webp").write_bytes(base64.b64decode(data))
