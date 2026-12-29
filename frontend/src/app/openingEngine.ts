/*
 * The opening of the application, drawn over its first page at launch: a green ball made of slices grows, turns
 * and opens, closes again and becomes the logo; its sea shows, its turbines rise, its letters come. It goes to its
 * place and the line is written beside it: the name steps up letter after letter and, a moment later, the signature
 * does the same, small, on the same line. Nothing that is there moves for what comes: the whole line, once written, is
 * in the middle of the window. Then the logo passes back over the line and takes it away and, in the same pass, leaves
 * to the right and takes the white page with it: the application is under it.
 *
 * Every image is known from its time: render(t) draws the image of that instant. The ball is drawn by the graphics
 * card (openingBall.ts) on a square of its own; the logo, the name and the signature (openingLetters.ts) each on a small
 * canvas, drawn again only when they change; the browser moves them: nothing is ever drawn over the whole window.
 */
import { clamp, mix, smoothstep as smooth } from "../motion";
import type { Ball, Pose } from "./openingBall";
import {
  cubicBezier,
  drawSign,
  INK,
  inOutCubic,
  layLetters,
  layoutSign,
  type Letters,
  outBack,
  outCubic,
  outQuart,
  prog,
  SIGNED,
  type SignLayout,
  STEP,
  stepUp,
} from "./openingLetters";

export const NAME = "Offshore Wind Studio";

// The two greens of the logo
const GREEN = "#17663b";
const DEEP = "#0e4d2c";

/** The timeline, in seconds. */
export const T = {
  ball: 0.15,
  grow: 0.79, // the ball comes, turning…
  turn: 0.36,
  turnLen: 1.96, // …until its slices are level
  open: 0.47,
  openLen: 1.3, // its slices move apart, then close again…
  whole: 1.62,
  wholeLen: 0.6, // …and melt into one body…
  square: 1.64,
  squareLen: 0.72, // …which takes the shape and the size of the logo
  sea: 1.72,
  seaLen: 0.45,
  plain: 2,
  plainLen: 0.38, // the light goes, the plain colours of the logo stay
  spin: 2.17,
  spinLen: 1.7, // the rotors turn as they rise, then come to rest
  turbines: [2.43, 2.33, 2.23],
  rise: 0.67,
  logo: 2.41, // the logo itself takes the place of the ball
  ows: 2.62,
  owsGap: 0.1,
  owsLen: 0.45,
  glide: 2.66,
  glideLen: 0.83, // it goes to its place…
  name: 2.83,
  nameGap: 0.053, // …and the letters of the name step up one after the other
  named: 4.17,
  sign: 4.55, // the name has been read: the signature comes
  sweep: 6.5,
  sweepLen: 0.75, // the logo passes over the line and takes it away: the time its pace is set on…
  leave: 6.5,
  leaveLen: 0.9, // …and, in the same pass, leaves to the right and takes the white page with it
  app: 6.85, // the application's own words come in
  end: 7.98,
};

const easeSoft = cubicBezier(0.42, 0, 0.18, 1);
const easeTurn = cubicBezier(0.36, 0.16, 0.2, 1);
const easeGlide = cubicBezier(0.6, 0, 0.12, 1);
const easeSweep = cubicBezier(0.6, 0, 0.25, 1); // it passes over the name

/** The instant the last pass is fastest (0…1), and how fast it is then. */
const PASS = (() => {
  let fast = 0,
    at = 0;
  for (let u = 0.05; u < 0.95; u += 0.0005) {
    const speed = (easeSweep(u + 1e-4) - easeSweep(u - 1e-4)) / 2e-4;
    if (speed > fast) {
      fast = speed;
      at = u;
    }
  }
  return { at, fast };
})();
const LEAVE = 1.14; // how far the edge of the white page goes, in widths of the window, for its corners to be gone too

// ------------------------------------------------------------------------------------- the logo

