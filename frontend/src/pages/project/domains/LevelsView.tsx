/**
 * The levels the settings give, drawn in three dimensions (levelsDrawing.ts): the column and its
 * bottom seen close, or the 3D view over the domains, which turns by hand, spreads its levels evenly
 * on a click and magnifies them with the wheel.
 */
import { useComputedColorScheme } from "@mantine/core";
import { memo, useLayoutEffect, useMemo, useRef } from "react";

import type { Case } from "../../../api/types";
import { defineMessages, useFormat, useT } from "../../../i18n";
import { type DrawingOptions, type Footprint, type LevelsDrawing, mountLevels, type RotorSize } from "./levelsDrawing";

const messages = defineMessages({
  en: {
    drawing: "Vertical levels and the turbine of the project, three-quarter view, with the rotor seen close",
    bare: "Vertical levels, three-quarter view, with the bottom seen close",
    cube: "Vertical levels over the domains in 3D: drag or left and right arrows to turn, click or Enter to spread the levels, then wheel or up and down arrows to magnify",
    level: "Level",
    height: "Height",
    thickness: "Thickness",
    rotor: "Rotor",
  },
  fr: {
    drawing: "Niveaux verticaux et éolienne du projet, vue de trois quarts, avec le rotor vu de près",
    bare: "Niveaux verticaux, vue de trois quarts, avec le bas vu de près",
    cube: "Niveaux verticaux au-dessus des domaines en 3D : glisser ou flèches gauche et droite pour tourner, cliquer ou Entrée pour écarter les niveaux, puis molette ou flèches haut et bas pour agrandir",
    level: "Niveau",
    height: "Hauteur",
    thickness: "Épaisseur",
    rotor: "Rotor",
  },
});

type Domain = Case["grid"]["domains"][number];

/** Footprints of the domains, as shares of the outer one. */
function footprints(domains: Domain[]): Footprint[] {
  const all: Footprint[] = [];
  domains.forEach((d, n) => {
    const above = all[d.parent_id - 1] ?? all[0],
      parent = domains[d.parent_id - 1] ?? domains[0];
    if (n === 0 || !above) return void all.push({ x: 0, y: 0, w: 1, h: 1 });
    const we = Math.max(1, parent.e_we - 1),
      sn = Math.max(1, parent.e_sn - 1);
    const w = ((d.e_we - 1) / d.parent_grid_ratio / we) * above.w,
      h = ((d.e_sn - 1) / d.parent_grid_ratio / sn) * above.h;
    all.push({
      x: above.x + ((d.i_parent_start - 1) / we) * above.w,
      y: above.y + above.h - ((d.j_parent_start - 1) / sn) * above.h - h,
      w,
      h,
    });
  });
  return all;
}

export const LevelsView = memo(function LevelsView({
  heights,
  middles,
  rotor,
  shown,
  cube,
  curtain,
  domains,
}: {
  heights: number[];
  middles: number[];
  rotor: RotorSize | null;
  shown: number;
  cube: boolean;
  curtain: boolean;
  domains: Domain[];
}) {
  const t = useT(messages);
  const f = useFormat();
  const dark = useComputedColorScheme("light") === "dark";
  const host = useRef<HTMLDivElement>(null);
  const drawing = useRef<LevelsDrawing | null>(null);
  const hub = rotor?.hub_height_m ?? 0,
    diameter = rotor?.rotor_diameter_m ?? 0,
    outer = domains[0];
  const options = useMemo<DrawingOptions>(
    () => ({
      heights,
      middles,
      shown,
      cube,
      curtain,
      dark,
      rotor: hub > 0 && diameter > 0 ? { hub_height_m: hub, rotor_diameter_m: diameter } : null,
      domains: footprints(domains),
      aspect: outer ? Math.max(1, outer.e_sn - 1) / Math.max(1, outer.e_we - 1) : 1,
      words: { level: t("level"), height: t("height"), thickness: t("thickness"), rotor: t("rotor") },
      number: f.number,
    }),
    [heights, middles, shown, cube, curtain, dark, hub, diameter, domains, outer, t, f],
  );
  const latest = useRef(options);
  latest.current = options;
  useLayoutEffect(() => {
    drawing.current = mountLevels(host.current!, latest.current);
    return () => {
      drawing.current?.dispose();
      drawing.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    drawing.current?.update(options);
    host.current!.firstElementChild?.setAttribute("aria-label", t(cube ? "cube" : options.rotor ? "drawing" : "bare"));
  }, [options, cube, t]);
  return <div ref={host} className="ows-levels-drawing" data-cube={cube || undefined} />;
});
