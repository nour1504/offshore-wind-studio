/**
 * The opening at launch (openingEngine.ts draws it): once per launch, over the projects page, which
 * it uncovers as it leaves. The page comes in as the white page goes: it comes to its place from a
 * little to the left, its title, its actions and the menu come out of a blur (motion.css,
 * "data-ows-entering"); its scene is all there already, the big word written (hidesPage). A click or
 * a key passes the opening: it fades and the page comes in the same way. The page's backgrounds draw
 * their first images while it waits for its letters, rest under it while it plays (motion.ts COVERS)
 * and start again a moment before they are seen.
 */
import { clamp, prefersReducedMotion, whenIdle } from "../motion";
import { Ball } from "./openingBall";
import { NAME, Opening, T } from "./openingEngine";
import { outCubic, SIGNATURE } from "./openingLetters";

const SEEN = "ows-opening-seen";
const ROOT = document.documentElement;

/** Played already in this window (a reload does not play it again). */
function seen() {
  try {
    if (sessionStorage.getItem(SEEN)) return true;
    sessionStorage.setItem(SEEN, "1");
  } catch {
    // storage unavailable: played at each load
  }
  return false;
}

/** True from the launch until the opening is about to leave: the page under it does not play its own arrival,
    which would not be seen: it is all in its place when it is uncovered. */
let hiding = false;
export const hidesPage = () => hiding;