const SQUIRCLE = (() => {
  const pts = [];
  for (let i = 0; i < 240; i++) {
    const a = (i / 240) * Math.PI * 2;
    const c = Math.cos(a),
      s = Math.sin(a);
    pts.push(
      `${(128 + 128 * Math.sign(c) * Math.abs(c) ** 0.4).toFixed(2)} ${(128 + 128 * Math.sign(s) * Math.abs(s) ** 0.4).toFixed(2)}`,
    );
  }
  return new Path2D(`M${pts.join("L")}Z`);
})();

/** The three turbines of the logo, smallest (far, right) to largest (near, left); how far their rotors turn (degrees)
    as they rise, and as the logo leaves. */
const TURBINES = [
  {
    hub: [208, 127.71],
    base: 154.86,
    angle: 52,
    sweep: 720,
    nose: [207.24, 127.71, 1.09, 1.3],
    blade: "M.65 0C.87-6.51.54-15.2.17-21.5Q0-21.82-.17-21.5C-.65-16.29-.87-10.86-1.3-6.51C-1.74-3.69-1.52-1.52-.65 0Z",
    body: "M207.53 128.53L208.47 128.53L208.81 152.55L207.19 152.55ZM206.91 152.55h2.17v2.31h-2.17ZM206.1 152.55h3.8v.6h-3.8ZM207.57 126.63h4.56v2.17h-4.56Z",
  },
  {
    hub: [156, 112],
    base: 156.71,
    angle: 10,
    sweep: 600,
    nose: [154.75, 112, 1.79, 2.15],
    blade:
      "M1.07 0C1.43-10.73.89-25.04.29-35.41Q0-35.94-.29-35.41C-1.07-26.82-1.43-17.88-2.15-10.73C-2.86-6.08-2.5-2.5-1.07 0Z",
    body: "M155.22 113.34L156.78 113.34L157.34 152.91L154.66 152.91ZM154.21 152.91h3.58v3.8h-3.58ZM152.87 152.91h6.26v.89h-6.26ZM155.28 110.21h7.51v3.58h-7.51Z",
  },
  {
    hub: [74, 84],
    base: 160,
    angle: -12,
    sweep: 480,
    nose: [71.87, 84, 3.04, 3.65],
    blade:
      "M1.82 0C2.43-18.24 1.52-42.56.49-60.19Q0-61.1-.49-60.19C-1.82-45.6-2.43-30.4-3.65-18.24C-4.86-10.34-4.26-4.26-1.82 0Z",
    body: "M72.67 86.28L75.33 86.28L76.28 153.54L71.72 153.54ZM70.96 153.54h6.08v6.46h-6.08ZM68.68 153.54h10.64v1.52h-10.64ZM72.78 80.96h12.77v6.08h-12.77Z",
  },
].map((turbine) => ({ ...turbine, blade: new Path2D(turbine.blade), body: new Path2D(turbine.body) }));
const SPIN = 520;

