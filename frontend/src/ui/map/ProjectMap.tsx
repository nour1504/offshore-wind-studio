/**
 * The map of a project: domains, farms (each turbine with the symbol and colour of its farm, those
 * of a disabled farm paler) with their legend, an optional result field and clickable points. Base
 * map and relief come from public servers; offline, the copy kept on disk (api/routes_map.py) or a
 * plain background, with a note.
 */
import { IconLasso, IconRuler2, IconSunMoon } from "@tabler/icons-react";
import {
  type ReactNode,
  type Ref,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { useWrfGenericTurbine } from "../../api/turbines";
import type { FeatureCollection } from "../../api/types";
import { defineMessages, useLang, useT } from "../../i18n";
import { afterArrival, prefersReducedMotion, whenResting } from "../../motion";
import { GlyphWorld } from "../icons";
import { onEscape } from "../surfaces";
import { ToolBar, ToolChoice, ToolGroup, ToolToggle } from "../ToolBar";
import type { Basemap } from "./basemap";
import { farmsShown } from "./farms";
import { FarmSymbolMark } from "./FarmSymbolMark";
import { domainCode, domainsShown } from "./geometry";
import { holdLasso } from "./lasso";
import { dashOf } from "./layers";
import { DOMAIN_COLORS, saveBase, savedBase } from "./look";
import { MapChoice } from "./MapChoice";
import type { MapActions, MapContent, MapView, Place } from "./page";
import { openScene, type Scene, type ScenePage } from "./scene";
import { mapKept, type MapStage, takeMap } from "./stage";

const messages = defineMessages({
  en: {
    kept: "Offline base map",
    none: "Base map unavailable",
    tools: "Map tools",
    hub: "hub",
    rotor: "rotor",
    lasso: "Lasso",
    lassoHint: "Draw around · Ctrl: add · Esc: stop",
    measure: "Measure",
    measureHint: "Click point after point · Esc to end",
    base: "Base map",
    baseAuto: "Theme base map",
    baseReal: "Color base map",
    centre: "Center on",
    allFarms: "All farms",
  },
  fr: {
    kept: "Fond de carte hors ligne",
    none: "Fond de carte indisponible",
    tools: "Outils de la carte",
    hub: "moyeu",
    rotor: "rotor",
    lasso: "Lasso",
    lassoHint: "Entourer · Ctrl : ajouter · Échap : arrêter",
    measure: "Mesurer",
    measureHint: "Cliquer point après point · Échap pour finir",
    base: "Fond de carte",
    baseAuto: "Fond du thème",
    baseReal: "Fond en couleurs",
    centre: "Centrer sur",
    allFarms: "Tous les parcs",
  },
});

/** What the framing choice of every map offers: all the farms, each farm by its name (in the
    page's order), then each domain. */
function framings(geometry: FeatureCollection | undefined, order: string[], all: string) {
  if (!geometry) return [];
  const farms = farmsShown(geometry, order);
  return [
    ...(farms.length ? [{ value: "all", label: all }] : []),
    ...farms.map(({ id, name }) => ({ value: `farm:${id}`, label: name })),
    ...domainsShown(geometry).map((n) => ({ value: `domain:${n}`, label: domainCode(n) })),
  ];
}
/** A framing asked for, as the choice shows it ("domain" is the outer one; a point is none) */
const framed = (target: string | undefined) =>
  target === "domain" ? "domain:1" : target?.startsWith("point:") ? "" : (target ?? "");

/** The legend of the project: each farm by its mark, each domain by its line */
function ProjectKey({ geometry, order }: { geometry: FeatureCollection; order: string[] }) {
  return (
    <>
      {farmsShown(geometry, order).map((farm) => (
        <span key={farm.id}>
          <FarmSymbolMark symbol={farm.symbol} color={farm.color} size={12} />
          {farm.name}
        </span>
      ))}
      {domainsShown(geometry).map((n) => (
        <span key={n}>
          <svg
            width="18"
            height="3"
            aria-hidden="true"
            data-domain={Math.min(n, DOMAIN_COLORS.length)}
            className="ows-map-key-line"
          >
            <line
              x1="0"
              y1="1.5"
              x2="18"
              y2="1.5"
              strokeWidth="2"
              strokeDasharray={
                n === 1
                  ? undefined
                  : dashOf(n)
                      .map((v) => v * 1.6)
                      .join(" ")
              }
            />
          </svg>
          {domainCode(n)}
        </span>
      ))}
    </>
  );
}

/** The map is revealed once by a light band sweeping across it, as soon as its style is in and it is
    in sight (a fold prepared in advance opens later). `other`: it still shows another project, and
    stays hidden for the few images it takes to change. */
function revealOnce(stage: MapStage, box: HTMLElement, other: boolean) {
  const canvas = stage.map.getCanvas();
  let inSight = false,
    filled = false;
  const reveal = () => {
    if (!inSight || !filled || prefersReducedMotion()) return;
    box.setAttribute("data-reveal", "");
    window.setTimeout(() => box.removeAttribute("data-reveal"), 1000);
  };
  const sight = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    sight.disconnect();
    inSight = true;
    reveal();
  });
  const fill = () => {
    if (filled || !stage.ready || (other && !stage.settled())) return;
    filled = true;
    canvas.style.visibility = "";
    reveal();
  };
  if (other) canvas.style.visibility = "hidden";
  sight.observe(box);
  stage.on("sourcedata", fill);
  stage.atEnd(() => {
    sight.disconnect();
    canvas.style.visibility = "";
  });
  return fill;
}