/** True when the window opens on the projects page, where the opening ends. */
function onProjects() {
  const [first = "projects", second] = window.location.hash
    .replace(/^#\/?/, "")
    .split("?")[0]
    .split("/")
    .filter(Boolean);
  return first === "projects" && !second;
}

const ease = (x: number) => outCubic(clamp(x, 0, 1));

/** Resolves once the projects page has its background in the window, or after `limit` ms. */
function pageMade(limit: number) {
  return new Promise<void>((made) => {
    const there = () => document.querySelector(".ows-home-canvas") !== null;
    const done = () => {
      watch.disconnect();
      window.clearTimeout(timer);
      made();
    };
    const watch = new MutationObserver(() => there() && done());
    const timer = window.setTimeout(done, limit);
    watch.observe(document.body, { childList: true, subtree: true });
    if (there()) done();
  });
}

/** What comes in with the page, over its scene (motion.css, "opening at launch"), and how far it has come */
const ENTERING = ".ows-home-page > .ows-page-head h1, .ows-page-actions, .ows-menu-button",
  COME = "--ows-opening-page";
const entering = (run: (style: CSSStyleDeclaration) => void) =>
  document.querySelectorAll<HTMLElement>(ENTERING).forEach(({ style }) => run(style));

/** The page under the opening at time t: how far what is over its scene has come out of its blur, and how far it is from its place. */
function page(t: number) {
  const app = document.getElementById("root")!;
  app.style.transform = `translateX(calc(-26px * ${(1 - ease((t - T.leave) / (T.leaveLen + 0.25))).toFixed(4)}))`;
  const since = t - T.app;
  if (since < 0) return;
  const come = ease((since - 0.12) / 0.45).toFixed(4);
  entering((style) => style.setProperty(COME, come));
}
/** The images tried in advance: one of each kind, then the page as it comes, at each step of its blur */
const TRIED = [
  T.open + 0.4,
  T.square + 0.2,
  T.turbines[1],
  T.name + 0.2,
  T.name + 0.6,
  T.sign + 0.5,
  T.sweep + 0.25,
  T.leave + 0.3,
  ...Array.from({ length: 10 }, (_, k) => T.app + 0.1 + 0.04 * k),
];
/** The page in its place, as it is without the opening */
function settled() {
  document.getElementById("root")!.style.removeProperty("transform");
  entering((style) => style.removeProperty(COME));
}

/**
 * Plays the opening if the launch calls for it; resolves once it has gone, true if it played.
 * `prepare` is done under its white page, before it starts: what would stutter on the page later.
 */
export function playOpening(prepare: () => Promise<void>): Promise<boolean> {
  if (seen() || !onProjects()) return Promise.resolve(false);
  hiding = true;
  const reduced = prefersReducedMotion();
  const root = document.createElement("div");
  root.className = "ows-opening";
  root.setAttribute("role", "img");
  root.setAttribute("aria-label", `${NAME}, ${SIGNATURE}`);
  document.body.append(root);
  if (!reduced) {
    ROOT.setAttribute("data-ows-entering", "");
    page(0);
  }

  // its program is compiled out of the page's way, while the rest is prepared
  const ball = reduced ? null : Ball.make();
  let opening: Opening | null = null;
  let t = 0,
    last = 0,
    passedAt = 0,
    raf = 0,
    held = 0,
    resized = false,
    over = false;
  let cancelIdle = () => {};
  /** Draws images of the opening, and the page as it comes in under it, behind a white veil: what the graphics
      card makes the first time it shows each of them (it stops all that moves) is then made */
  const tryOut = async () => {
    if (over || passedAt) return;
    const made = new Opening(root, ball);
    if (reduced) return made;
    const veil = document.createElement("div");
    veil.className = "ows-opening-veil";
    root.append(veil);
    made.tune();
    for (const at of TRIED) {
      made.render(at);
      page(at);
      await new Promise(requestAnimationFrame);
      if (passedAt) return;
    }
    settled();
    page(0);
    made.render(0);
    veil.remove();
    return made;
  };
  // The page's backgrounds start again a moment before the white page leaves: running by the time they are seen
  const uncover = () => {
    hiding = false;
    ROOT.removeAttribute("data-ows-opening");
  };

  return new Promise((done) => {
    const finish = () => {
      over = true;
      cancelAnimationFrame(raf);
      cancelIdle();
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onResize);
      ball?.dispose();
      root.remove();
      uncover();
      ROOT.removeAttribute("data-ows-entering");
      if (!reduced) settled();
      done(true);
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (passedAt) {
        // Passed: it fades, and the page comes in as it does at the end of it
        const since = (now - passedAt) / 1000;
        root.style.opacity = String(1 - ease(since / 0.35));
        if (!reduced) page(T.app + since);
        if (since >= 0.9) finish();
        return;
      }
      if (!opening) return;
      if (resized) {
        resized = false;
        opening.layout();
      }
      // the time of the screen's images, at most a tenth of a second at once (a window hidden then shown again).
      // Before the ball comes, while the page is still white, a late image is not counted: it comes once
      // the images come steadily
      const step = last ? clamp(now - last, 0, 100) : 0;
      last = now;
      if (t < T.ball && step > 40 && held < 20) held += 1;
      else t = Math.min(T.end, t + step / 1000);
      if (t >= T.leave - 0.45) uncover();
      if (t >= T.leave) root.setAttribute("data-gone", "");
      opening.render(t);
      if (!reduced) page(t);
      if (t >= T.end) finish();
    };
    const pass = () => {
      if (passedAt || t >= T.leave) return;
      passedAt = performance.now();
      root.setAttribute("data-gone", "");
      uncover();
    };
    const onKey = (event: KeyboardEvent) => {
      if (passedAt || t >= T.leave || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      pass();
    };
    const onResize = () => {
      resized = true;
    };
    root.addEventListener("pointerdown", pass);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onResize);
    raf = requestAnimationFrame(frame);

    // It starts once its letters can be drawn, the page under it is made and what is prepared is done
    const letters = document.fonts.load(`600 56px "Inter Variable"`).catch(() => undefined);
    void Promise.all([letters, pageMade(3000), prepare().catch(() => undefined), ball?.compiled(3000)])
      .then(tryOut)
      .then((made) => {
        if (!made || over || passedAt) return;
        cancelIdle = whenIdle(() => {
          if (over || passedAt) return;
          // the page under it has made its first images: it rests until the white page leaves
          ROOT.setAttribute("data-ows-opening", "");
          opening = made;
        }, 800);
      }, finish);
  });
}
