/**
 * The icons drawn for Offshore Wind Studio: a 24 grid, round ends, a thin stroke, circles and very
 * round squares, and often one filled dot. The menu, the head of each page and the folds, then the
 * icons used most across the pages. The Tabler icons stay only where none is drawn; a
 * Tabler icon fits wherever a Glyph is asked for.
 */
import { type ReactNode, type Ref, type SVGProps, useEffect, useRef } from "react";

type GlyphProps = Omit<SVGProps<SVGSVGElement>, "ref" | "stroke"> & {
  size?: number;
  stroke?: number;
  ref?: Ref<SVGSVGElement>;
};

export type Glyph = (props: GlyphProps) => ReactNode;

const DOT = { fill: "currentColor", stroke: "none" } as const;
/** The stroke of the small icons inside the pages */
const SMALL = 1.6;

function glyph(body: ReactNode, line = 1.5): Glyph {
  return function OwsGlyph({ size = 24, stroke = line, ...svg }: GlyphProps) {
    return (
      <svg
        aria-hidden={svg["aria-label"] ? undefined : true}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeLinejoin="round"
        {...svg}
      >
        {body}
      </svg>
    );
  };
}

/** Two lines, the lower one shorter */
export const GlyphMenu = glyph(<path d="M4.5 9h15M4.5 15h9" strokeWidth="1.8" />);