const OWS =
  "M85.28 220.81Q79.45 220.81 75.22 218.27Q71 215.73 68.72 211.17Q66.44 206.61 66.44 200.56Q66.44 194.51 68.72 189.95Q71 185.39 75.22 182.85Q79.45 180.31 85.28 180.31Q91.11 180.31 95.34 182.85Q99.56 185.39 101.85 189.95Q104.13 194.51 104.13 200.56Q104.13 206.61 101.85 211.17Q99.56 215.73 95.34 218.27Q91.11 220.81 85.28 220.81ZM85.28 213.9Q88.98 213.95 91.44 212.31Q93.89 210.66 95.12 207.63Q96.35 204.61 96.35 200.56Q96.35 196.51 95.12 193.54Q93.89 190.57 91.44 188.92Q88.98 187.28 85.28 187.22Q81.58 187.17 79.13 188.81Q76.67 190.46 75.44 193.49Q74.21 196.51 74.21 200.56Q74.21 204.61 75.44 207.58Q76.67 210.55 79.13 212.2Q81.58 213.84 85.28 213.9ZM115.55 220 104.16 181.12H111.88L119.17 207.85L126.46 181.17L134.18 181.12L141.47 207.85L148.76 181.12H156.48L145.09 220H137.85L130.32 193.76L122.79 220ZM173.9 220.81Q169.58 220.81 166.12 219.28Q162.65 217.76 160.42 214.91Q158.19 212.06 157.6 208.12L165.26 206.99Q166.07 210.33 168.61 212.14Q171.15 213.95 174.39 213.95Q176.2 213.95 177.9 213.38Q179.6 212.82 180.7 211.71Q181.79 210.6 181.79 208.98Q181.79 208.39 181.61 207.84Q181.44 207.28 181.03 206.8Q180.63 206.31 179.89 205.88Q179.14 205.45 178.01 205.1L167.91 202.13Q166.78 201.8 165.28 201.21Q163.78 200.61 162.38 199.51Q160.97 198.4 160.04 196.58Q159.11 194.75 159.11 191.97Q159.11 188.06 161.08 185.47Q163.05 182.88 166.34 181.61Q169.64 180.34 173.63 180.36Q177.66 180.42 180.82 181.74Q183.98 183.06 186.11 185.59Q188.24 188.11 189.19 191.76L181.25 193.11Q180.82 191.22 179.66 189.92Q178.49 188.63 176.89 187.95Q175.28 187.28 173.53 187.22Q171.8 187.17 170.27 187.69Q168.75 188.22 167.79 189.22Q166.83 190.22 166.83 191.6Q166.83 192.87 167.61 193.66Q168.4 194.46 169.58 194.94Q170.77 195.43 172.01 195.75L178.76 197.59Q180.28 198 182.11 198.66Q183.95 199.32 185.64 200.49Q187.32 201.67 188.42 203.58Q189.51 205.5 189.51 208.44Q189.51 211.58 188.2 213.91Q186.89 216.25 184.68 217.77Q182.46 219.3 179.67 220.05Q176.87 220.81 173.9 220.81Z";
const OWS_LETTERS = (() => {
  const parts = OWS.split("ZM").map((d, i, all) => (i ? "M" : "") + d + (i < all.length - 1 ? "Z" : ""));
  return [parts[0] + parts[1], parts[2], parts[3]].map((d) => new Path2D(d)); // the O has a hole
})();

/** The turbines and the letters of the logo at time t, in its own drawing (256 × 256). */
function drawMarks(ctx: CanvasRenderingContext2D, t: number, swept: number) {
  const spun = SPIN * (1 - outCubic(prog(t, T.spin, T.spinLen)));
  TURBINES.forEach(({ hub, base, angle, sweep, nose: [noseX, noseY, noseW, noseH], blade, body }, k) => {
    const up = prog(t, T.turbines[k], T.rise);
    if (!up) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, 256, base);
    ctx.clip();
    ctx.translate(0, (1 - outBack(up, 1.1)) * (base - 20));
    ctx.fill(body);
    ctx.save();
    ctx.translate(hub[0], hub[1]);
    ctx.scale(0.88, 1);
    ctx.rotate(((angle - spun + sweep * swept) * Math.PI) / 180);
    for (let j = 0; j < 3; j++) {
      ctx.fill(blade);
      ctx.rotate((2 * Math.PI) / 3);
    }
    ctx.restore();
    ctx.beginPath();
    ctx.ellipse(noseX, noseY, noseW, noseH, 0, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();
  });
  OWS_LETTERS.forEach((letter, k) => {
    const up = prog(t, T.ows + k * T.owsGap, T.owsLen);
    if (!up) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, 2 * up);
    ctx.translate(0, (1 - outBack(up, 1.5)) * 34);
    ctx.fill(letter);
    ctx.restore();
  });
}

// ---------------------------------------------------------------------------------- the opening

/** The sizes and places of the opening in the window as it is, in pixels of the screen. */
interface Layout {
  W: number;
  H: number;
  dpr: number;
  /** The size of the logo as it is born, then in its place */
  born: number;
  size: number;
  /** Its middle: across the window as it is born, in its place, once it has passed over the line; down the window */
  middle: number;
  rest: number;
  across: number;
  y: number;
  /** What it gathers in speed as it leaves */
  haste: number;
  /** The name, and where its canvas is in the window; where it starts in that canvas, and its line, from its left and its top */
  name: Letters;
  left: number;
  top: number;
  margin: number;
  line: number;
  /** The same for the signature */
  sign: SignLayout;
  signLeft: number;
  signTop: number;
  signMargin: number;
  signLine: number;
}

