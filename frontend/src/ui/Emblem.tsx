/**
 * The emblem of a page, at the right of its head: the page's model in 3D (ui/emblem3d.ts), which
 * follows the pointer, and the word "Help" under it. A click opens the help of the page, a card
 * that grows out of the emblem: plain text, then what the page writes in the namelists.
 * Without WebGL, the page's drawn icon in a disc; the same while the model's 3D is prepared (out of
 * the page's way), then the 3D comes in.
 */
import { type PointerEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { defineMessages, type Lang, useLang, useT } from "../i18n";
import { emblemsDrawn, showEmblem } from "./emblem3d";
import type { Glyph } from "./icons";

const messages = defineMessages({
  en: { word: "Help", card: "Help for this page" },
  fr: { word: "Aide", card: "Aide de cette page" },
});

/** What a page is for, read in its help card (plain text), and what it writes in the files of
    WRF and WPS: one line per file, its name, its groups (&share · &geogrid…) and the variables.
    Written in each page, in both languages, with its other messages. */
export type PageAbout = Record<Lang, { text: string; writes?: { file: string; group: string; names: string }[] }>;

export function Emblem({ model, glyph: Icon, about }: { model: string; glyph: Glyph; about: PageAbout }) {
  const t = useT(messages);
  const { lang } = useLang();
  const help = about[lang];
  const [open, setOpen] = useState(false);
  const [drawn, setDrawn] = useState(emblemsDrawn);
  // The 3D: waited for (the disc), coming in over the disc, or there
  const [phase, setPhase] = useState<"wait" | "fade" | "ready">("wait");
  const canvas = useRef<HTMLCanvasElement>(null);
  const shown = useRef<ReturnType<typeof showEmblem> | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    const node = canvas.current;
    if (!drawn || !node) return;
    setPhase("wait");
    let fading = 0;
    const emblem = showEmblem(node, model, () => setDrawn(false), (atOnce) => {
      if (atOnce) {
        setPhase("ready");
      } else {
        setPhase("fade");
        fading = window.setTimeout(() => setPhase("ready"), 260);
      }
    });
    shown.current = emblem;
    return () => {
      clearTimeout(fading);
      emblem.release();
      shown.current = null;
    };
  }, [drawn, model]);

  // The card closes on Escape and on a click anywhere else
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const down = (event: globalThis.PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", down, true);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", down, true);
    };
  }, [open]);

  const follow = (event: PointerEvent<HTMLButtonElement>, inside: boolean) => {
    const r = event.currentTarget.getBoundingClientRect();
    shown.current?.pointer(((event.clientX - r.left) / r.width) * 2 - 1, ((event.clientY - r.top) / r.height) * 2 - 1, inside);
  };

  return (
    <div ref={root} className="ows-emblem" data-open={open || undefined}>
      <button
        type="button"
        className="ows-emblem-button"
        aria-label={t("card")}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
        onPointerMove={(event) => follow(event, true)}
        onPointerLeave={(event) => follow(event, false)}
      >
        <span className="ows-emblem-art" data-ready={(drawn && phase !== "wait" && phase) || undefined} aria-hidden="true">
          {drawn && <canvas ref={canvas} width={128} height={128} />}
          {(!drawn || phase !== "ready") && <span className="ows-emblem-disc"><Icon size={30} /></span>}
        </span>
        <span className="ows-emblem-word" aria-hidden="true">{t("word")}</span>
      </button>
      <div id={id} className="ows-help-card" role="dialog" aria-label={t("card")}>
        <p className="ows-help-text">{help.text}</p>
        {help.writes && help.writes.length > 0 && (
          <div className="ows-help-files">
            {help.writes.map((write) => (
              <div key={`${write.file} ${write.group}`}>
                <div className="ows-help-file">{write.file}<span className="ows-help-group">{write.group}</span></div>
                <div className="ows-help-names">{write.names}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