/** Map load times, exposed on window.__owsMapTimings for performance checks */
function timeLoading(stage: MapStage) {
  const started = performance.now(),
    since = () => Math.round(performance.now() - started);
  let styled = 0,
    idle = false;
  stage.on("idle", () => {
    if (idle) return;
    idle = true;
    const timings = window as unknown as { __owsMapTimings?: object[] };
    timings.__owsMapTimings = [
      ...(timings.__owsMapTimings ?? []),
      { page: location.hash, style_ms: styled, idle_ms: since() },
    ];
  });
  return () => {
    styled ||= since();
  };
}

interface Props extends MapContent, MapActions {
  view?: Ref<MapView>;
  /** The entries of the legend, instead of the farms and the domains */
  legend?: ReactNode;
  /** Tools of the page, first in the map's icon bar (ToolToggle...) */
  extraTools?: ReactNode;
  /** Choices of the page in the top left of the map, after the framing choice of every map, the icon bar being in the
      top right, over the zoom */
  lead?: ReactNode;
  /** In the middle, over the legend: what a click there does, or what can be done with what is chosen there */
  foot?: ReactNode;
  /** With it, a lasso tool: the outline drawn (lon, lat), once the mouse is released; `adding`
      when Ctrl or Shift was held. The tool stays on until clicked again or Escape. */
  onLasso?: (outline: Place[], adding: boolean) => void;
  height?: number | string;
  ariaLabel?: string;
  /** In a fold prepared in advance: the map is made while it is still out of sight */
  early?: boolean;
}

