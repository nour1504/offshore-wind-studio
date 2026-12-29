/**
 * Tabs.List with a pill that glides to the selected tab; the panel shown leaves and the blocks
 * of the new one come in from the side of the chosen tab, as the pages do (pageChange.ts), smaller.
 * Follows the tab Mantine marks as selected, so keyboard and panels work as usual.
 */
import { Tabs, type TabsListProps } from "@mantine/core";
import { useLayoutEffect, useRef } from "react";

import { pillTransition, prefersReducedMotion } from "../motion";
import { arrive, blocks } from "../pageChange";

/** The panel shown by these tabs. */
const shownPanel = (tabs: HTMLElement) =>
  Array.from(tabs.querySelectorAll<HTMLElement>("[role='tabpanel']")).find(
    (node) => node.offsetParent !== null && node.closest(".mantine-Tabs-root") === tabs,
  );

/** The panel shown, copied just before another tab is chosen, to leave to the other side. */
function copyPanel(tabs: HTMLElement | null): { copy: HTMLElement; parent: HTMLElement } | null {
  if (!tabs || prefersReducedMotion()) return null;
  const panel = shownPanel(tabs);
  if (!panel?.parentElement) return null;
  // A curve is copied with its drawing; a map or a 3D view cannot be (its canvas would be blank)
  const drawings = Array.from(panel.querySelectorAll("canvas"));
  if (drawings.some((canvas) => !canvas.getContext("2d"))) return null;
  const copy = panel.cloneNode(true) as HTMLElement;
  copy
    .querySelectorAll("canvas")
    .forEach(
      (canvas, n) => drawings[n].width && drawings[n].height && canvas.getContext("2d")?.drawImage(drawings[n], 0, 0),
    );
  copy.removeAttribute("id");
  copy.removeAttribute("role");
  copy.setAttribute("aria-hidden", "true");
  copy.classList.add("ows-leaving");
  copy.inert = true;
  Object.assign(copy.style, {
    position: "absolute",
    left: `${panel.offsetLeft}px`,
    top: `${panel.offsetTop}px`,
    width: `${panel.offsetWidth}px`,
    height: `${panel.offsetHeight}px`,
    margin: "0",
    pointerEvents: "none",
  });
  return { copy, parent: panel.parentElement };
}

/** The copy leaves just before the blocks that take its place. */
function leave({ copy, parent }: { copy: HTMLElement; parent: HTMLElement }, direction: number) {
  parent.insertBefore(copy, parent.querySelector(":scope > [role='tabpanel']"));
  copy.animate(
    [
      { opacity: 1, translate: "0px" },
      { opacity: 0, translate: `${-direction * 16}px` },
    ],
    { duration: 150, easing: "cubic-bezier(0.55, 0.085, 0.68, 0.53)", fill: "forwards" },
  ).onfinish = () => copy.remove();
}

export function GlideTabsList({ children, className, ...props }: TabsListProps) {
  const list = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const flash = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const root = list.current;
    const shape = pill.current;
    if (!root || !shape) return;
    const tabs = root.closest<HTMLElement>(".mantine-Tabs-root");
    let at: number | null = null;
    let leaving: ReturnType<typeof copyPanel> = null;
    const place = (animate: boolean) => {
      const tab = root.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      if (!tab) {
        shape.style.opacity = "0";
        return;
      }
      const left = tab.offsetLeft,
        right = root.clientWidth - tab.offsetLeft - tab.offsetWidth;
      const forward = at === null || !animate ? 0 : Math.sign(left - at);
      shape.style.transition =
        forward === 0 || prefersReducedMotion()
          ? "opacity 160ms ease"
          : `${pillTransition(forward)}, opacity 160ms ease`;
      shape.style.opacity = "1";
      shape.style.left = `${left}px`;
      shape.style.right = `${right}px`;
      shape.style.top = `${tab.offsetTop}px`;
      shape.style.height = `${tab.offsetHeight}px`;
      at = left;
      if (forward === 0) return;
      tab.scrollIntoView({ block: "nearest", inline: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
      if (leaving) leave(leaving, forward);
      leaving = null;
      const panel = tabs && shownPanel(tabs);
      if (panel && !prefersReducedMotion()) arrive(blocks(panel), 32 * forward, 0, { late: 210, duration: 460 });
    };
    // Before a tab is chosen (pointer or arrows), the panel shown is copied to leave
    const ready = (event: Event) => {
      const tab = (event.target as HTMLElement).closest?.('[role="tab"]');
      const arrows =
        event instanceof KeyboardEvent &&
        ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key);
      if (!arrows && (!tab || tab.getAttribute("aria-selected") === "true")) return;
      leaving = copyPanel(tabs);
      // A choice that did not happen leaves nothing behind
      window.setTimeout(() => (leaving = null), 300);
    };
    const halo = (event: PointerEvent) => {
      const box = root.getBoundingClientRect();
      flash.current?.style.setProperty("--fx", `${event.clientX - box.left}px`);
      flash.current?.style.setProperty("--sx", `${root.scrollLeft}px`);
    };
    place(false);
    root.addEventListener("pointerdown", ready, true);
    root.addEventListener("keydown", ready, true);
    root.addEventListener("pointermove", halo);
    const changes = new MutationObserver(() => place(true));
    changes.observe(root, { attributes: true, subtree: true, attributeFilter: ["aria-selected"], childList: true });
    const sizes = new ResizeObserver(() => place(false));
    sizes.observe(root);
    return () => {
      root.removeEventListener("pointerdown", ready, true);
      root.removeEventListener("keydown", ready, true);
      root.removeEventListener("pointermove", halo);
      changes.disconnect();
      sizes.disconnect();
    };
  }, []);

  return (
    <Tabs.List ref={list} className={className ? `${className} ows-glide-tabs` : "ows-glide-tabs"} {...props}>
      <span ref={flash} className="ows-tab-flash" aria-hidden="true" />
      {children}
      <span ref={pill} className="ows-tab-pill" aria-hidden="true" />
    </Tabs.List>
  );
}
