/**
 * The icons drawn for Offshore Wind Studio: the menu, the head of each page and the folds. A 24
 * grid, round ends, a thin stroke and often one filled dot. Everywhere else the Tabler icons stay.
 */
import type { ReactNode } from "react";

export interface GlyphProps {
  size?: number;
  stroke?: number;
  className?: string;
}

export type Glyph = (props: GlyphProps) => ReactNode;

const DOT = { fill: "currentColor", stroke: "none" } as const;

function glyph(body: ReactNode): Glyph {
  return function OwsGlyph({ size = 24, stroke = 1.5, className }: GlyphProps) {
    return (
      <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" className={className}>
        {body}
      </svg>
    );
  };
}

/** Two lines, the lower one shorter */
export const GlyphMenu = glyph(<path d="M4.5 9h15M4.5 15h9" strokeWidth="1.8" />);

export const GlyphProjects = glyph(<><rect x="4" y="8" width="12.5" height="12" rx="3.4" /><path d="M8 4.5h8.4A3.6 3.6 0 0 1 20 8.1v8.4" /><circle cx="10.25" cy="14" r="1.5" {...DOT} /></>);
export const GlyphCompute = glyph(<><path d="M12.00 4.40A7.6 7.6 0 1 1 4.40 12.00" /><circle cx="6.62599" cy="6.62599" r="1.7" {...DOT} /></>);
export const GlyphObservations = glyph(<><circle cx="12" cy="12" r="1.8" {...DOT} /><path d="M8.23 9.36A4.6 4.6 0 0 0 8.23 14.64M15.77 9.36A4.6 4.6 0 0 1 15.77 14.64M5.28 7.30A8.2 8.2 0 0 0 5.28 16.70M18.72 7.30A8.2 8.2 0 0 1 18.72 16.70" /></>);
/** The open project */
export const GlyphProject = glyph(<><path d="M4 8.6A2.6 2.6 0 0 1 6.6 6h3.1l2 2h5.7A2.6 2.6 0 0 1 20 10.6v5.8a2.6 2.6 0 0 1-2.6 2.6H6.6A2.6 2.6 0 0 1 4 16.4z" /><circle cx="15.6" cy="14.2" r="1.3" {...DOT} /></>);
export const GlyphOverview = glyph(<><circle cx="8" cy="8" r="3" /><circle cx="16" cy="8" r="3" /><circle cx="8" cy="16" r="3" /><circle cx="16" cy="16" r="2.4" {...DOT} /></>);
export const GlyphData = glyph(<><rect x="4" y="5.5" width="16" height="14.5" rx="3.6" /><path d="M8.5 3.5v3.4M15.5 3.5v3.4" /><circle cx="15.2" cy="15.2" r="1.6" {...DOT} /></>);
export const GlyphDomains = glyph(<><rect x="3.8" y="3.8" width="16.4" height="16.4" rx="4.4" /><path d="M11 7.4h4a2 2 0 0 1 2 2v4" /><circle cx="13.4" cy="11" r="1.5" {...DOT} /></>);
/** The vertical levels in 3D, and the curtain that crosses them */
export const GlyphLevels3D = glyph(<><path d="M12 3.4 19.6 7.6 12 11.8 4.4 7.6z" /><path d="M4.4 7.6v8.8l7.6 4.2 7.6-4.2V7.6" /><path d="M4.4 12l7.6 4.2 7.6-4.2" /><circle cx="12" cy="7.6" r="1.4" {...DOT} /></>);
export const GlyphCurtain = glyph(<><path d="M4 19h16" /><path d="M4 15l4-6 4 2 4-5 4 4v5H4z" /></>);
export const GlyphTurbines = glyph(<><circle cx="12" cy="9.5" r="1.7" {...DOT} /><path d="M12.00 6.70L12.00 1.20M14.42 10.90L18.58 13.30M9.58 10.90L5.42 13.30M12 12.3V21" /></>);
export const GlyphFarms = glyph(<>{[6, 12, 18].flatMap((y) => [6, 12, 18].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.55" {...DOT} />))}</>);
export const GlyphPhysics = glyph(<><path d="M4 8h7.6M16.4 8H20M4 16h2.6M11.4 16H20" /><circle cx="14" cy="8" r="2.4" /><circle cx="9" cy="16" r="2.4" /></>);
export const GlyphOutputs = glyph(<><path d="M4.5 16.5 9 11l4.5 3.5 6-7" /><circle cx="4.5" cy="16.5" r="1.5" {...DOT} /><circle cx="9" cy="11" r="1.5" {...DOT} /><circle cx="13.5" cy="14.5" r="1.5" {...DOT} /><circle cx="19.5" cy="7.5" r="1.5" {...DOT} /></>);
export const GlyphRun = glyph(<><rect x="5" y="3.5" width="14" height="17" rx="3.4" /><path d="M11 9h4.5M11 13h4.5M11 17h2" /><circle cx="8.4" cy="9" r="1.05" {...DOT} /><circle cx="8.4" cy="13" r="1.05" {...DOT} /><circle cx="8.4" cy="17" r="1.05" {...DOT} /></>);
export const GlyphResults = glyph(<><path d="M4.6 17.2A8 8 0 1 1 19.4 17.2" /><path d="M12 14.2 15.4 10.4" /><circle cx="12" cy="14.2" r="1.7" {...DOT} /></>);
export const GlyphExplorer = glyph(<><path d="M12 4 20 8.2 12 12.4 4 8.2z" /><path d="M4 12.2l8 4.2 8-4.2M4 16.2l8 4.2 8-4.2" /><circle cx="12" cy="8.2" r="1.3" {...DOT} /></>);
export const GlyphAnalyses = glyph(<path d="M3.5 9h9.6a2.5 2.5 0 1 0-2.5-2.5M3.5 15h13a2.5 2.5 0 1 1-2.5 2.5" />);
export const GlyphExport = glyph(<><path d="M4.5 14v2.6a3 3 0 0 0 3 3h9a3 3 0 0 0 3-3V14M8.2 8.6 12 4.8l3.8 3.8" /><circle cx="12" cy="13" r="1.6" {...DOT} /></>);
export const GlyphMedia = glyph(<><rect x="3.5" y="5.5" width="17" height="13" rx="4" /><circle cx="12" cy="12" r="2.4" {...DOT} /></>);
export const GlyphHelp = glyph(<><circle cx="12" cy="12" r="8.5" /><path d="M9.7 9.6a2.4 2.4 0 1 1 3.4 2.2c-.7.3-1.1.8-1.1 1.5v.2" /><circle cx="12" cy="16.4" r="1.1" {...DOT} /></>);
export const GlyphSettings = glyph(<><path d="M9.72 5.38L10.23 2.87L13.77 2.87L14.28 5.38A7 7 0 0 1 16.59 6.72L19.02 5.90L20.79 8.97L18.87 10.66A7 7 0 0 1 18.87 13.34L20.79 15.03L19.02 18.10L16.59 17.28A7 7 0 0 1 14.28 18.62L13.77 21.13L10.23 21.13L9.72 18.62A7 7 0 0 1 7.41 17.28L4.98 18.10L3.21 15.03L5.13 13.34A7 7 0 0 1 5.13 10.66L3.21 8.97L4.98 5.90L7.41 6.72A7 7 0 0 1 9.72 5.38z" /><circle cx="12" cy="12" r="2.7" /></>);
export const GlyphSearch = glyph(<><circle cx="10.8" cy="10.8" r="6.3" /><path d="M15.6 15.6 19.8 19.8" /></>);
export const GlyphQuit = glyph(<path d="M12 4v7M7.1 7.2a7 7 0 1 0 9.8 0" />);
/** The chevron of a fold */
export const GlyphFold = glyph(<path d="M7 10l5 5 5-5" />);
/** Choose in a list */
export const GlyphChoose = glyph(<path d="M8.5 9.5 12 6l3.5 3.5M8.5 14.5 12 18l3.5-3.5" />);