export function ProjectMap({
  view,
  legend,
  extraTools,
  lead,
  foot,
  onLasso,
  height = 480,
  ariaLabel,
  early = false,
  ...content
}: Props) {
  const {
    geometry,
    farmOrder = [],
    farms,
    picking = false,
    points,
    fitPoints = null,
    fit,
    frame,
    hand,
    overlay,
    pointMark,
    cross,
    litCell,
  } = content;
  const t = useT(messages);
  const { lang } = useLang();
  const container = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<MapStage | null>(null);
  const scene = useRef<Scene | null>(null);
  const waiting = useRef<(() => void)[]>([]);
  // Which base map shows, and the discreet note saying so when it is not the online one
  const [basemap, setBasemap] = useState<Basemap>("online");
  const [base, setBase] = useState(savedBase);
  const [measuring, setMeasuring] = useState(false);
  // While on, a drag draws an outline instead of moving the map; it stays on for several outlines
  const [lassoing, setLassoing] = useState(false);
  // What the map is centred on: chosen above the map, or asked by the page
  const [centred, setCentred] = useState(() => framed(frame?.target ?? (fit === "turbines" ? "all" : "domain:1")));
  // The size in 3D of a turbine whose type has no table: WRF's own turbine
  const standard = useWrfGenericTurbine();
  const words = useMemo(() => ({ hub: t("hub"), rotor: t("rotor") }), [t]);

  const page: ScenePage & { onLasso: Props["onLasso"] } = {
    ...content,
    onLasso,
    lang,
    words,
    measuring,
    standard,
    centred,
  };
  const asked = useRef(page);
  asked.current = page;

  // Stands for `farmOrder`, a list made anew at each render
  const order = farmOrder.join("|");
  const choices = useMemo(() => {
    const list = framings(geometry, farmOrder, t("allFarms"));
    // A farm without turbines yet, as soon as some are about to be added to it
    const target = fitPoints && points?.length ? { value: `farm:${fitPoints.id}`, label: fitPoints.name } : null;
    if (target && !list.some((item) => item.value === target.value))
      list.splice(
        list.findIndex((item) => item.value.startsWith("domain:")),
        0,
        target,
      );
    return list;
  }, [geometry, order, t, fitPoints?.id, fitPoints?.name, Boolean(points?.length)]);
  const key = useMemo(() => geometry && <ProjectKey geometry={geometry} order={farmOrder} />, [geometry, order]);

  // The map comes only once it is on screen (a closed fold, a hidden tab or a page further down
  // costs nothing). One made before comes at once; else it is made once the page has arrived: made
  // during the page's transition, the map (its context, its style) made the transition stutter. In a
  // fold prepared in advance (`early`), as soon as the page rests, for the same reason
  const [due, setDue] = useState(false);
  const born = useRef(performance.now());
  useEffect(() => {
    const element = container.current;
    if (!element || due) return;
    const show = () => setDue(true);
    let cancel = () => {};
    const watcher = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        watcher.disconnect();
        if (mapKept()) show();
        else cancel = afterArrival(born.current, show);
      },
      { rootMargin: "200px" },
    );
    watcher.observe(element);
    const stop = early ? whenResting(born.current, show) : undefined;
    return () => {
      watcher.disconnect();
      cancel();
      stop?.();
    };
  }, [due, early]);
  useLayoutEffect(() => {
    if (!due) return;
    const taken = takeMap(asked.current.lang);
    setStage(taken);
    return () => taken.leave();
  }, [due]);
  // Its corners hold the page's tools and choices by now: what it frames makes room for them
  useLayoutEffect(() => {
    const box = container.current;
    if (!stage || !box) return;
    const opened = (scene.current = openScene(stage, () => asked.current));
    const styled = timeLoading(stage),
      filled = revealOnce(stage, box, stage.ready && !stage.shows(asked.current.geometry));
    stage.enter(box, asked.current.lang, () => {
      setBasemap(stage.basemap);
      if (!stage.ready) return;
      styled();
      opened.open();
      filled();
      waiting.current.splice(0).forEach((run) => run());
    });
    return () => {
      scene.current = null;
    };
  }, [stage]);

  // Each effect follows what it shows: the scene reads the rest itself
  useEffect(() => {
    scene.current?.showGeometry();
  }, [geometry, order, farms, standard, lang]);
  useEffect(() => {
    stage?.dress(base, lang);
  }, [base, lang]);
  useEffect(() => saveBase(base), [base]);
  // Framing asked for (a farm chosen above the map or in the list)
  useEffect(() => {
    if (!frame) return;
    setCentred(framed(frame.target));
    scene.current?.frame(frame.target);
  }, [frame?.key]);
  useEffect(() => {
    scene.current?.showOverlay();
  }, [overlay]);
  useEffect(() => {
    scene.current?.showExtras();
  }, [
    content.marker,
    content.selected,
    points,
    pointMark?.symbol,
    pointMark?.color,
    cross?.lat,
    cross?.lon,
    content.polygons,
    content.cells,
    content.litFarm,
    litCell?.i,
    litCell?.j,
  ]);
  // The marks of the chosen shape follow the page; those it had under the pointer stay until the
  // server's geometry has caught up
  useEffect(() => {
    scene.current?.showHand();
  }, [hand]);
  useEffect(() => {
    scene.current?.refreshHand();
  }, [geometry]);
  useEffect(() => {
    scene.current?.showCursor();
  }, [picking]);

  useEffect(() => {
    if (!lassoing || !stage) return;
    const drop = holdLasso(stage, (outline, adding) => asked.current.onLasso?.(outline, adding));
    const end = onEscape(() => setLassoing(false));
    return () => {
      drop();
      end();
    };
  }, [lassoing, stage]);
  const stopMeasure = () => {
    scene.current?.stopMeasure();
    setMeasuring(false);
  };
  useEffect(() => {
    if (!measuring || !stage) return;
    const end = onEscape(stopMeasure);
    stage.map.getCanvas().style.cursor = "crosshair";
    return () => {
      end();
      scene.current?.showCursor();
    };
  }, [measuring, stage]);

  useImperativeHandle(
    view,
    () => ({
      points(places) {
        const map = stage?.map;
        if (!map || !stage.ready || !places.length) return null;
        const box = map.getContainer().getBoundingClientRect();
        const at = places.map((p) => map.project(p));
        if (at.some((p) => p.x < 0 || p.y < 0 || p.x > box.width || p.y > box.height)) return null;
        return at.map((p) => ({ x: box.left + p.x, y: box.top + p.y }));
      },
      whenReady(run) {
        if (stage?.ready) run();
        else waiting.current.push(run);
      },
      whenStill(run) {
        if (stage?.map.isMoving()) stage.map.once("moveend", () => run());
        else if (stage) run();
      },
    }),
    [stage],
  );

  return (
    <div
      ref={container}
      className="ows-map"
      data-base={base}
      style={{ height }}
      data-picking={picking || undefined}
      data-lasso={lassoing || undefined}
      role="region"
      aria-label={ariaLabel}
    >
      {stage && (
        <>
          {createPortal(
            <ToolBar label={t("tools")}>
              {(extraTools || onLasso) && (
                <ToolGroup>
                  {extraTools}
                  {onLasso && (
                    <ToolToggle
                      icon={IconLasso}
                      label={t("lasso")}
                      hint={t("lassoHint")}
                      active={lassoing}
                      onChange={setLassoing}
                    />
                  )}
                </ToolGroup>
              )}
              <ToolGroup>
                <ToolToggle
                  icon={IconRuler2}
                  label={t("measure")}
                  hint={t("measureHint")}
                  active={measuring}
                  onChange={(on) => (on ? setMeasuring(true) : stopMeasure())}
                />
              </ToolGroup>
              <ToolChoice
                label={t("base")}
                value={base}
                onChange={setBase}
                options={[
                  { value: "auto", icon: IconSunMoon, label: t("baseAuto") },
                  { value: "real", icon: GlyphWorld, label: t("baseReal") },
                ]}
              />
            </ToolBar>,
            stage.tools,
          )}
          {(choices.length > 0 || lead) &&
            createPortal(
              <>
                {choices.length > 0 && (
                  <MapChoice
                    label={t("centre")}
                    value={centred}
                    options={choices}
                    onChange={(target) => {
                      setCentred(target);
                      scene.current?.frame(target);
                    }}
                  />
                )}
                {lead}
              </>,
              stage.lead,
            )}
          {createPortal(legend ?? key, stage.key)}
          {foot && createPortal(foot, stage.foot)}
          {basemap !== "online" && createPortal(t(basemap), stage.note)}
        </>
      )}
    </div>
  );
}
