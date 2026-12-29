/**
 * The turbine drawn in three dimensions, seen at three quarters: tower, nacelle, spinner and three
 * blades, lit from the upper left, with its diameter and its hub height beside it. A software
 * render in SVG (no WebGL): the faces are projected, sorted by depth and drawn as polygons.
 * The blades turn slowly and the view sways a little, at 30 images a second at most, paused off
 * screen, under the open menu and in a hidden window; a still image under reduced motion.
 */
import { useComputedColorScheme } from "@mantine/core";
import { memo, type RefObject, useEffect, useMemo, useRef, useState } from "react";

import { useFormat, useT } from "../../../i18n";
import { prefersReducedMotion, watchVisible } from "../../../motion";
import { messages } from "./messages";
import { model, shade, type V3 } from "./turbineModel";

/** The camera: turned by psi around the tower, slightly from above, in perspective. */
function cam(D: number, H: number, psi: number) {
  const R = D / 2,
    cy = (H + R) / 2,
    phi = 0.17,
    cp = Math.cos(psi),
    sp = Math.sin(psi),
    cf = Math.cos(phi),
    sf = Math.sin(phi),
    dist = (H + R) * 3.4;
  const rot = (q: V3): V3 => {
    const x1 = q[0] * cp - q[2] * sp,
      z1 = q[0] * sp + q[2] * cp;
    return [x1, q[1] * cf - z1 * sf, q[1] * sf + z1 * cf];
  };
  const view = (p: V3): V3 => {
    const v = rot([p[0], p[1] - cy, p[2]]);
    const s = dist / (dist - v[2]);
    return [v[0] * s, -v[1] * s, v[2]];
  };
  return { rot, view };
}

const ring = (r: number, n: number, f: (a: number, b: number) => V3) => {
  const out: V3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI;
    out.push(f(Math.cos(a) * r, Math.sin(a) * r));
  }
  return out;
};
const PSI = 0.82;

/** The scale and offset that fit the blades' circle and the sea in the drawing's frame. */
function fit(D: number, H: number) {
  const C = cam(D, H, PSI),
    R = D / 2,
    zr = model(D, H, 0).zr,
    pts: V3[] = [];
  ring(R, 48, (a, b) => [a, H + b, zr]).forEach((p) => pts.push(C.view(p)));
  ring(D * 0.3, 48, (a, b) => [a, 0, b]).forEach((p) => pts.push(C.view(p)));
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  pts.forEach((p) => {
    x0 = Math.min(x0, p[0]);
    x1 = Math.max(x1, p[0]);
    y0 = Math.min(y0, p[1]);
    y1 = Math.max(y1, p[1]);
  });
  const AL = 88,
    AR = 252,
    AT = 16,
    AB = 328;
  const k = Math.min((AR - AL) / (x1 - x0), (AB - AT) / (y1 - y0));
  return { k, ox: (AL + AR) / 2 - (k * (x0 + x1)) / 2, oy: (AT + AB) / 2 - (k * (y0 + y1)) / 2 };
}

const BASE = {
  dark: { w: [214, 222, 217], n: [236, 241, 238], s: [240, 244, 242], b: [242, 246, 244] },
  light: { w: [184, 195, 189], n: [196, 206, 200], s: [200, 210, 204], b: [204, 213, 208] },
} as const;

const f1 = (v: number) => v.toFixed(1);
const poly = (pp: V3[]) => pp.map((p) => `${f1(p[0])},${f1(p[1])}`).join(" ");