/** The shadow the white page casts on the application: how far it goes, in pixels of the page, and how dark it is along it. */
const SHADE = 110;
const SHADES = [
  [0, 0],
  [0.6, 0.05],
  [1, 0.2],
];

/** How long the graphics card may take to draw the ball, in ms: most of an image of the screen. */
const ENOUGH = 12;

/** The shadow under the ball: how dark it is, from its middle to its edge. */
const UNDER = [
  [0, 0.2],
  [0.5, 0.076],
  [1, 0],
];

/** What draws in a canvas, by the processor: the graphics card would stop to prepare itself at each new kind of shape. */
const pen = (canvas: HTMLCanvasElement) => canvas.getContext("2d", { willReadFrequently: true })!;
/** The same for small letters: each exactly at its place, not on the nearest pixel. */
const finePen = (canvas: HTMLCanvasElement) =>
  Object.assign(pen(canvas), { textRendering: "geometricPrecision" as const });

export class Opening {
  private readonly paper = document.createElement("div");
  private readonly edge = document.createElement("canvas");
  private readonly ground = document.createElement("canvas");
  private readonly name = document.createElement("canvas");
  private readonly sign = document.createElement("canvas");
  private readonly logo = document.createElement("canvas");
  private readonly shade = document.createElement("canvas");
  private readonly ball: Ball | null;
  private L!: Layout;
  /** How finely the ball is drawn: 1 each pixel of the screen, less on a computer that would be late */
  private fine = 1;
  /** What the logo, the name and the signature show, while it does not change */
  private shown = { logo: "", name: "", sign: "" };

  /** Draws the opening in `root`, which covers the whole window; without the ball (motion off, or no WebGL 2) the
      logo, the name and the signature simply fade in, then out. */
  constructor(
    private readonly root: HTMLElement,
    ball: Ball | null,
  ) {
    this.ball = ball?.prepare() ? ball : null;
    this.paper.className = "ows-opening-paper";
    root.append(
      this.paper,
      this.edge,
      this.ground,
      ...(this.ball ? [this.ball.canvas] : []),
      this.sign,
      this.name,
      this.logo,
    );
    this.layout();
  }

  /** Draws the ball less finely where its heaviest image takes too long (a virtual machine, without a graphics card). */
  tune() {
    if (!this.ball) return;
    let took = Infinity;
    // the first image, for which the graphics card prepares itself, does not count
    for (let k = 0; k < 4; k++) {
      const before = performance.now();
      this.drawBall(T.square + 0.1);
      this.ball.settle();
      if (k) took = Math.min(took, performance.now() - before);
    }
    if (took <= ENOUGH) return;
    this.fine = Math.max(0.4, Math.sqrt(ENOUGH / took));
    this.layout();
  }

  /** Sizes and places everything for the window as it is (to call again when its size changes). */
  layout() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(this.root.clientWidth * dpr),
      H = Math.round(this.root.clientHeight * dpr);
    const whole = Math.min(W, 1.9 * H),
      em = 0.052 * whole;
    const size = Math.round(0.0945 * whole),
      born = 0.186 * whole;
    const measure = pen(this.name),
      name = layLetters(measure, NAME, em);
    const tall = measure.measureText("H").actualBoundingBoxAscent,
      low = measure.measureText(NAME.slice(-1)).actualBoundingBoxDescent;
    const y = Math.round(H / 2),
      baseline = Math.round(y + tall / 2);

