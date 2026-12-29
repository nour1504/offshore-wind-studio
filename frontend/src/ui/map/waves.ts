/** What moves on a map when something is placed or clicked: rings, and waves running over features. */
import { Marker } from "maplibre-gl";

import { prefersReducedMotion } from "../../motion";
import type { ProjectSource } from "./layers";
import type { Place } from "./page";
import type { MapStage } from "./stage";

/** A feature under a wave: its number, when the wave reaches it (ms), how strong it is there */
interface WaveItem {
  id: number;
  delay: number;
  amp: number;
}
/** The state of a feature the wave is over, from 0 (it arrives) to 1 (it has gone by) */
type Write = (k: number, amp: number) => Record<string, number>;
interface Placed {
  id: number;
  at: Place;
}

export function createWaves(stage: MapStage) {
  const { map } = stage;
  const running = new Map<string, () => void>();
  const rings = new Set<Marker>();
  stage.atEnd(() => {
    running.forEach((stop) => stop());
    rings.forEach((ring) => ring.remove());
  });

  /** Runs a wave over features through their state, removed at the end. One wave at a time over a
      source: a new one ends the one running. */
  const run = (source: ProjectSource, items: WaveItem[], span: number, write: Write) => {
    running.get(source)?.();
    if (!items.length || prefersReducedMotion()) return;
    const end = items.reduce((last, item) => Math.max(last, item.delay), 0) + span;
    const reached = new Float64Array(items.length);
    const keys = Object.keys(write(0, 1));
    const set = (item: WaveItem, k: number) => map.setFeatureState({ source, id: item.id }, write(k, item.amp));
    // Timed from the first frame drawn: a page busy with the click does not eat the start of the wave
    let start = -1,
      frame = 0;
    const stop = () => {
      running.delete(source);
      cancelAnimationFrame(frame);
      window.clearTimeout(safety);
      if (stage.ready) for (const { id } of items) for (const key of keys) map.removeFeatureState({ source, id }, key);
    };
    const step = (now: number) => {
      if (!stage.ready) return stop();
      if (start < 0) start = now;
      const t = now - start;
      items.forEach((item, n) => {
        const k = Math.min(1, Math.max(0, (t - item.delay) / span));
        if (k !== reached[n]) {
          reached[n] = k;
          set(item, k);
        }
      });
      if (t < end) frame = requestAnimationFrame(step);
      else stop();
    };
    for (const item of items) set(item, 0);
    frame = requestAnimationFrame(step);
    // A hidden window draws no frame: the states are cleared all the same
    const safety = window.setTimeout(stop, end + 1500);
    running.set(source, stop);
  };

  return {
    /** A ring that spreads from a point of the map and fades: a turbine placed or clicked. */
    ripple(at: Place) {
      if (prefersReducedMotion()) return;
      // MapLibre places the marker with a transform: the ring scales inside it
      const host = document.createElement("span"),
        ring = document.createElement("span");
      ring.className = "ows-map-ripple";
      host.append(ring);
      const marker = new Marker({ element: host }).setLngLat(at).addTo(map);
      rings.add(marker);
      window.setTimeout(() => {
        marker.remove();
        rings.delete(marker);
      }, 760);
    },
    /** Things added come in by a wave from a point of the screen (their middle by default), the
        nearest first */
    comeIn(
      source: ProjectSource,
      things: Placed[],
      write: (k: number) => Record<string, number>,
      from?: { x: number; y: number },
    ) {
      if (!things.length) return;
      const at = things.map((thing) => map.project(thing.at));
      const o = from ?? {
        x: at.reduce((sum, p) => sum + p.x, 0) / at.length,
        y: at.reduce((sum, p) => sum + p.y, 0) / at.length,
      };
      const r = at.map((p) => Math.hypot(p.x - o.x, p.y - o.y));
      const near = Math.min(...r);
      run(
        source,
        things.map(({ id }, n) => ({ id, delay: Math.min(480, (r[n] - near) * 1.3), amp: 1 })),
        380,
        write,
      );
    },
    /** From a turbine clicked, a wave of light runs through its neighbours */
    spread(from: Place, turbines: Placed[]) {
      const o = map.project(from),
        reach = 300;
      run(
        "turbines",
        turbines.flatMap(({ id, at }) => {
          const p = map.project(at);
          const r = Math.hypot(p.x - o.x, p.y - o.y);
          return r > reach ? [] : [{ id, delay: r * 1.4, amp: 0.3 + 0.7 * (1 - r / reach) }];
        }),
        420,
        (k, amp) => ({ w: Math.sin(Math.PI * k) * amp }),
      );
    },
  };
}
