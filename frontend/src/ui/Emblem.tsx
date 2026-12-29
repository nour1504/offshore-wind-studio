/**
 * The emblem of a page, at the right of its head: the page's model in 3D (ui/emblem3d.ts), which
 * follows the pointer, and the word "Help" under it. A click opens the help of the page, a card
 * that grows out of the emblem: plain text, then what the page writes in the namelists.
 * Until the model's 3D is there (made ready out of the page's way), and where it cannot be drawn,
 * its still (tools/emblems.py). An empty page shows the same emblem, larger (BigEmblem).
 */
import { type PointerEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { defineMessages, type Lang, useLang, useT } from "../i18n";
import { emblemsDrawn, showEmblem } from "./emblem3d";
import { onEscape, onPressBeside } from "./surfaces";

const STILLS = import.meta.glob<string>("../assets/emblems/*.webp", { eager: true, query: "?url", import: "default" });

const messages = defineMessages({
  en: { word: "Help", card: "Help for this page" },
  fr: { word: "Aide", card: "Aide de cette page" },
});

/** What a page is for, read in its help card (plain text), and what it writes in the files of
    WRF and WPS: one line per file, its name, its groups (&share · &geogrid…) and the variables.
    Written in each page, in both languages, with its other messages. */
export type PageAbout = Record<Lang, { text: string; writes?: { file: string; group: string; names: string }[] }>;

/** The still of `model`, seen as its 3D starts */
function stillOf(model: string, large: boolean) {
  const of = (name: string) => STILLS[`../assets/emblems/${name}.webp`];
  return (large && of(`${model}-large`)) || of(model) || of("projects");
}

/** The pixels of a canvas shown at its size, sharp on fine screens */
const sharp = (node: HTMLCanvasElement) =>
  Math.max(1, Math.round(node.offsetWidth * Math.min(2, window.devicePixelRatio || 1)));

/** The 3D of `model` (null: nothing, its place is kept; `swing`: how far it swings at rest) in a
    canvas of `pixels` (null: of the size it is shown at, followed), its still until then; what
    follows the pointer and what pops it. */
function useEmblem(model: string | null, pixels: number | null, swing = 1) {
  const [drawn, setDrawn] = useState(emblemsDrawn);
  const [live, setLive] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const shown = useRef<ReturnType<typeof showEmblem> | null>(null);

  useLayoutEffect(() => {
    const node = canvas.current;
    if (!drawn || !node || model === null) return;
    setLive(false);
    if (pixels === null) node.width = node.height = sharp(node);
    const emblem = showEmblem(
      node,
      model,
      () => setDrawn(false),
      () => setLive(true),
      swing,
    );
    shown.current = emblem;
    // Its size followed: the image drawn again at the new one
    const size =
      pixels === null
        ? new ResizeObserver(() => {
            const next = sharp(node);
            if (next === node.width) return;
            node.width = node.height = next;
            emblem.resized();
          })
        : null;
    size?.observe(node);
    return () => {
      size?.disconnect();
      emblem.release();
      shown.current = null;
    };
  }, [drawn, model, swing, pixels]);

  const follow = (event: PointerEvent<HTMLElement>, inside: boolean) => {
    const r = event.currentTarget.getBoundingClientRect();
    shown.current?.pointer(
      ((event.clientX - r.left) / r.width) * 2 - 1,
      ((event.clientY - r.top) / r.height) * 2 - 1,
      inside,
    );
  };
  const art = (
    <span className="ows-emblem-art" aria-hidden="true">
      {model !== null && drawn && (
        <canvas
          ref={canvas}
          width={pixels ?? undefined}
          height={pixels ?? undefined}
          data-waiting={!live || undefined}
        />
      )}
      {model !== null && !(drawn && live) && <img src={stillOf(model, pixels === null)} alt="" draggable={false} />}
    </span>
  );
  return { art, follow, pop: () => shown.current?.pop() };
}

/** `own`: the page draws its emblem itself, in the place kept for it; called at each click on it. */
export function Emblem({ model, about, own }: { model: string; about: PageAbout; own?: () => void }) {
  const t = useT(messages);
  const { lang } = useLang();
  const help = about[lang];
  const [open, setOpen] = useState(false);
  const { art, follow } = useEmblem(own ? null : model, 128);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();

  // The card closes on Escape and on a click anywhere else
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const ends = [onEscape(close), onPressBeside((target) => root.current?.contains(target), close)];
    return () => ends.forEach((end) => end());
  }, [open]);

  return (
    <div ref={root} className="ows-emblem" data-open={open || undefined} data-own={own ? "" : undefined}>
      <button
        type="button"
        className="ows-emblem-button"
        aria-label={t("card")}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOpen((value) => !value);
          own?.();
        }}
        onPointerMove={(event) => follow(event, true)}
        onPointerLeave={(event) => follow(event, false)}
      >
        {art}
        <span className="ows-emblem-word" aria-hidden="true">
          {t("word")}
        </span>
      </button>
      <div id={id} className="ows-help-card" role="dialog" aria-label={t("card")}>
        <p className="ows-help-text">{help.text}</p>
        {help.writes && help.writes.length > 0 && (
          <div className="ows-help-files">
            {help.writes.map((write) => (
              <div key={`${write.file} ${write.group}`}>
                <div className="ows-help-file">
                  {write.file}
                  <span className="ows-help-group">{write.group}</span>
                </div>
                <div className="ows-help-names">{write.names}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** An empty page: its emblem, larger (at the scale of the screen, styles.css), which swings at
    rest, follows the pointer and pops under a click. */
export function BigEmblem({ model }: { model: string }) {
  const { art, follow, pop } = useEmblem(model, null, 1.6);
  return (
    <span
      className="ows-emblem-big"
      onPointerMove={(event) => follow(event, true)}
      onPointerLeave={(event) => follow(event, false)}
      onClick={pop}
    >
      {art}
    </span>
  );
}