export const GlyphProjects = glyph(
  <>
    <rect x="4" y="8" width="12.5" height="12" rx="3.4" />
    <path d="M8 4.5h8.4A3.6 3.6 0 0 1 20 8.1v8.4" />
    <circle cx="10.25" cy="14" r="1.5" {...DOT} />
  </>,
);
export const GlyphCompute = glyph(
  <>
    <path d="M12.00 4.40A7.6 7.6 0 1 1 4.40 12.00" />
    <circle cx="6.62599" cy="6.62599" r="1.7" {...DOT} />
  </>,
);
export const GlyphObservations = glyph(
  <>
    <circle cx="12" cy="12" r="1.8" {...DOT} />
    <path d="M8.23 9.36A4.6 4.6 0 0 0 8.23 14.64M15.77 9.36A4.6 4.6 0 0 1 15.77 14.64M5.28 7.30A8.2 8.2 0 0 0 5.28 16.70M18.72 7.30A8.2 8.2 0 0 1 18.72 16.70" />
  </>,
);
/** The open project */
export const GlyphProject = glyph(
  <>
    <path d="M4 8.6A2.6 2.6 0 0 1 6.6 6h3.1l2 2h5.7A2.6 2.6 0 0 1 20 10.6v5.8a2.6 2.6 0 0 1-2.6 2.6H6.6A2.6 2.6 0 0 1 4 16.4z" />
    <circle cx="15.6" cy="14.2" r="1.3" {...DOT} />
  </>,
);
export const GlyphOverview = glyph(
  <>
    <circle cx="8" cy="8" r="3" />
    <circle cx="16" cy="8" r="3" />
    <circle cx="8" cy="16" r="3" />
    <circle cx="16" cy="16" r="2.4" {...DOT} />
  </>,
);
export const GlyphData = glyph(
  <>
    <rect x="4" y="5.5" width="16" height="14.5" rx="3.6" />
    <path d="M8.5 3.5v3.4M15.5 3.5v3.4" />
    <circle cx="15.2" cy="15.2" r="1.6" {...DOT} />
  </>,
);
export const GlyphDomains = glyph(
  <>
    <rect x="3.8" y="3.8" width="16.4" height="16.4" rx="4.4" />
    <path d="M11 7.4h4a2 2 0 0 1 2 2v4" />
    <circle cx="13.4" cy="11" r="1.5" {...DOT} />
  </>,
);
/** The vertical levels in 3D, and the curtain that crosses them */
export const GlyphLevels3D = glyph(
  <>
    <path d="M12 3.4 19.6 7.6 12 11.8 4.4 7.6z" />
    <path d="M4.4 7.6v8.8l7.6 4.2 7.6-4.2V7.6" />
    <path d="M4.4 12l7.6 4.2 7.6-4.2" />
    <circle cx="12" cy="7.6" r="1.4" {...DOT} />
  </>,
);
export const GlyphCurtain = glyph(
  <>
    <path d="M4 19h16" />
    <path d="M4 15l4-6 4 2 4-5 4 4v5H4z" />
  </>,
);
export const GlyphTurbines = glyph(
  <>
    <circle cx="12" cy="9.5" r="1.7" {...DOT} />
    <path d="M12.00 6.70L12.00 1.20M14.42 10.90L18.58 13.30M9.58 10.90L5.42 13.30M12 12.3V21" />
  </>,
);
export const GlyphFarms = glyph(
  <>
    {[6, 12, 18].flatMap((y) => [6, 12, 18].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.55" {...DOT} />))}
  </>,
);
export const GlyphPhysics = glyph(
  <>
    <path d="M4 8h7.6M16.4 8H20M4 16h2.6M11.4 16H20" />
    <circle cx="14" cy="8" r="2.4" />
    <circle cx="9" cy="16" r="2.4" />
  </>,
);
export const GlyphOutputs = glyph(
  <>
    <path d="M4.5 16.5 9 11l4.5 3.5 6-7" />
    <circle cx="4.5" cy="16.5" r="1.5" {...DOT} />
    <circle cx="9" cy="11" r="1.5" {...DOT} />
    <circle cx="13.5" cy="14.5" r="1.5" {...DOT} />
    <circle cx="19.5" cy="7.5" r="1.5" {...DOT} />
  </>,
);
export const GlyphRun = glyph(
  <>
    <rect x="5" y="3.5" width="14" height="17" rx="3.4" />
    <path d="M11 9h4.5M11 13h4.5M11 17h2" />
    <circle cx="8.4" cy="9" r="1.05" {...DOT} />
    <circle cx="8.4" cy="13" r="1.05" {...DOT} />
    <circle cx="8.4" cy="17" r="1.05" {...DOT} />
  </>,
);
export const GlyphResults = glyph(
  <>
    <path d="M4.6 17.2A8 8 0 1 1 19.4 17.2" />
    <path d="M12 14.2 15.4 10.4" />
    <circle cx="12" cy="14.2" r="1.7" {...DOT} />
  </>,
);
export const GlyphExplorer = glyph(
  <>
    <path d="M12 4 20 8.2 12 12.4 4 8.2z" />
    <path d="M4 12.2l8 4.2 8-4.2M4 16.2l8 4.2 8-4.2" />
    <circle cx="12" cy="8.2" r="1.3" {...DOT} />
  </>,
);
export const GlyphAnalyses = glyph(<path d="M3.5 9h9.6a2.5 2.5 0 1 0-2.5-2.5M3.5 15h13a2.5 2.5 0 1 1-2.5 2.5" />);
export const GlyphExport = glyph(
  <>
    <path d="M4.5 14v2.6a3 3 0 0 0 3 3h9a3 3 0 0 0 3-3V14M8.2 8.6 12 4.8l3.8 3.8" />
    <circle cx="12" cy="13" r="1.6" {...DOT} />
  </>,
);
export const GlyphMedia = glyph(
  <>
    <rect x="3.5" y="5.5" width="17" height="13" rx="4" />
    <circle cx="12" cy="12" r="2.4" {...DOT} />
  </>,
);
export const GlyphHelp = glyph(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M9.7 9.6a2.4 2.4 0 1 1 3.4 2.2c-.7.3-1.1.8-1.1 1.5v.2" />
    <circle cx="12" cy="16.4" r="1.1" {...DOT} />
  </>,
);
export const GlyphSettings = glyph(
  <>
    <path d="M9.72 5.38L10.23 2.87L13.77 2.87L14.28 5.38A7 7 0 0 1 16.59 6.72L19.02 5.90L20.79 8.97L18.87 10.66A7 7 0 0 1 18.87 13.34L20.79 15.03L19.02 18.10L16.59 17.28A7 7 0 0 1 14.28 18.62L13.77 21.13L10.23 21.13L9.72 18.62A7 7 0 0 1 7.41 17.28L4.98 18.10L3.21 15.03L5.13 13.34A7 7 0 0 1 5.13 10.66L3.21 8.97L4.98 5.90L7.41 6.72A7 7 0 0 1 9.72 5.38z" />
    <circle cx="12" cy="12" r="2.7" />
  </>,
);
export const GlyphSearch = glyph(
  <>
    <circle cx="10.8" cy="10.8" r="6.3" />
    <path d="M15.6 15.6 19.8 19.8" />
  </>,
);
export const GlyphQuit = glyph(<path d="M12 4v7M7.1 7.2a7 7 0 1 0 9.8 0" />);
/** The chevron of a fold */
export const GlyphFold = glyph(<path d="M7 10l5 5 5-5" />);
/** Choose in a list */
export const GlyphChoose = glyph(<path d="M8.5 9.5 12 6l3.5 3.5M8.5 14.5 12 18l3.5-3.5" />);

/* ----------------------------------------------------------------------------- inside the pages */
export const GlyphInfo = glyph(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5" />
    <circle cx="12" cy="7.9" r="1.05" {...DOT} />
  </>,
  SMALL,
);
/** Its lid lifts under the pointer (styles.css, .ows-lid) */
export const GlyphTrash = glyph(
  <>
    <path className="ows-lid" d="M4.5 7h15M9.6 7V5.6a1.6 1.6 0 0 1 1.6-1.6h1.6a1.6 1.6 0 0 1 1.6 1.6V7" />
    <path d="M6.6 7l.75 10.4a2.6 2.6 0 0 0 2.6 2.4h4.1a2.6 2.6 0 0 0 2.6-2.4L17.4 7" />
    <circle cx="12" cy="13.4" r="1.25" {...DOT} />
  </>,
  SMALL,
);
const CHECK = "M5 12.6l4.4 4.4L19 7.4";
export const GlyphCheck = glyph(<path d={CHECK} />, SMALL);
/** The same tick, traced from its foot to its tip: a step done, a path copied (motion.css) */
export function DrawnCheck({ size = 16 }: { size?: number }) {
  return (
    <svg className="ows-drawn-check" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d={CHECK} pathLength={1} />
    </svg>
  );
}
export const GlyphPlus = glyph(<path d="M12 5.5v13M5.5 12h13" />, SMALL);
export const GlyphArrowRight = glyph(<path d="M5 12h13M13 7l5 5-5 5" />, SMALL);
export const GlyphChevronRight = glyph(<path d="M10 7l5 5-5 5" />, SMALL);
export const GlyphChevronLeft = glyph(<path d="M14 7l-5 5 5 5" />, SMALL);
export const GlyphUndo = glyph(<path d="M8.8 13.6 4.6 9.4l4.2-4.2M4.6 9.4h9.6a5.2 5.2 0 0 1 0 10.4H11" />, SMALL);
export const GlyphTable = glyph(
  <>
    <rect x="4" y="4" width="16" height="16" rx="3.6" />
    <path d="M4 9.4h16M9.4 9.4V20" />
    <circle cx="14.7" cy="14.7" r="1.45" {...DOT} />
  </>,
  SMALL,
);
export const GlyphGrid = glyph(
  <>
    <rect x="4" y="4" width="16" height="16" rx="3.6" />
    <path d="M4 9.35h16M4 14.65h16M9.35 4v16M14.65 4v16" />
  </>,
  SMALL,
);
export const GlyphDownload = glyph(
  <>
    <path d="M4.5 14v2.6a3 3 0 0 0 3 3h9a3 3 0 0 0 3-3V14M8.2 9.8 12 13.6l3.8-3.8" />
    <circle cx="12" cy="5.6" r="1.6" {...DOT} />
  </>,
  SMALL,
);
/** A folder is drawn as the open project */
export const GlyphFolder = GlyphProject;
export const GlyphFile = glyph(
  <path d="M7.6 3.8h5.4l5.2 5.2v8.4a2.8 2.8 0 0 1-2.8 2.8H7.6a2.8 2.8 0 0 1-2.8-2.8V6.6a2.8 2.8 0 0 1 2.8-2.8zM12.8 4v3.4a1.8 1.8 0 0 0 1.8 1.8H18" />,
  SMALL,
);
export const GlyphCopy = glyph(
  <>
    <rect x="8.5" y="8.5" width="11" height="11" rx="3" />
    <path d="M15.5 5.6a2.6 2.6 0 0 0-2.4-1.6H7.1a3.1 3.1 0 0 0-3.1 3.1v6a2.6 2.6 0 0 0 1.6 2.4" />
  </>,
  SMALL,
);
export const GlyphLock = glyph(
  <>
    <rect x="5.5" y="10.5" width="13" height="9.5" rx="3" />
    <path d="M8.6 10.5V8.2a3.4 3.4 0 0 1 6.8 0v2.3" />
    <circle cx="12" cy="15.2" r="1.3" {...DOT} />
  </>,
  SMALL,
);
export const GlyphError = glyph(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M9.5 9.5l5 5M14.5 9.5l-5 5" />
  </>,
  SMALL,
);
export const GlyphValid = glyph(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M8.4 12.3l2.5 2.5 4.8-5.1" />
  </>,
  SMALL,
);
export const GlyphClock = glyph(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.4V12l3.2 2" />
  </>,
  SMALL,
);
export const GlyphWorld = glyph(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.2-3.5-8.5s1.1-6.1 3.5-8.5z" />
  </>,
  SMALL,
);
export const GlyphLocate = glyph(
  <>
    <circle cx="12" cy="12" r="6" />
    <path d="M12 3.2v2.8M12 18v2.8M3.2 12H6M18 12h2.8" />
    <circle cx="12" cy="12" r="1.7" {...DOT} />
  </>,
  SMALL,
);
export const GlyphFocus = glyph(
  <>
    <path d="M4.5 8.6V7.5a3 3 0 0 1 3-3h1.1M15.4 4.5h1.1a3 3 0 0 1 3 3v1.1M19.5 15.4v1.1a3 3 0 0 1-3 3h-1.1M8.6 19.5H7.5a3 3 0 0 1-3-3v-1.1" />
    <circle cx="12" cy="12" r="1.8" {...DOT} />
  </>,
  SMALL,
);
export const GlyphZoomIn = glyph(
  <>
    <circle cx="10.6" cy="10.6" r="6.1" />
    <path d="M15.2 15.2l4.3 4.3M8.2 10.6h4.8M10.6 8.2V13" />
  </>,
  SMALL,
);
export const GlyphZoomOut = glyph(
  <>
    <circle cx="10.6" cy="10.6" r="6.1" />
    <path d="M15.2 15.2l4.3 4.3M8.2 10.6h4.8" />
  </>,
  SMALL,
);
export const GlyphDots = glyph(
  <>
    {[6, 12, 18].map((x) => (
      <circle key={x} cx={x} cy="12" r="1.45" {...DOT} />
    ))}
  </>,
  SMALL,
);
export const GlyphDesktop = glyph(
  <>
    <rect x="3.5" y="4.5" width="17" height="11.6" rx="3.2" />
    <path d="M9 19.8h6M12 16.1v3.7" />
    <circle cx="16.6" cy="12.3" r="1.1" {...DOT} />
  </>,
  SMALL,
);
export const GlyphServer = glyph(
  <>
    <rect x="4" y="4.5" width="16" height="6.5" rx="3" />
    <rect x="4" y="13" width="16" height="6.5" rx="3" />
    <circle cx="7.6" cy="7.75" r="1.05" {...DOT} />
    <circle cx="7.6" cy="16.25" r="1.05" {...DOT} />
  </>,
  SMALL,
);
export const GlyphCpu = glyph(
  <>
    <rect x="6.5" y="6.5" width="11" height="11" rx="2.8" />
    <path d="M9.6 3.5v3M14.4 3.5v3M9.6 17.5v3M14.4 17.5v3M3.5 9.6h3M3.5 14.4h3M17.5 9.6h3M17.5 14.4h3" />
    <circle cx="12" cy="12" r="1.5" {...DOT} />
  </>,
  SMALL,
);
export const GlyphBolt = glyph(
  <path d="M12.86 4.12L6.34 12.68Q5.8 13.4 6.7 13.4L10.7 13.4Q11.6 13.4 11.48 14.29L10.72 19.71Q10.6 20.6 11.14 19.88L17.66 11.32Q18.2 10.6 17.3 10.6L13.3 10.6Q12.4 10.6 12.52 9.71L13.28 4.29Q13.4 3.4 12.86 4.12Z" />,
  SMALL,
);
export const GlyphPropeller = glyph(
  <>
    {[0, 120, 240].map((a) => (
      <path key={a} transform={`rotate(${a} 12 13.2)`} d="M12 10.7C9.4 9.6 9.1 6.1 12 4.4c2.9 1.7 2.6 5.2 0 6.3z" />
    ))}
    <circle cx="12" cy="13.2" r="1.6" {...DOT} />
  </>,
  SMALL,
);
export const GlyphSun = glyph(
  <>
    <circle cx="12" cy="12" r="3.6" />
    <path d="M18.2 12h2.1M16.38 16.38l1.49 1.49M12 18.2v2.1M7.62 16.38l-1.49 1.49M5.8 12H3.7M7.62 7.62 6.13 6.13M12 5.8V3.7M16.38 7.62l1.49-1.49" />
  </>,
  SMALL,
);
export const GlyphMoon = glyph(<path d="M19.4 14.6A7.9 7.9 0 1 1 9.4 4.6a6.3 6.3 0 0 0 10 10z" />, SMALL);
export const GlyphPlay = glyph(
  <path d="M8.4 6.6v10.8a1.3 1.3 0 0 0 2 1.1l8.4-5.4a1.3 1.3 0 0 0 0-2.2L10.4 5.5a1.3 1.3 0 0 0-2 1.1z" />,
  SMALL,
);
export const GlyphStop = glyph(<rect x="6.5" y="6.5" width="11" height="11" rx="3" />, SMALL);

/** Lire turning into Arrêter: one shape of four corners, so the triangle becomes the square (styles.css) */
const PLAY = "M8.6 6.2 18.6 12 18.6 12 8.6 17.8Z";
const STOP = "M7 7 17 7 17 17 7 17Z";
export function GlyphPlayStop({ on, size = 24 }: { on: boolean; size?: number }) {
  const shape = on ? STOP : PLAY;
  return (
    <svg
      className="ows-play-stop"
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinejoin="round"
    >
      <path d={shape} style={{ d: `path("${shape}")` }} />
    </svg>
  );
}

const Arrows = glyph(<path d="M19.2 12a7.2 7.2 0 1 1-2.1-5.1M19.4 4.4v3.4H16" />, SMALL);
/** Recharger: the arrows turn once when their button is pressed (styles.css, .ows-turn) */
export function GlyphRefresh(props: GlyphProps) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = ref.current;
    const button = svg?.closest("button");
    if (!svg || !button) return;
    const turn = () => svg.classList.add("ows-turn");
    const rest = () => svg.classList.remove("ows-turn");
    button.addEventListener("click", turn);
    svg.addEventListener("animationend", rest);
    return () => {
      button.removeEventListener("click", turn);
      svg.removeEventListener("animationend", rest);
    };
  }, []);
  return <Arrows {...props} ref={ref} />;
}
