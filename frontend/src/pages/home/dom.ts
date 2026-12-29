/** The elements that the scene of the projects page makes and moves. */

export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  parent?: HTMLElement,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  parent?.append(element);
  return element;
}

const written = new WeakMap<HTMLElement, Map<string, string>>();

/** Writes a style only when it changes ("" takes it away): asked for at every image. */
export function put(element: HTMLElement, name: string, value: string) {
  let known = written.get(element);
  if (!known) written.set(element, (known = new Map()));
  if ((known.get(name) ?? "") === value) return;
  known.set(name, value);
  if (value) element.style.setProperty(name, value);
  else element.style.removeProperty(name);
}

/** Shows or takes away an element, only when it changes. */
export function show(element: HTMLElement, shown: boolean) {
  if (element.hidden === shown) element.hidden = !shown;
}

/** Something to call when what it comes from is over */
export type Undo = () => void;