    // the signature stands on the line of the name, the foot of its b level with the foot of the last o; the whole is in
    // the middle of the window
    const sign = layoutSign(finePen(this.sign), 0.24 * em),
      gap = 0.17 * em,
      foot = baseline + Math.round(low - sign.low);
    const start = Math.round((W - size - 0.54 * em - name.wide - gap - sign.w) / 2);
    const text = start + size + 0.54 * em,
      signed = text + name.wide + gap;
    const rest = start + size / 2,
      across = signed + sign.w - 0.2 * size;
    // in a window much wider than the name the page has far to go: the logo gathers a little more speed, to be gone in time
    const spare = 1.3 / T.sweepLen - PASS.at;
    const haste = Math.max(
      0,
      ((LEAVE * W) / (across - rest) - easeSweep(PASS.at) - PASS.fast * spare) / (spare * spare),
    );
    const margin = Math.ceil(0.1 * em),
      left = Math.floor(text) - margin,
      line = Math.ceil(em);
    const signMargin = Math.ceil(0.1 * em),
      signLeft = Math.floor(signed) - signMargin,
      signLine = Math.ceil(0.3 * em);
    this.L = {
      W,
      H,
      dpr,
      born,
      size,
      middle: W / 2,
      rest,
      across,
      y,
      haste,
      name,
      left,
      top: baseline - line,
      margin: text - left,
      line,
      sign,
      signLeft,
      signTop: foot - signLine,
      signMargin: signed - signLeft,
      signLine,
    };

    this.resize(this.name, Math.ceil(name.wide) + 2 * margin, Math.ceil(1.9 * em));
    this.resize(this.logo, Math.ceil(born) + 4);
    this.resize(this.sign, Math.ceil(sign.w) + 2 * signMargin, 2 * signLine);
    // the page that leaves: its edge, curved, and the shadow of it, on a strip that goes with it
    const deep = Math.round(SHADE * dpr);
    this.resize(this.edge, Math.ceil(0.12 * W) + deep + 2, H);
    this.resize(this.shade, deep, 1);
    const shade = this.shade.getContext("2d")!,
      fade = shade.createLinearGradient(0, 0, deep, 0);
    for (const [at, dark] of SHADES) fade.addColorStop(at, `rgba(13,38,27,${dark})`);
    shade.fillStyle = fade;
    shade.fillRect(0, 0, deep, 1);

