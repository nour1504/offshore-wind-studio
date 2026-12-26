/**
 * The frame of the application: the menu (app/Menu.tsx, hidden until its round button at the top
 * left opens it) and the content across the whole width in an inset "canvas", with its own top bar
 * (where you are).
 */
import { Alert, AppShell, Button, Group, Stack, Text, Tooltip, UnstyledButton } from "@mantine/core";
import { IconArrowForwardUp, IconServerOff } from "@tabler/icons-react";
import { AnimatePresence, motion } from "motion/react";
import { type ComponentType, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useCases } from "../api/cases";
import { useHealth } from "../api/system";
import { common } from "../i18n/common";
import { defineMessages, useT } from "../i18n";
import { guardLeaving, href, leave } from "../router";
import { SPRING } from "../motion";
import { PageMarkContext } from "../ui/Page";
import { Window, WindowActions } from "../ui/Window";
import { WorkflowGuide } from "../ui/WorkflowGuide";
import { GlyphChevronRight, GlyphUndo } from "../ui/icons";
import { CaseDraftProvider, useDraft } from "./CaseDraft";
import { Menu } from "./Menu";
import { GLOBAL_SECTIONS, PROJECT_SECTIONS, type ProjectSection, sectionMessages } from "./sections";

const messages = defineMessages({
  en: {
    skip: "Skip to content",
    unsaved: "Unsaved",
    saveRefused: "Not saved: {reason}",
    errorsCount: "{n|# error|# errors}",
    undo: "Undo (Ctrl+Z)",
    redo: "Redo (Ctrl+Y)",
    where: "You are here",
    leaveTitle: "Are you sure you want to leave without saving?",
    leaveText: "The changes to {name} will be lost.",
    leaveAnyway: "Leave without saving",
    saveAndLeave: "Save and leave",
  },
  fr: {
    skip: "Aller au contenu",
    unsaved: "Non enregistré",
    saveRefused: "Non enregistré : {reason}",
    errorsCount: "{n|# erreur|# erreurs}",
    undo: "Annuler (Ctrl+Z)",
    redo: "Rétablir (Ctrl+Y)",
    where: "Fil d'Ariane",
    leaveTitle: "Êtes-vous sûr de quitter sans sauvegarder ?",
    leaveText: "Les modifications de {name} seront perdues.",
    leaveAnyway: "Quitter sans enregistrer",
    saveAndLeave: "Enregistrer et quitter",
  },
});

type Icon = ComponentType<{ size?: number; stroke?: number }>;

/** A message whose count rolls to its new value: up when it grows, down when it shrinks. */
function Counted({ text, n }: { text: string; n: number }) {
  const [shown, setShown] = useState({ n, way: "none" });
  if (shown.n !== n) setShown({ n, way: n > shown.n ? "up" : "down" });
  const digits = String(n);
  const at = text.indexOf(digits);
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <span className="ows-roll"><span key={n} data-way={shown.way}>{digits}</span></span>
      {text.slice(at + digits.length)}
    </>
  );
}

/** The inside of a save button: its word, waves while it saves (data-busy on the button), then a
    tick drawn (data-done); the button carries the class ows-saving. */
