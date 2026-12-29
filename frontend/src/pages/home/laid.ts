/**
 * What is drawn aside, its edges smoothed, then laid on the page point for point over its soft shade:
 * the block of sea and the balls. The page itself is not smoothed as a whole: it would cost much more.
 */
import type { Card, Program } from "./card";

const VERTEX = `#version 300 es
precision highp float; precision highp int;
uniform vec4 uFrame; uniform vec2 uView; // the middle and half the size of what is laid, on a page of this size
out vec2 vAt;
void main() {
  vAt = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  gl_Position = vec4((uFrame.xy + vAt * uFrame.zw) / uView * 2. - 1., 0., 1.);
}`;
const FRAGMENT = `#version 300 es
precision highp float; precision highp int;
in vec2 vAt; uniform sampler2D uImage; uniform vec2 uFrom; uniform float uShare; uniform vec4 uShade;
out vec4 colour;
void main() {
  if (uShade.w > 0.) { float a = uShade.w * uShare * exp(-1.6 * pow(2.6 * dot(vAt, vAt), 1.15)); colour = vec4(uShade.rgb * a, a); }
  else colour = texelFetch(uImage, ivec2(gl_FragCoord.xy - uFrom), 0) * uShare;
}`;

/** An image out of the page, with its depth. It only grows. */
export class Aside {
  private width = 0;
  private height = 0;
  private readonly texture: WebGLTexture;
  private readonly frame: WebGLFramebuffer;
  private readonly smooth: WebGLFramebuffer;
  private readonly colour: WebGLRenderbuffer;
  private readonly depth: WebGLRenderbuffer;

  /** `unit`: the place of its texture; `samples`: how many readings smooth an edge, 0 for none. */
  constructor(
    private readonly card: Card,
    readonly unit: number,
    private readonly samples: number,
  ) {
    const { gl } = card;
    this.texture = card.texture(unit, gl.NEAREST);
    this.frame = gl.createFramebuffer();
    this.smooth = gl.createFramebuffer();
    this.colour = gl.createRenderbuffer();
    this.depth = gl.createRenderbuffer();
  }

  private grow(width: number, height: number) {
    const {
      samples,
      card: { gl },
    } = this;
    this.width = Math.max(this.width, width);
    this.height = Math.max(this.height, height);
    gl.activeTexture(gl.TEXTURE0 + this.unit);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.width, this.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
    if (samples) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.smooth);
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.colour);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, this.width, this.height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.colour);
    }
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, this.width, this.height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth);
  }

  /** What is drawn next goes in it, on this many points, emptied. */
  begin(width: number, height: number) {
    const { gl } = this.card;
    if (width > this.width || height > this.height) this.grow(width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.samples ? this.smooth : this.frame);
    gl.viewport(0, 0, width, height);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.SCISSOR_TEST);
  }

  /** It is drawn: it can be laid. */
  end(width: number, height: number) {
    const { gl } = this.card;
    if (!this.samples) return;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.smooth);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.frame);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
  }
}

/** Where something is on the page, in points of the screen from its bottom left */
export type Frame = readonly [left: number, low: number, width: number, height: number];

export class Laid {
  private readonly made: Program;

  constructor(private readonly card: Card) {
    this.made = card.make(VERTEX, FRAGMENT);
  }

  private begin(share: number): Program["u"] {
    const { gl, canvas, bare } = this.card,
      { u, program } = this.made;
    this.card.over();
    gl.useProgram(program);
    gl.bindVertexArray(bare);
    gl.uniform2f(u.uView, canvas.width, canvas.height);
    gl.uniform1f(u.uShare, share);
    return u;
  }

  /** A soft shade: its middle, half its size, then its colour and how strong it is. */
  shade(
    x: number,
    y: number,
    across: number,
    high: number,
    colour: readonly [number, number, number, number],
    share: number,
  ) {
    const { gl } = this.card,
      u = this.begin(share);
    gl.uniform4fv(u.uShade, colour);
    gl.uniform4f(u.uFrame, x, y, across, high);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  image({ unit }: Aside, [left, low, width, height]: Frame, share: number) {
    const { gl } = this.card,
      u = this.begin(share);
    gl.uniform4f(u.uShade, 0, 0, 0, 0);
    gl.uniform1i(u.uImage, unit);
    gl.uniform2f(u.uFrom, left, low);
    gl.uniform4f(u.uFrame, left + width / 2, low + height / 2, width / 2, height / 2);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
}
