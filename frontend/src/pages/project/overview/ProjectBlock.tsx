/**
 * The block of sea of the project, in the head of its overview: the one of the projects page, drawn by
 * the same scene (pages/home/scene.ts), which goes from one page to the other without stopping. Here is
 * the place it takes.
 */
import { useLayoutEffect, useRef } from "react";

import { useCases } from "../../../api/cases";
import { useHomeScene } from "../../home/HomeScene";
import type { Stand } from "../../home/scene";

/** Where the block goes, in the frame of the scene */
export function standOf(frame: Element | null, slot: HTMLElement | null): Stand | null {
  if (!frame || !slot?.offsetWidth) return null;
  const a = frame.getBoundingClientRect(),
    b = slot.getBoundingClientRect();
  return { x: b.left - a.left + b.width / 2, y: b.top - a.top + b.height / 2, width: b.width, height: b.height };
}

export function ProjectBlock({ caseId }: { caseId: string }) {
  const { scene } = useHomeScene();
  const cases = useCases();
  const slot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (cases.data) scene.update(cases.data);
  }, [scene, cases.data]);
  useLayoutEffect(() => {
    const place = () => standOf(document.querySelector(".ows-page-scene"), slot.current);
    const leave = scene.show(caseId, place());
    const sizes = new ResizeObserver(() => scene.aim(place()));
    sizes.observe(slot.current!);
    return () => {
      sizes.disconnect();
      leave();
    };
  }, [scene, caseId]);
  return <div ref={slot} className="ows-hero-slot" aria-hidden="true" />;
}
