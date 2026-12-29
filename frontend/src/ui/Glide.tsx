/**
 * A highlight that glides from item to item (menu entry, step, pill), stretching on the way.
 *
 *   const glide = useGlide();
 *   <Box ref={glide.parent} pos="relative">
 *     <Glide glide={glide} active={key} />
 *     {items.map((item) => <a ref={glide.item(item.key)} ... />)}
 *   </Box>
 */
import { useLayoutEffect, useReducer, useRef, useState } from "react";

import { DURATION, pillTransition, prefersReducedMotion } from "../motion";

interface GlideState {
  parent: (node: HTMLElement | null) => void;
  /** The ref of an item, the same function at every render */
  item: (key: string) => (node: HTMLElement | null) => void;
  parentNode: HTMLElement | null;
  nodes: Map<string, HTMLElement | null>;
  /** Runs when an element comes or goes */
  watch: (run: () => void) => () => void;
}

/** The elements are kept beside React's state: the highlight alone is drawn again when one arrives,
    not all that holds the items. */
function createGlide(): GlideState {
  const refs = new Map<string, (node: HTMLElement | null) => void>(),
    watchers = new Set<() => void>();
  const tell = () => watchers.forEach((run) => run());
  const glide: GlideState = {
    parentNode: null,
    nodes: new Map(),
    parent: (node) => {
      glide.parentNode = node;
      tell();
    },
    item: (key) => {
      let ref = refs.get(key);
      if (!ref) {
        ref = (node) => {
          glide.nodes.set(key, node);
          tell();
        };
        refs.set(key, ref);
      }
      return ref;
    },
    watch: (run) => {
      watchers.add(run);
      return () => void watchers.delete(run);
    },
  };
  return glide;
}

export const useGlide = () => useState(createGlide)[0];

/** `pill`: the timings of the tabs' pill (a little overshoot). */
export function Glide({
  glide,
  active,
  className,
  duration = DURATION.large,
  pill = false,
}: {
  glide: GlideState;
  active: string | null | undefined;
  className?: string;
  duration?: number;
  pill?: boolean;
}) {
  const [, follow] = useReducer((n: number) => n + 1, 0);
  // Those that are there before the highlight, then those that arrive
  useLayoutEffect(() => {
    follow();
    return glide.watch(follow);
  }, [glide]);
  const target = active ? glide.nodes.get(active) : null;
  const parent = glide.parentNode;
  const shape = useRef<HTMLSpanElement>(null);
  const last = useRef<{ x: number; y: number; r: number; b: number } | null>(null);
  // Shown again (a section that opens): it is there at once
  useLayoutEffect(
    () => () => {
      last.current = null;
    },
    [],
  );
  useLayoutEffect(() => {
    const element = shape.current;
    if (!parent || !target || !element) return;
    const place = (animate: boolean) => {
      // Measured on screen, brought back to the parent's own scale (a dialog may be growing)
      const p = parent.getBoundingClientRect(),
        r = target.getBoundingClientRect();
      if (!parent.offsetWidth || !parent.offsetHeight) return;
      const sx = p.width / parent.offsetWidth || 1,
        sy = p.height / parent.offsetHeight || 1;
      // An item that is still arriving: where it will rest, not where it is
      const arriving = target.offsetParent === parent && target.getAnimations().length > 0;
      const left = arriving ? target.offsetLeft : (r.left - p.left) / sx - parent.clientLeft,
        top = arriving ? target.offsetTop : (r.top - p.top) / sy - parent.clientTop;
      const right = parent.clientWidth - left - (arriving ? target.offsetWidth : r.width / sx),
        bottom = parent.clientHeight - top - (arriving ? target.offsetHeight : r.height / sy);
      const was = last.current;
      // A resize that moves nothing (the observer's first call among them) leaves a glide running
      if (
        !animate &&
        was &&
        Math.abs(was.x - left) + Math.abs(was.y - top) + Math.abs(was.r - right) + Math.abs(was.b - bottom) < 1
      )
        return;
      if (!animate || !was || prefersReducedMotion()) element.style.transition = "none";
      else {
        const dx = Math.sign(Math.round(left - was.x)),
          dy = Math.sign(Math.round(top - was.y));
        const fast = `${Math.round(duration * 0.5)}ms cubic-bezier(0.2, 0.9, 0.3, 1)`,
          slow = `${duration}ms cubic-bezier(0.5, 0, 0.2, 1)`;
        element.style.transition = pill
          ? `${pillTransition(dx)}, ${pillTransition(dy, "top", "bottom")}`
          : `left ${dx > 0 ? slow : fast}, right ${dx < 0 ? slow : fast}, top ${dy > 0 ? slow : fast}, bottom ${dy < 0 ? slow : fast}`;
      }
      element.style.left = `${left}px`;
      element.style.right = `${right}px`;
      element.style.top = `${top}px`;
      element.style.bottom = `${bottom}px`;
      last.current = { x: left, y: top, r: right, b: bottom };
    };
    place(true);
    const sizes = new ResizeObserver(() => place(false));
    sizes.observe(parent);
    sizes.observe(target);
    return () => sizes.disconnect();
  }, [parent, target, duration, pill]);
  if (!target || !parent) return null;
  return (
    <span
      ref={shape}
      className={className ?? "ows-glide"}
      style={{ position: "absolute", zIndex: 0 }}
      aria-hidden="true"
    />
  );
}
