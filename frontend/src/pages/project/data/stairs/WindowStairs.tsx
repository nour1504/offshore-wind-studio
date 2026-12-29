/**
 * The calculation windows as a spiral staircase: one step per window in time order, the spin-up a
 * hatched ledge before it; many windows group by month, then year, until zoomed. Above it, how many
 * calculations and the part seen; the step under the pointer has its card (StepCard.tsx); the order
 * of computation is played on the steps seen. A view only: the plan and the server's order stay.
 * Data model.ts, geometry spiral.ts, drawing Staircase.tsx, navigation view.ts and useStairsView.ts.
 */
import { Box, Tooltip, UnstyledButton } from "@mantine/core";
import { useElementSize, useReducedMotion } from "@mantine/hooks";
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";

import type { WindowPlan } from "../../../../api/method";
import { CLOCK, defineMessages, HOUR_MS, useFormat, useT } from "../../../../i18n";
import { clamp } from "../../../../motion";
import { GlyphFocus, GlyphPlayStop, GlyphZoomIn, GlyphZoomOut } from "../../../../ui/icons";
import { SwapText } from "../../../../ui/Motion";
import {
  blocks,
  buildStairs,
  detail,
  type Layer,
  orderSeen,
  type Played,
  seenBlocks,
  type Stairs,
  type Target,
} from "./model";
import { barLayer, PeriodBar } from "./PeriodBar";
import { climb, drawn, frame, hourAt, outerEdge } from "./spiral";
import { Dates, Fills, Lifted, OPENING, Staircase } from "./Staircase";
import { type CardContent, type Spot, StepCard } from "./StepCard";
import { useStairsView } from "./useStairsView";
import { type Limits, type Range, whole } from "./view";

const messages = defineMessages({
  en: {
    label: "Calculation windows, from {start} to {end}",
    calcs: "{n|calculation|calculations}",
    start: "Start",
    end: "End",
    years: "{n|# year|# years}",
    months: "{n|# month|# months}",
    windows: "{n|# window|# windows}",
    days: "{n|# day|# days}",
    windowWord: "{n|window|windows}",
    spin: "spin-up",
    noSpin: "no spin-up",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    whole: "Whole period",
    play: "Play the order of computation",
    stop: "Stop",
  },
  fr: {
    label: "Fenêtres de calcul, du {start} au {end}",
    calcs: "{n|calcul|calculs}",
    start: "Début",
    end: "Fin",
    years: "{n|# an|# ans}",
    months: "{n|# mois|# mois}",
    windows: "{n|# fenêtre|# fenêtres}",
    days: "{n|# jour|# jours}",
    windowWord: "{n|fenêtre|fenêtres}",
    spin: "spin-up",
    noSpin: "sans spin-up",
    zoomIn: "Zoomer",
    zoomOut: "Dézoomer",
    whole: "Toute la période",
    play: "Rejouer l'ordre de calcul",
    stop: "Arrêter",
  },
});

const HEIGHT = 500;
/** Bars of a card's small staircase: past that many windows, each bar stands for a few in a row */
const BARS_MOST = 40;

/** The setting pointed at under the staircase, shown on it: the length of a window, or the spin-up. */
export type Marked = "length" | "spin" | null;