/** Everything drawn at time t (seconds). */
function scene(D: number, H: number, t: number, fk: ReturnType<typeof fit>, dark: boolean) {
  const psi = PSI + 0.055 * Math.sin(t * 0.42),
    th = 0.35 + t * 0.5;
  const C = cam(D, H, psi),
    M = model(D, H, th),
    R = M.R,
    zr = M.zr;
  const S = (p: V3): V3 => {
    const v = C.view(p);
    return [fk.ox + fk.k * v[0], fk.oy + fk.k * v[1], v[2]];
  };
  const faces = shade(M, C.rot, S, dark ? BASE.dark : BASE.light).map((face) => ({
    points: poly(face.p),
    fill: face.fill,
  }));
  const rr = ring(R, 72, (a, b) => [a, H + b, zr]).map(S);
  const top = S([0, H + R, zr]),
    bot = S([0, H - R, zr]),
    hub = S([0, H, zr]),
    foot = S([0, 0, 0]);
  const minX = Math.min(...rr.map((p) => p[0])),
    maxX = Math.max(...rr.map((p) => p[0]));
  const xd = minX - 14,
    xh = Math.max(maxX, foot[0] + D * 0.3 * fk.k) + 14;
  return {
    sea: poly(ring(D * 0.3, 56, (a, b) => [a, 0, b]).map(S)),
    sea2: poly(ring(D * 0.18, 48, (a, b) => [a, 0, b]).map(S)),
    faces,
    ring: poly(rr),
    lead: `M${f1(top[0])} ${f1(top[1])} H${f1(xd)} M${f1(bot[0])} ${f1(bot[1])} H${f1(xd)} M${f1(hub[0] + 5)} ${f1(hub[1])} H${f1(xh)} M${f1(foot[0])} ${f1(foot[1])} H${f1(xh)}`,
    dim:
      `M${f1(xd)} ${f1(top[1])} V${f1(bot[1])} M${f1(xd - 5)} ${f1(top[1])} h10 M${f1(xd - 5)} ${f1(bot[1])} h10` +
      ` M${f1(xh)} ${f1(hub[1])} V${f1(foot[1])} M${f1(xh - 5)} ${f1(hub[1])} h10 M${f1(xh - 5)} ${f1(foot[1])} h10`,
    hub,
    xd,
    xh,
    my: (top[1] + bot[1]) / 2,
    hy: (hub[1] + foot[1]) / 2,
  };
}

/** Seconds of motion, at 30 images a second at most, stopped out of view, under the open menu and in a hidden window;
    always 0 under reduced motion. */
function useClock(target: RefObject<Element | null>) {
  const [time, setTime] = useState(0);
  useEffect(() => {
    const element = target.current;
    if (!element || prefersReducedMotion()) return;
    let raf = 0,
      clock = 0,
      previous = 0,
      drawn = -Infinity;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (previous) clock += Math.min(0.1, (now - previous) / 1000);
      previous = now;
      if (now - drawn < 30) return;
      drawn = now;
      setTime(clock);
    };
    const run = (on: boolean) => {
      if (on && !raf) {
        previous = 0;
        raf = requestAnimationFrame(frame);
      } else if (!on && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    const stop = watchVisible(element, run);
    return () => {
      stop();
      run(false);
    };
  }, [target]);
  return time;
}

export const Turbine3D = memo(function Turbine3D({ diameter, height }: { diameter: number; height: number }) {
  const t = useT(messages);
  const f = useFormat();
  const dark = useComputedColorScheme("light") === "dark";
  const ref = useRef<SVGSVGElement>(null);
  const time = useClock(ref);
  const drawable = diameter > 0 && height > 0 && Number.isFinite(diameter) && Number.isFinite(height);
  // The frame is fitted again only when the diameter or the height changes
  const fitted = useMemo(() => (drawable ? fit(diameter, height) : null), [drawable, diameter, height]);
  const s = fitted ? scene(diameter, height, time, fitted, dark) : null;
  return (
    <svg
      ref={ref}
      className="ows-turbine-3d"
      viewBox="0 0 340 344"
      role="img"
      aria-label={`${t("card.diameter")} ${f.number(diameter, 0)} m, ${t("card.height")} ${f.number(height, 0)} m`}
    >
      {s && (
        <>
          <polygon className="m3-sea" points={s.sea} />
          <polygon className="m3-sea2" points={s.sea2} />
          <g className="m3-mesh">
            {s.faces.map((face, i) => (
              <polygon key={i} points={face.points} fill={face.fill} stroke={face.fill} />
            ))}
          </g>
          <polygon className="m3-ring" points={s.ring} />
          <path className="m3-lead" d={s.lead} />
          <path className="m3-dim" d={s.dim} />
          <circle className="m3-hub" cx={f1(s.hub[0])} cy={f1(s.hub[1])} r={2.6} />
          <text className="m3-k" x={f1(s.xd - 10)} y={f1(s.my - 3)} textAnchor="end">
            {t("card.diameter")}
          </text>
          <text
            className="m3-v"
            x={f1(s.xd - 10)}
            y={f1(s.my + 16)}
            textAnchor="end"
          >{`${f.number(diameter, 0)} m`}</text>
          <text className="m3-k" x={f1(s.xh + 10)} y={f1(s.hy - 3)}>
            {t("card.height")}
          </text>
          <text className="m3-v" x={f1(s.xh + 10)} y={f1(s.hy + 16)}>{`${f.number(height, 0)} m`}</text>
        </>
      )}
    </svg>
  );
});
