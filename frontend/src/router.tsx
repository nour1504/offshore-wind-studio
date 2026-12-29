/**
 * Hash routing: #/projects/<id>/farms. Works from a file, a local server or the desktop window
 * without server-side routes.
 */
import { useSyncExternalStore } from "react";

import { changePage, changePart } from "./pageChange";

function read(): string {
  return window.location.hash.replace(/^#\/?/, "");
}

/** Gets a page ready before it shows: a promise while something is missing, nothing otherwise. */
type Prepare = (route: string) => Promise<unknown> | null;
let preparer: Prepare = () => null;
export function setPreparer(prepare: Prepare): void {
  preparer = prepare;
}

/** Starts getting a page ready (the menu does, while it closes). */
export function prepare(path: string): void {
  void preparer(path.replace(/^\/+/, ""))?.catch(() => undefined);
}

/** True while the page asked for is not ready: the one on screen stays, a line says so (Layout). */
function setWaiting(on: boolean): void {
  document.documentElement.toggleAttribute("data-ows-waiting", on);
}

/** Asked before another page comes: false keeps the page on screen (it asks, then calls leave). */
type Guard = (route: string) => boolean;
let guard: Guard | null = null;
let waived = false;
export function guardLeaving(ask: Guard): () => void {
  guard = ask;
  return () => {
    if (guard === ask) guard = null;
  };
}

/** Goes to a page without asking (what the guard asked was answered). */
export function leave(route: string): void {
  waived = true;
  navigate(route);
}

// One listener for the whole application: a change of page (not of query parameters alone) waits
// for the next page, then moves from one to the other (pageChange.ts); every useRoute() then sees
// the same route. The last page asked for is the one that comes.
let current = read();
let previous = "";
let asked = 0;
const listeners = new Set<() => void>();
// Each page starts at its top (pageChange.ts): the browser moves nothing on its own
window.history.scrollRestoration = "manual";
window.addEventListener("hashchange", () => {
  const next = read();
  const turn = ++asked;
  setWaiting(false);
  if (next === current) return;
  const changedPage = next.split("?")[0] !== current.split("?")[0];
  // Leaving may be asked first (a project with changes not saved): the address goes back meanwhile
  const asking = changedPage && guard && !waived && !guard(next);
  waived = false;
  if (asking) return window.location.replace(href(current));
  const apply = () => {
    if (changedPage) previous = current;
    current = next;
    listeners.forEach((listener) => listener());
  };
  // On a page, only another run is a change of what it shows
  const run = (route: string) => new URLSearchParams(route.split("?")[1]).get("run");
  if (!changedPage && run(next) === run(current)) return apply();
  // The browser applies a change a few images later: another page may be asked for meanwhile
  const wanted = () => turn === asked;
  const change = () => (changedPage ? changePage(current, next, apply, wanted) : changePart(apply, 1, wanted));
  const missing = preparer(next);
  if (!missing) return change();
  setWaiting(true);
  const ready = () => {
    if (!wanted()) return;
    setWaiting(false);
    change();
  };
  // What could not be loaded is told by the page itself
  missing.then(ready, ready);
});

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

function snapshot(): string {
  return current;
}

/** The page shown before this one; "" for the first one. */
export const previousRoute = (): string => previous;

interface Route {
  /** Path segments, decoded: ["projects", "horns-rev", "farms"] */
  segments: string[];
  /** Query parameters after "?" in the hash */
  params: URLSearchParams;
}

function parseRoute(hash: string): Route {
  const [path, query = ""] = hash.split("?");
  return {
    segments: path.split("/").filter(Boolean).map(decodeURIComponent),
    params: new URLSearchParams(query),
  };
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, snapshot);
  return parseRoute(hash);
}

export function href(path: string): string {
  return `#/${path.replace(/^\/+/, "")}`;
}

export function navigate(path: string, options: { replace?: boolean } = {}): void {
  const target = href(path);
  if (options.replace) window.location.replace(target);
  else window.location.hash = target;
}

/** Stays on the page on screen: the one being got ready is dropped. */
export function stay(): void {
  if (read() !== current) navigate(current);
}

/** Changes query parameters of the current route without adding a history entry. */
export function setParams(changes: Record<string, string | null>): void {
  // The address is already that of the page being got ready: these are not its parameters
  if (read().split("?")[0] !== current.split("?")[0]) return;
  const route = parseRoute(read());
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) route.params.delete(key);
    else route.params.set(key, value);
  }
  const query = route.params.toString();
  navigate(route.segments.map(encodeURIComponent).join("/") + (query ? `?${query}` : ""), { replace: true });
}