export function WindowStairs({ plan, marked = null }: { plan: WindowPlan; marked?: Marked }) {
  const t = useT(messages);
  const f = useFormat();
  const reduced = useReducedMotion();
  const hatch = useId().replace(/:/g, "");
  const { ref: box, width } = useElementSize();
  const [svg, setSvg] = useState<SVGSVGElement | null>(null);
  const stairs = useMemo(() => buildStairs(plan), [plan]);
  const geometry = useMemo(
    () => frame(Math.max(1, width), HEIGHT, climb(stairs.span, stairs.typical)),
    [width, stairs],
  );
  // Down to about five windows over the whole turn
  const limits = useMemo<Limits>(
    () => ({
      span: stairs.span,
      shortest: stairs.count <= 5 ? stairs.span : Math.min(stairs.span, 5 * stairs.typical),
    }),
    [stairs],
  );
  const [pointed, setPointed] = useState<Target | null>(null);
  const [played, setPlayed] = useState<Played | null>(null);
  // A new plan: nothing is pointed at, nothing plays
  const [of, setOf] = useState(stairs);
  if (of !== stairs) {
    setOf(stairs);
    setPointed(null);
    setPlayed(null);
  }
  const rangeRef = useRef<Range>(whole(limits));

  const nav = useStairsView(svg, limits, stairs.origin, {
    hourAt: (sx, sy) => hourAt(sx, sy, drawn(rangeRef.current, stairs.typical), geometry),
    dragSpan: geometry.sweepLength * 0.9,
    onClick: () => pointed && open(pointed),
  });
  const { range, moving } = nav;
  rangeRef.current = range;
  const zoomed = range.t1 - range.t0 < limits.span - 1e-6;
  const single = stairs.count === 1;
  const resting = !moving && !played;

  /** A month or a year fills the turn exactly; a window comes with two others on each side. */
  function open({ layer, index }: Target) {
    const { h0, h1 } = blocks(stairs, layer)[index];
    const around = layer === "windows" ? 2 * stairs.typical : 0;
    nav.animateTo({ t0: h0 - around, t1: h1 + around });
  }

  // The opening, once: from the first date to the last
  const [intro, setIntro] = useState(!reduced);
  useEffect(() => {
    const done = window.setTimeout(() => setIntro(false), OPENING + 800);
    return () => window.clearTimeout(done);
  }, []);

  // The order of computation: the blocks seen light up one after the other and stay lit
  useEffect(() => {
    if (!played) return;
    const total = played.rank.size;
    const wait = played.lit === 0 ? 420 : played.lit < total ? clamp(4500 / total, 140, 360) : 1400;
    const next = window.setTimeout(
      () => setPlayed(played.lit < total ? { ...played, lit: played.lit + 1 } : null),
      wait,
    );
    return () => window.clearTimeout(next);
  }, [played]);
  // Any move ends it, and leaves the step under the pointer
  useEffect(() => {
    if (!moving) return;
    setPlayed(null);
    setPointed(null);
  }, [moving]);
  const play = () => {
    setIntro(false);
    setPointed(null);
    setPlayed(played ? null : orderSeen(stairs, range));
  };

  const point = (next: Target | null) => {
    if (!resting) return;
    setPointed((before) => (before?.layer === next?.layer && before?.index === next?.index ? before : next));
  };
  const move = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.buttons) return;
    const step = (event.target as Element).closest("[data-k]");
    if (!step) return point(null);
    const [layer, index] = step.getAttribute("data-k")!.split(":");
    point({ layer: layer as Layer, index: Number(index) });
  };

  const words = useMemo(() => {
    const date = (options: Intl.DateTimeFormatOptions) => {
      const format = f.utc(options);
      return (time: number) => format.format(time).replace(",", "");
    };
    return {
      day: date({ day: "numeric" }),
      dayMonth: date({ day: "numeric", month: "long" }),
      dayMonthShort: date({ day: "numeric", month: "short" }),
      dayHour: date({ day: "numeric", month: "short", ...CLOCK }),
      month: date({ month: "long", year: "numeric" }),
    };
  }, [f]);

  // The card of the step under the pointer, else, while a setting is pointed at, of the first window
  // seen that has the length set (a block may begin with a shorter one)
  const target = useMemo<Target | null>(() => {
    if (!resting) return null;
    if (pointed) return pointed;
    if (!marked) return null;
    const seen = stairs.steps.filter((s) => s.x0 >= range.t0 - 1e-6 && s.x1 <= range.t1 + 1e-6);
    return {
      layer: "windows",
      index: (seen.find((s) => s.x1 - s.x0 > stairs.typical - 1e-6) ?? seen[0] ?? stairs.steps[0]).index,
    };
  }, [resting, pointed, marked, stairs, range]);
  const spot = useMemo<Spot | null>(() => {
    const block = target && width > 0 ? blocks(stairs, target.layer)[target.index] : undefined;
    if (!target || !block || block.h1 <= range.t0 || block.h0 >= range.t1) return null;
    const tie = outerEdge(block.h0, block.h1, drawn(range, stairs.typical), geometry);
    const side = tie.outX >= 0 ? 1 : -1;
    // Beside the staircase, past the dates when they are written; in a narrow window, in the corner
    const cardWidth = width < 1100 ? 204 : 232;
    const gap = detail(stairs, range).windows > 0.6 ? 86 : 46;
    const reach =
      side > 0
        ? Math.max(geometry.cx + geometry.rOut + gap, tie.x + 40)
        : Math.min(geometry.cx - geometry.rOut - gap, tie.x - 40) - cardWidth;
    const x = clamp(reach, 6, width - cardWidth - 6);
    const fits = side > 0 ? x >= geometry.cx + geometry.rOut + 12 : x + cardWidth <= geometry.cx - geometry.rOut - 12;
    const behind = tie.sin <= 0;
    return {
      side,
      x,
      tie,
      width: cardWidth,
      lit: pointed ? null : marked,
      // A little above the steps behind, below those in front: the thread crosses no other step
      top: (height) =>
        fits ? clamp(tie.y + tie.sin * 64 - height / 2, 6, HEIGHT - height - 6) : behind ? 6 : HEIGHT - height - 6,
      content: cardContent(stairs, target),
    };

    function cardContent(of: Stairs, { layer, index }: Target): CardContent {
      if (layer === "windows") {
        const step = of.steps[index];
        const full = of.typical + of.spinUp;
        const from = of.origin + step.x0 * HOUR_MS,
          to = of.origin + step.x1 * HOUR_MS;
        const midnight = from % (24 * HOUR_MS) === 0 && to % (24 * HOUR_MS) === 0;
        const month = (time: number) => new Date(time).getUTCMonth();
        return {
          kind: "window",
          title: midnight
            ? `${month(from) === month(to) ? words.day(from) : words.dayMonth(from)} – ${words.dayMonth(to)}`
            : `${words.dayHour(from)} – ${words.dayHour(to)}`,
          alt: index % 2 === 1,
          spin: (step.x0 - step.s0) / full,
          useful: (step.x1 - step.x0) / full,
          spinWord: t(step.window.restart ? "noSpin" : "spin"),
          spinHours: step.window.restart ? null : `${f.number(step.x0 - step.s0, 0)} h`,
          hours: `${f.number(step.x1 - step.x0, 0)} h`,
        };
      }
      const group = of[layer][index];
      const count = group.last - group.first + 1;
      const month = words.month(group.time);
      const each = Math.ceil(count / BARS_MOST);
      return {
        kind: "group",
        title:
          layer === "years"
            ? String(new Date(group.time).getUTCFullYear())
            : month.charAt(0).toUpperCase() + month.slice(1),
        count: f.number(count, 0),
        word: t("windowWord", { n: count }),
        steps:
          layer === "years"
            ? of.months
                .filter((m) => m.first >= group.first && m.last <= group.last)
                .map((m, k) => ({ share: m.x1 - m.x0, alt: k % 2 === 1 }))
            : Array.from({ length: Math.ceil(count / each) }, (_, k) => {
                const first = group.first + k * each;
                return {
                  share: of.steps[Math.min(group.last, first + each - 1)].x1 - of.steps[first].x0,
                  alt: Math.floor(first / each) % 2 === 1,
                };
              }),
      };
    }
  }, [target, pointed, marked, stairs, range, geometry, width, words, f, t]);

  // The part seen, in words: its dates, how many blocks it shows, its month or year in the centre
  const from = stairs.origin + Math.max(range.t0, stairs.spinUp) * HOUR_MS;
  const to = stairs.origin + range.t1 * HOUR_MS;
  // Within one day: the hours tell the two ends apart
  const sameDay = words.dayMonthShort(from) === words.dayMonthShort(to) && to - from < 48 * HOUR_MS;
  const edge = (time: number) => (sameDay ? words.dayHour(time) : f.date(new Date(time).toISOString()));
  const seen = () => {
    if (single) {
      const hours = Math.round((to - from) / HOUR_MS);
      return hours % 24 ? `${f.number(hours, 0)} h` : t("days", { n: hours / 24 });
    }
    const { layer, seen: list } = seenBlocks(stairs, range);
    return t(layer, { n: list.length });
  };
  // While the part seen moves the count waits, then rolls to what is there
  const lastSeen = useRef("");
  if (!moving) lastSeen.current = seen();
  const yearOf = (time: number) => new Date(time).getUTCFullYear();
  const days = (range.t1 - range.t0) / 24;
  const centre =
    days > 200
      ? yearOf(from) === yearOf(to - 1)
        ? String(yearOf(from))
        : `${yearOf(from)} – ${yearOf(to - 1)}`
      : days > 20
        ? words.month(stairs.origin + ((range.t0 + range.t1) / 2) * HOUR_MS)
        : sameDay
          ? words.dayMonth(from)
          : `${words.dayMonthShort(from)} – ${words.dayMonthShort(to)}`;

  // The segment of the bar the step under the pointer is in
  const marks = stairs[barLayer(stairs)];
  const under = pointed && blocks(stairs, pointed.layer)[pointed.index];
  const button = (label: string, icon: ReactNode, onClick: () => void, off = false, on = false) => (
    <Tooltip label={label}>
      <UnstyledButton
        className="ows-stairs-tool"
        aria-label={label}
        data-on={on || undefined}
        disabled={off}
        onClick={onClick}
      >
        {icon}
      </UnstyledButton>
    </Tooltip>
  );
  return (
    <div className="ows-stairs-frame">
      <div className="ows-stairs-head">
        <div className="ows-spec-value ows-num">
          <SwapText text={f.number(stairs.count, 0)} pace={40} />
          <small>{t("calcs", { n: stairs.count })}</small>
        </div>
        <div className="ows-stairs-part">
          <div className="ows-stairs-date">
            <span>{t("start")}</span>
            <b className="ows-num">{edge(from)}</b>
          </div>
          <div className="ows-stairs-line">
            <i />
            <span className="ows-stairs-seen ows-num" data-play={played ? "" : undefined}>
              <SwapText text={played ? `${played.lit} / ${played.rank.size}` : lastSeen.current} pace={30} />
            </span>
            <i />
          </div>
          <div className="ows-stairs-date">
            <span>{t("end")}</span>
            <b className="ows-num">{edge(to)}</b>
          </div>
        </div>
        {!single && (
          <div className="ows-stairs-tools">
            {button(
              t(played ? "stop" : "play"),
              <GlyphPlayStop on={played !== null} size={15} />,
              play,
              false,
              played !== null,
            )}
            <i />
            {button(t("zoomOut"), <GlyphZoomOut size={16} />, () => nav.zoomBy(1 / 1.8), !zoomed)}
            {button(t("whole"), <GlyphFocus size={16} />, () => nav.animateTo(whole(limits)), !zoomed)}
            {button(
              t("zoomIn"),
              <GlyphZoomIn size={16} />,
              () => nav.zoomBy(1.8),
              range.t1 - range.t0 <= limits.shortest + 1e-6,
            )}
          </div>
        )}
      </div>
      <Box ref={box} pos="relative" h={HEIGHT}>
        {width > 0 && (
          <svg
            ref={setSvg}
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={t("label", { start: f.dateTime(plan.start), end: f.dateTime(plan.end) })}
            tabIndex={0}
            onKeyDown={nav.onKeyDown}
            onPointerMove={move}
            onPointerLeave={() => point(null)}
            className="ows-stairs"
            data-zooms={nav.canZoom || undefined}
          >
            <Fills hatch={hatch} />
            <text
              className="ows-stair-centre"
              key={centre}
              x={geometry.cx}
              y={geometry.cy - geometry.rise * 0.42}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize={centre.length > 12 ? 17 : 20}
              fontWeight={600}
            >
              {centre}
            </text>
            <Staircase
              stairs={stairs}
              range={range}
              geometry={geometry}
              hatch={hatch}
              intro={intro}
              spinLit={marked === "spin"}
              played={played}
            />
            <Dates
              stairs={stairs}
              range={range}
              geometry={geometry}
              without={target?.layer === "windows" ? target.index : null}
              quiet={played !== null}
              intro={intro}
            />
            {pointed && resting && (
              <Lifted stairs={stairs} range={range} geometry={geometry} target={pointed} hatch={hatch} />
            )}
          </svg>
        )}
        <StepCard spot={spot} height={HEIGHT} />
      </Box>
      {nav.canZoom && marks.length > 1 && (
        <PeriodBar
          stairs={stairs}
          range={range}
          limits={limits}
          played={played}
          pointed={under ? marks.findIndex((m) => under.h0 >= m.x0 - 1e-6 && under.h1 <= m.x1 + 1e-6) : -1}
          onPoint={(index) =>
            point(
              index !== null && seenBlocks(stairs, range).layer === barLayer(stairs)
                ? { layer: barLayer(stairs), index }
                : null,
            )
          }
          onFrame={(index) => open({ layer: barLayer(stairs), index })}
          onMove={nav.jumpTo}
        />
      )}
    </div>
  );
}