    if (this.ball) {
      const side = 2 * Math.ceil(0.86 * born);
      this.ball.size(Math.round(side * this.fine));
      this.sized(this.ball.canvas, side, side);
      this.place(this.ball.canvas, Math.round(this.L.middle) - side / 2, y - side / 2);
      const far = Math.ceil(born),
        low = Math.ceil(0.145 * born);
      this.resize(this.ground, 2 * far, 2 * low);
      const ground = pen(this.ground),
        under = ground.createRadialGradient(0, 0, 0, 0, 0, 1);
      for (const [at, dark] of UNDER) under.addColorStop(at, `rgba(16,60,38,${dark})`);
      ground.setTransform(far, 0, 0, low, far, low);
      ground.fillStyle = under;
      ground.fillRect(-1, -1, 2, 2);
    }
    this.shown = { logo: "", name: "", sign: "" };
  }

  /** Gives an element its size in the page, from its size in pixels of the screen. */
  private sized(element: HTMLElement, w: number, h: number) {
    element.style.width = `${w / this.L.dpr}px`;
    element.style.height = `${h / this.L.dpr}px`;
  }
  private resize(canvas: HTMLCanvasElement, w: number, h = w) {
    canvas.width = w;
    canvas.height = h;
    this.sized(canvas, w, h);
  }
  /** Moves an element: its left and its top, in pixels of the screen. */
  private place(element: HTMLElement, x: number, y: number, more = "") {
    element.style.transform = `translate(${x / this.L.dpr}px, ${y / this.L.dpr}px)${more}`;
  }

  /**
   * How far the logo has gone on its last pass, in times the way over the line. It sets off as it does to pass over
   * the line and, from its fastest instant on, keeps that speed: it does not slow, and leaves with the page.
   */
  private passed(t: number) {
    const { at, fast } = PASS,
      u = (t - T.sweep) / T.sweepLen;
    if (u <= at) return easeSweep(u);
    return easeSweep(at) + (u - at) * (fast + this.L.haste * (u - at));
  }

  /** The image at time t (seconds). */
  render(t: number) {
    if (!this.ball) return this.renderStill(t);
    const { middle, rest, across, born, size } = this.L;
    const placed = easeGlide(prog(t, T.glide, T.glideLen)),
      swept = this.passed(t),
      gone = (across - rest) * swept;
    const x = t < T.sweep ? mix(middle, rest, placed) : rest + gone,
      passing = t < T.sweep ? x + size / 2 : x;
    this.drawBall(t);
    this.drawLogo(t, x, mix(born, size, placed), swept);
    this.drawName(t, passing);
    this.drawSignature(t, passing);
    this.leave(gone);
  }

  private drawBall(t: number) {
    const ball = this.ball!,
      seen = t >= T.ball && t < T.logo;
    ball.canvas.style.visibility = this.ground.style.visibility = seen ? "visible" : "hidden";
    if (!seen) return;
    const { born, middle, y } = this.L;
    const square = easeSoft(prog(t, T.square, T.squareLen));
    const grown = outBack(prog(t, T.ball, T.grow), 1);
    const size = born * mix(1.5 * Math.max(0.02, grown), 1, square);
    // it comes fast, and takes its time to be level
    const turned = 0.4 * outQuart(prog(t, T.ball, 1.6)) + 0.6 * easeTurn(prog(t, T.turn, T.turnLen));
    const tip = -mix(2.75, -Math.PI, turned),
      roll = 2.1 * (1 - turned ** 0.8);
    const [a, b, c, d] = [Math.cos(tip), Math.sin(tip), Math.cos(roll), Math.sin(roll)];
    const pose: Pose = {
      half: (this.fine * size) / 2,
      turn: [c, -d * a, d * b, d, c * a, -c * b, 0, b, a],
      round: mix(2, 5, square),
      sliced: 1 - easeSoft(prog(t, T.whole, T.wholeLen)),
      gap: 0.03 + 0.66 * Math.sin(Math.PI * inOutCubic(prog(t, T.open, T.openLen))),
      sea: easeSoft(prog(t, T.sea, T.seaLen)),
      flat: inOutCubic(prog(t, T.plain, T.plainLen)),
      depth: 0.06 * (1 - square),
    };
    ball.draw(pose);
    this.place(this.ground, middle - born, y + 0.62 * size - 0.145 * born, ` scale(${(0.62 * size) / born})`);
    this.ground.style.opacity = String(clamp(grown, 0, 1) * (1 - square));
  }

  private drawLogo(t: number, x: number, size: number, swept: number) {
    const { W, H, y } = this.L,
      side = this.logo.width;
    const seen = t >= T.turbines[2] && x - size < W;
    this.logo.style.visibility = seen ? "visible" : "hidden";
    if (!seen) return;
    // the canvas goes from pixel to pixel, the logo in it takes what is left
    const left = Math.round(x - side / 2),
      top = Math.round(y - side / 2);
    this.place(this.logo, left, top);
    const state = t >= T.spin + T.spinLen && t < T.sweep ? `${W}×${H}` : "";
    if (state && state === this.shown.logo) return;
    this.shown.logo = state;
    const ctx = pen(this.logo);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, side, side);
    ctx.setTransform(size / 256, 0, 0, size / 256, x - left - size / 2, y - top - size / 2);
    ctx.save();
    if (t >= T.logo) {
      ctx.fillStyle = GREEN;
      ctx.fill(SQUIRCLE);
    }
    ctx.clip(SQUIRCLE);
    if (t >= T.logo) {
      ctx.fillStyle = DEEP;
      ctx.fillRect(0, 152, 256, 104);
    }
    ctx.fillStyle = "#fff";
    drawMarks(ctx, t, swept);
    ctx.restore();
  }

  /** The name, right of `from`: what the logo has not uncovered yet, or has taken away, is not drawn. */
  private drawName(t: number, from: number) {
    const { W, H, name, left, top, margin, line } = this.L;
    const seen = t >= T.name && from < left + this.name.width;
    this.name.style.visibility = seen ? "visible" : "hidden";
    if (!seen) return;
    this.place(this.name, left, top);
    const state = t >= T.named && t < T.sweep ? `${W}×${H}` : "";
    if (state && state === this.shown.name) return;
    this.shown.name = state;
    const ctx = pen(this.name);
    ctx.clearRect(0, 0, this.name.width, this.name.height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(from - left, 0, left + this.name.width - from, this.name.height);
    ctx.clip();
    ctx.translate(margin, line);
    ctx.font = name.font;
    ctx.fillStyle = INK;
    name.letters.forEach(({ letter, x }, i) =>
      stepUp(ctx, prog(t, T.name + i * T.nameGap, STEP), name.em, () => ctx.fillText(letter, x, 0)),
    );
    ctx.restore();
  }

  /** The signature, at the right of the name: the logo takes it away too. */
  private drawSignature(t: number, from: number) {
    const { W, H, sign, signLeft, signTop, signMargin, signLine } = this.L;
    const seen = t >= T.sign && from < signLeft + this.sign.width;
    this.sign.style.visibility = seen ? "visible" : "hidden";
    if (!seen) return;
    this.place(this.sign, signLeft, signTop);
    const ctx = finePen(this.sign),
      whole = `${W}×${H}`,
      came = t >= T.sign + SIGNED;
    if (!came || this.shown.sign !== whole) {
      ctx.clearRect(0, 0, this.sign.width, this.sign.height);
      ctx.save();
      ctx.translate(signMargin, signLine);
      drawSign(ctx, sign, t - T.sign);
      ctx.restore();
      this.shown.sign = came ? whole : "";
    }
    if (from > signLeft) {
      ctx.clearRect(0, 0, from - signLeft, this.sign.height);
      this.shown.sign = "";
    }
  }

  /**
   * The white page leaves with the logo, as far behind it as the logo was from the left of the window, and the
   * application shows where it was, in its shadow. Its edge is drawn from the height of the logo: there it goes
   * first, its top and its bottom follow.
   */
  private leave(gone: number) {
    const { W, H, y } = this.L,
      { width: w } = this.edge;
    const far = gone / (LEAVE * W),
      leaving = far > 0 && far < 1;
    this.paper.style.visibility = far < 1 ? "visible" : "hidden";
    this.edge.style.visibility = leaving ? "visible" : "hidden";
    const right = leaving ? Math.ceil(gone) : 0;
    this.place(this.paper, right, 0);
    if (!leaving) return;
    this.place(this.edge, right - w, 0);
    const lag = 0.12 * W * Math.sin(Math.PI * far) ** 1.2,
      tall = Math.max(y, H - y),
      deep = this.shade.width,
      step = 4;
    const at = (row: number) => w + gone - right - lag * ((row - y) / tall) ** 2;
    const ctx = this.edge.getContext("2d")!;
    ctx.clearRect(0, 0, w, H);
    for (let row = 0; row < H; row += step) ctx.drawImage(this.shade, at(row + step / 2) - deep + 1, row, deep, step);
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.moveTo(w, 0);
    for (let i = 0; i <= 64; i++) ctx.lineTo(at((H * i) / 64), (H * i) / 64);
    ctx.lineTo(w, H);
    ctx.fill();
  }

  /** Motion turned off: the logo, the name and the signature, in their place, simply fade in, then out. */
  private renderStill(t: number) {
    const { rest, size } = this.L;
    this.drawLogo(T.named, rest, size, 0);
    this.drawName(T.named, 0);
    this.drawSignature(T.sweep, 0);
    this.edge.style.visibility = this.ground.style.visibility = "hidden";
    this.logo.style.opacity =
      this.name.style.opacity =
      this.sign.style.opacity =
        String(smooth(0.15, 0.7, t) * (1 - smooth(T.app - 0.1, T.app + 0.3, t)));
    this.paper.style.opacity = String(1 - smooth(T.app, T.app + 0.42, t));
  }
}
