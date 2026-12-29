/**
 * The air over the projects page: what the pointer pushes it carries for a moment, and the grains with
 * it. A coarse grid of the page; the graphics card reads how far each cell is moved.
 */
import { clamp } from "../../motion";
import { type Card, type Program, UNIT } from "./card";

/** Side of a cell, in pixels of the page */
const CELL = 22;
/** Speed and shift allowed at most */
const FASTEST = 1600,
  FARTHEST = 140;

/** How far the air is moved at a point of the page */
export const AIR = `
uniform highp sampler2D uAir; uniform vec2 uCells;
vec2 air(vec2 at) { return textureLod(uAir, (at / ${CELL}. + .5) / uCells, 0.).xy; }`;

export class Air {
  private columns = 0;
  private rows = 0;
  private vx = new Float32Array(0);
  private vy = new Float32Array(0);
  private nextX = new Float32Array(0);
  private nextY = new Float32Array(0);
  private moved = new Float32Array(0);
  private stirred = false;
  private fresh = false;
  private readonly texture: WebGLTexture;

  constructor(private readonly card: Card) {
    this.texture = card.texture(UNIT.air, card.gl.LINEAR);
  }

  size(width: number, height: number) {
    const { gl } = this.card;
    this.columns = Math.ceil(width / CELL) + 2;
    this.rows = Math.ceil(height / CELL) + 2;
    const n = this.columns * this.rows;
    [this.vx, this.vy, this.nextX, this.nextY] = Array.from({ length: 4 }, () => new Float32Array(n));
    this.moved = new Float32Array(n * 2);
    this.stirred = this.fresh = false;
    gl.activeTexture(gl.TEXTURE0 + UNIT.air);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, this.columns, this.rows, 0, gl.RG, gl.FLOAT, this.moved);
  }

  /** A stroke from one point to another in `dt` seconds pushes the air around it. */
  stroke(fromX: number, fromY: number, toX: number, toY: number, dt: number) {
    const dx = toX - fromX,
      dy = toY - fromY,
      far = Math.hypot(dx, dy);
    if (far < 0.5 || far > 400) return;
    const steps = Math.max(1, Math.ceil(far / 14)),
      vx = clamp(dx / dt, -3000, 3000) / steps,
      vy = clamp(dy / dt, -3000, 3000) / steps;
    for (let i = 1; i <= steps; i++) this.push(fromX + (dx * i) / steps, fromY + (dy * i) / steps, vx, vy);
  }

  private push(x: number, y: number, vx: number, vy: number, radius = 76) {
    const { columns, rows } = this,
      speed = Math.hypot(vx, vy);
    const first = Math.max(0, Math.floor((x - radius) / CELL)),
      last = Math.min(columns - 1, Math.ceil((x + radius) / CELL));
    for (
      let r = Math.max(0, Math.floor((y - radius) / CELL));
      r <= Math.min(rows - 1, Math.ceil((y + radius) / CELL));
      r++
    ) {
      for (let c = first; c <= last; c++) {
        const dx = c * CELL - x,
          dy = r * CELL - y,
          d = Math.hypot(dx, dy);
        if (d >= radius) continue;
        // Carried along the stroke, and pushed aside from it
        const near = (1 - d / radius) ** 2,
          aside = d > 1 ? (speed * 0.2 * near) / d : 0,
          i = r * columns + c;
        this.vx[i] = clamp(this.vx[i] + vx * 0.5 * near + dx * aside, -FASTEST, FASTEST);
        this.vy[i] = clamp(this.vy[i] + vy * 0.5 * near + dy * aside, -FASTEST, FASTEST);
      }
    }
    this.stirred = true;
  }

  step(dt: number) {
    if (!this.stirred) return;
    const { columns, rows, vx, vy, nextX, nextY, moved } = this,
      worn = Math.exp(-2.1 * dt),
      back = Math.exp(-1.1 * dt);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < columns; c++) {
        const i = r * columns + c,
          left = c > 0 ? i - 1 : i,
          right = c < columns - 1 ? i + 1 : i,
          above = r > 0 ? i - columns : i,
          below = r < rows - 1 ? i + columns : i;
        nextX[i] = (vx[i] * 0.78 + (vx[left] + vx[right] + vx[above] + vx[below]) * 0.055) * worn;
        nextY[i] = (vy[i] * 0.78 + (vy[left] + vy[right] + vy[above] + vy[below]) * 0.055) * worn;
      }
    }
    let left = 0;
    for (let i = 0; i < vx.length; i++) {
      vx[i] = Math.abs(nextX[i]) < 0.5 ? 0 : nextX[i];
      vy[i] = Math.abs(nextY[i]) < 0.5 ? 0 : nextY[i];
      moved[i * 2] = clamp(moved[i * 2] * back + vx[i] * dt * 0.6, -FARTHEST, FARTHEST);
      moved[i * 2 + 1] = clamp(moved[i * 2 + 1] * back + vy[i] * dt * 0.6, -FARTHEST, FARTHEST);
      left += Math.abs(moved[i * 2]) + Math.abs(moved[i * 2 + 1]);
    }
    if (left < vx.length * 0.02) {
      this.stirred = false;
      moved.fill(0);
      vx.fill(0);
      vy.fill(0);
    }
    this.fresh = true;
  }

  /** Gives it to a program that reads it (AIR). */
  give({ u }: Program) {
    const { gl } = this.card;
    if (this.fresh) {
      gl.activeTexture(gl.TEXTURE0 + UNIT.air);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.columns, this.rows, gl.RG, gl.FLOAT, this.moved);
      this.fresh = false;
    }
    gl.uniform1i(u.uAir, UNIT.air);
    gl.uniform2f(u.uCells, this.columns, this.rows);
  }
}