function Saving({ label, done }: { label: string; done: boolean }) {
  return (
    <>
      <span className="ows-saving-label">{label}</span>
      <span className="ows-saving-waves" aria-hidden="true"><i /><i /><i /></span>
      {done && <svg className="ows-saving-check" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5" /></svg>}
    </>
  );
}

/** Leaving a project whose changes are not saved asks first: stay, leave them, or save, then leave
    once the tick is drawn. Moving between the pages of the project asks nothing. */
function LeaveWindow() {
  const draft = useDraft();
  const t = useT(messages);
  const tc = useT(common);
  const [to, setTo] = useState<string | null>(null);
  const [state, setState] = useState<"ask" | "saving" | "done">("ask");
  const { dirty, caseId } = draft;
  useEffect(() => {
    if (!dirty) return;
    return guardLeaving((route) => {
      const [first, second] = route.split("?")[0].split("/").filter(Boolean).map(decodeURIComponent);
      if (first === "projects" && second === caseId) return true;
      setTo(route);
      setState("ask");
      return false;
    });
  }, [dirty, caseId]);
  // The window closes, then the page changes
  const go = () => {
    const route = to;
    setTo(null);
    if (route !== null) window.setTimeout(() => leave(route), 200);
  };
  const saveThenGo = async () => {
    setState("saving");
    if (!(await draft.save())) return setState("ask");
    setState("done");
    window.setTimeout(go, 600);
  };
  const name = draft.saved?.name ?? caseId;
  return (
    <Window opened={to !== null} onClose={() => { if (state === "ask") setTo(null); }} title={t("leaveTitle")} size="lg">
      <Stack gap="lg">
        <Text size="sm">{t("leaveText", { name })}</Text>
        {draft.saveError && <Text size="sm" c="red">{t("saveRefused", { reason: draft.saveError })}</Text>}
        <WindowActions>
          <Button variant="default" disabled={state !== "ask"} onClick={() => setTo(null)}>{tc("cancel")}</Button>
          <Button variant="default" disabled={state !== "ask"} onClick={go}>{t("leaveAnyway")}</Button>
          <Button className="ows-saving" data-busy={state === "saving" || undefined} data-done={state === "done" || undefined} aria-busy={state === "saving" || undefined}
            onClick={() => { if (state === "ask") void saveThenGo(); }} data-autofocus>
            <Saving label={t("saveAndLeave")} done={state === "done"} />
          </Button>
        </WindowActions>
      </Stack>
    </Window>
  );
}

/** The soft spring of the motion book: the bar stretches a little past its size and settles. */
const SOFT_SPRING = [0.25, 1.25, 0.5, 1] as const;

/** Save bar of a project, after the motion book: as soon as something changed, a dot appears at
    the bottom and stretches into a dark bar (its content shows once it has spread); saving turns
    the button into waves, then a tick is drawn and the bar shrinks back into the dot. */
function SaveBar() {
  const draft = useDraft();
  const t = useT(messages);
  const tc = useT(common);
  // A save that went through draws a tick in the button, then the bar leaves; nothing waits for it
  const [wasSaving, setWasSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  if (draft.saving !== wasSaving) {
    setWasSaving(draft.saving);
    if (wasSaving && !draft.saveError) setSaved(true);
  }
  useEffect(() => {
    if (!saved) return;
    const id = window.setTimeout(() => setSaved(false), 700);
    return () => window.clearTimeout(id);
  }, [saved]);
  const done = saved && !draft.dirty;
  const errors = draft.errors.length;
  return (
    <AnimatePresence>
      {(draft.dirty || done) && (
        <motion.div key="savebar" className="ows-savebar" data-done={done || undefined} role="region" aria-label={done ? tc("saved") : t("unsaved")} exit={{ opacity: 1 }}>
          <motion.span className="ows-savebar-blob" aria-hidden="true"
            initial={{ width: 14, height: 14, opacity: 0 }}
            animate={{ width: "100%", height: "100%", opacity: 1, transition: { opacity: { duration: 0.2 }, width: { delay: 0.16, duration: 0.52, ease: SOFT_SPRING }, height: { delay: 0.16, duration: 0.42, ease: SOFT_SPRING } } }}
            exit={{ width: 14, height: 14, opacity: 0, transition: { width: { duration: 0.52, ease: SOFT_SPRING }, height: { duration: 0.42, ease: SOFT_SPRING }, opacity: { delay: 0.42, duration: 0.2 } } }} />
          <motion.div className="ows-savebar-content"
            initial={{ opacity: 0, filter: "blur(4px)" }}
            animate={{ opacity: 1, filter: "blur(0px)", transition: { delay: 0.38, duration: 0.26 } }}
            exit={{ opacity: 0, filter: "blur(4px)", transition: { duration: 0.26 } }}>
            <div className="ows-savebar-row">
              <span className="ows-savebar-state">
                <span className="ows-savebar-text">{done ? tc("saved") : t("unsaved")}</span>
                {errors > 0 && <span className="ows-savebar-errors"><Counted text={t("errorsCount", { n: errors })} n={errors} /></span>}
              </span>
              <span className="ows-savebar-actions">
                <Tooltip label={t("undo")} withArrow><UnstyledButton className="ows-savebar-icon" aria-label={t("undo")} disabled={!draft.canUndo} onClick={draft.undo}><GlyphUndo size={17} /></UnstyledButton></Tooltip>
                <Tooltip label={t("redo")} withArrow><UnstyledButton className="ows-savebar-icon" aria-label={t("redo")} disabled={!draft.canRedo} onClick={draft.redo}><IconArrowForwardUp size={17} /></UnstyledButton></Tooltip>
                <UnstyledButton className="ows-savebar-discard" onClick={draft.discard}>{tc("discard")}</UnstyledButton>
                <UnstyledButton className="ows-savebtn ows-saving" data-busy={draft.saving || undefined} data-done={done || undefined} aria-busy={draft.saving || undefined} aria-label={done ? tc("saved") : tc("save")}
                  onClick={() => { if (!done && !draft.saving) void draft.save(); }}>
                  <Saving label={tc("save")} done={done} />
                </UnstyledButton>
              </span>
            </div>
            {draft.saveError && <div className="ows-savebar-refused">{t("saveRefused", { reason: draft.saveError })}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Where you are: the project (a link to its overview) and the page, at the top of the canvas. */
function Breadcrumb({ caseId, label, icon: Icon }: { caseId: string | null; label: string; icon: Icon | null }) {
  const t = useT(messages);
  // The list only names the open project: none asked for on the pages outside a project
  const cases = useCases(caseId !== null);
  const name = caseId ? (cases.data?.find((c) => c.id === caseId)?.name ?? caseId) : null;
  return (
    <nav aria-label={t("where")} className="ows-crumbs">
      {name && caseId && (
        <>
          <a href={href(`projects/${caseId}/overview`)} className="ows-crumb ows-crumb-link">{name}</a>
          <GlyphChevronRight size={14} className="ows-crumb-sep" aria-hidden="true" />
        </>
      )}
      {/* Keyed on the page: the old crumb rises and blurs away while the new one comes up */}
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={label}
          className="ows-crumb ows-crumb-current"
          aria-current="page"
          initial={{ opacity: 0, y: 9, filter: "blur(4px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
          exit={{ opacity: 0, y: -9, filter: "blur(4px)" }}
          transition={SPRING.snappy}
        >
          {Icon && <Icon size={16} stroke={1.7} />}
          {label}
        </motion.span>
      </AnimatePresence>
    </nav>
  );
}

/** Says that the application's server does not answer */
function Offline() {
  const tc = useT(common);
  const health = useHealth();
  if (!health.isError) return null;
  return (
    // over the scene of the projects page, which goes up to the bar
    <Alert color="red" icon={<IconServerOff size={18} />} mb="md" pos="relative" style={{ zIndex: 1 }}>
      {tc("offline")}
    </Alert>
  );
}

interface LayoutProps {
  caseId: string | null;
  section: string;
  children: ReactNode;
}

export function Layout({ caseId, section, children }: LayoutProps) {
  const t = useT(messages);
  const ts = useT(sectionMessages);
  // While the menu is open, the page behind it is out of reach
  const [menu, setMenu] = useState(false);
  const current = caseId
    ? PROJECT_SECTIONS.find((s) => s.key === section)
    : GLOBAL_SECTIONS.find((s) => s.key === section);
  const mark = useMemo(() => (current ? { key: current.key, glyph: current.glyph } : null), [current]);
  const currentLabel = caseId ? ts(`project.${section as ProjectSection}`) : ts(`global.${section as (typeof GLOBAL_SECTIONS)[number]["key"]}`);
  const [main, setMain] = useState<HTMLElement | null>(null);
  // The height of the top bar, for what stays under it (folds, the farms' map, scrolling)
  const bar = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const node = bar.current;
    if (!node) return;
    const measure = () => document.documentElement.style.setProperty("--ows-topbar-h", `${node.offsetHeight}px`);
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(node);
    return () => sizes.disconnect();
  }, []);

  /** The content area: what moves when the page changes (pageChange.ts) */
  const page = <div id="ows-page-root">{children}</div>;

  return (
    <AppShell className="ows-shell" padding={0}>
      <a className="ows-skip-link" href="#ows-main" onClick={(e) => { e.preventDefault(); document.getElementById("ows-main")?.focus(); }}>
        {t("skip")}
      </a>

      <Menu caseId={caseId} section={section} onOpenChange={setMenu} />

      <AppShell.Main ref={setMain} id="ows-main" tabIndex={-1} style={{ outline: "none" }} inert={menu}>
        <PageMarkContext.Provider value={mark}>
          <div className="ows-canvas">
            <header ref={bar} className="ows-topbar">
              <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
                {/* None on the Projects page: the word in the middle says where you are */}
                {(caseId || section !== "projects") && <Breadcrumb key={caseId} caseId={caseId} label={currentLabel} icon={current?.glyph ?? null} />}
              </Group>
              <i className="ows-waiting" aria-hidden="true" />
            </header>
            <div data-section={section} className={caseId ? "ows-canvas-body ows-canvas-body--project" : "ows-canvas-body"}>
              <Offline />
              {/* A project has its own draft; the menu and the top bar around it stay from page to page */}
              {caseId ? (
                <CaseDraftProvider key={caseId} caseId={caseId}>
                  <WorkflowGuide caseId={caseId} section={section} />
                  {page}
                  {main && createPortal(<SaveBar />, main)}
                  <LeaveWindow />
                </CaseDraftProvider>
              ) : page}
            </div>
          </div>
        </PageMarkContext.Provider>
      </AppShell.Main>
    </AppShell>
  );
}
