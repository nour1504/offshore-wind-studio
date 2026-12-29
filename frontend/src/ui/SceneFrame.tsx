/** The frame of a 3D view (ui/scene3d): its page and the colours of its figures, the canvas, the
    layers over it (figures of the box, names), a reading beside the pointer and the compass; more
    over it as children. */
import { Box } from "@mantine/core";
import { type CSSProperties, type ReactNode, type RefObject, useRef } from "react";

import type { BoxTones } from "./scene3d";

interface SceneParts {
  canvas: RefObject<HTMLCanvasElement | null>;
  overlay: RefObject<HTMLDivElement | null>;
  tags: RefObject<HTMLDivElement | null>;
  reading: RefObject<HTMLSpanElement | null>;
  compass: RefObject<HTMLDivElement | null>;
}

export function useSceneParts(): SceneParts {
  return {
    canvas: useRef(null),
    overlay: useRef(null),
    tags: useRef(null),
    reading: useRef(null),
    compass: useRef(null),
  };
}

const LAYER: CSSProperties = { position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" };

const HEIGHT = "max(380px, 62vh)";

/** The place of a view that is not there yet: its frame, empty, at its real size */
export function SceneWaits({ tones, height = HEIGHT }: { tones?: BoxTones; height?: number | string }) {
  return <Box aria-busy="true" style={{ height, borderRadius: 12, background: tones?.page, border: tones?.frame }} />;
}

export function SceneFrame({
  parts,
  tones,
  label,
  height = HEIGHT,
  children,
}: {
  parts: SceneParts;
  tones: BoxTones;
  label?: string;
  height?: number | string;
  children?: ReactNode;
}) {
  return (
    <Box
      style={{
        position: "relative",
        height,
        borderRadius: 12,
        overflow: "hidden",
        background: tones.page,
        border: tones.frame,
        "--scene-label": tones.label,
        "--scene-ink": tones.ink,
        "--scene-plate": tones.plate,
        "--scene-rule": tones.rule,
      }}
    >
      <canvas
        ref={parts.canvas}
        aria-label={label}
        style={{ width: "100%", height: "100%", display: "block", touchAction: "none", cursor: "grab" }}
      />
      <div ref={parts.overlay} style={LAYER} />
      <div ref={parts.tags} style={LAYER} />
      <span
        ref={parts.reading}
        className="ows-num"
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          display: "none",
          font: "600 12px/1 var(--mantine-font-family)",
          color: "var(--scene-ink)",
          background: "var(--scene-plate)",
          borderRadius: 6,
          padding: "4px 7px",
          whiteSpace: "nowrap",
          pointerEvents: "none",
        }}
      />
      <div
        ref={parts.compass}
        aria-hidden="true"
        style={{
          position: "absolute",
          right: 14,
          bottom: 14,
          width: 40,
          height: 40,
          borderRadius: "50%",
          display: "grid",
          placeItems: "center",
          color: "var(--scene-ink)",
          background: "var(--scene-plate)",
          border: "1px solid var(--scene-rule)",
          pointerEvents: "none",
        }}
      >
        <svg width={20} height={28} viewBox="0 0 20 28">
          <path d="M10 1 L15 10 H5 Z" fill="currentColor" />
          <text x={10} y={25} textAnchor="middle" fontSize={12} fontWeight={700} fill="currentColor">
            N
          </text>
        </svg>
      </div>
      {children}
    </Box>
  );
}
