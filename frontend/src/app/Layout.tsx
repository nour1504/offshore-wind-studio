/**
 * The frame of the application: the menu (app/Menu.tsx, hidden until its round button at the top
 * left opens it) and the page across the whole width, over the glass of the projects page, which goes on
 * from one page to the next. Nothing else at the top but the name of the project.
 */
import { Alert, AppShell, Button, Stack, Text, Tooltip, UnstyledButton } from "@mantine/core";
import { IconArrowForwardUp, IconServerOff } from "@tabler/icons-react";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { useHealth } from "../api/system";
import { defineMessages, useT } from "../i18n";
import { common } from "../i18n/common";
import { PageScene } from "../pages/home/HomeScene";
import { guardLeaving, href, leave } from "../router";
import { GlyphArrowRight, GlyphUndo } from "../ui/icons";
import { Letters, PageModelContext } from "../ui/Page";
import { Window, WindowActions } from "../ui/Window";
import { CaseDraftProvider, useDraft } from "./CaseDraft";
import { Menu } from "./Menu";
import { GLOBAL_SECTIONS, PROJECT_SECTIONS, type ProjectSection, sectionMessages } from "./sections";

const messages = defineMessages({
  en: {
    skip: "Skip to content",
    back: "{name}: back to the overview",
    before: "Previous",
    after: "Next",
    unsaved: "Unsaved",
    saveRefused: "Not saved: {reason}",
    errorsCount: "{n|# error|# errors}",
    undo: "Undo (Ctrl+Z)",
    redo: "Redo (Ctrl+Y)",
    leaveTitle: "Are you sure you want to leave without saving?",
    leaveText: "The changes to {name} will be lost.",
    leaveAnyway: "Leave without saving",
    saveAndLeave: "Save and leave",
  },
  fr: {
    skip: "Aller au contenu",
    back: "{name} : retour à la vue d'ensemble",
    before: "Précédent",
    after: "Suivant",
    unsaved: "Non enregistré",
    saveRefused: "Non enregistré : {reason}",
    errorsCount: "{n|# erreur|# erreurs}",
    undo: "Annuler (Ctrl+Z)",
    redo: "Rétablir (Ctrl+Y)",
    leaveTitle: "Êtes-vous sûr de quitter sans sauvegarder ?",
    leaveText: "Les modifications de {name} seront perdues.",
    leaveAnyway: "Quitter sans enregistrer",
    saveAndLeave: "Enregistrer et quitter",
  },
});

/** A message whose count rolls to its new value: up when it grows, down when it shrinks. */
function Counted({ text, n }: { text: string; n: number }) {
  const [shown, setShown] = useState({ n, way: "none" });
  if (shown.n !== n) setShown({ n, way: n > shown.n ? "up" : "down" });
  const digits = String(n);
  const at = text.indexOf(digits);
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <span className="ows-roll">
        <span key={n} data-way={shown.way}>
          {digits}
        </span>
      </span>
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
      <span className="ows-saving-waves" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      {done && (
        <svg className="ows-saving-check" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 8.5l3.2 3L13 4.5" />
        </svg>
      )}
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
    <Window
      opened={to !== null}
      onClose={() => {
        if (state === "ask") setTo(null);
      }}
      title={t("leaveTitle")}
      size="lg"
    >
      <Stack gap="lg">
        <Text size="sm">{t("leaveText", { name })}</Text>
        {draft.saveError && (
          <Text size="sm" c="red">
            {t("saveRefused", { reason: draft.saveError })}
          </Text>
        )}
        <WindowActions>
          <Button variant="default" disabled={state !== "ask"} onClick={() => setTo(null)}>
            {tc("cancel")}
          </Button>
          <Button variant="default" disabled={state !== "ask"} onClick={go}>
            {t("leaveAnyway")}
          </Button>
          <Button
            className="ows-saving"
            data-busy={state === "saving" || undefined}
            data-done={state === "done" || undefined}
            aria-busy={state === "saving" || undefined}
            onClick={() => {
              if (state === "ask") void saveThenGo();
            }}
            data-autofocus
          >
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
        <motion.div
          key="savebar"
          className="ows-savebar"
          data-done={done || undefined}
          role="region"
          aria-label={done ? tc("saved") : t("unsaved")}
          exit={{ opacity: 1 }}
        >
          <motion.span
            className="ows-savebar-blob"
            aria-hidden="true"
            initial={{ width: 14, height: 14, opacity: 0 }}
            animate={{
              width: "100%",
              height: "100%",
              opacity: 1,
              transition: {
                opacity: { duration: 0.2 },
                width: { delay: 0.16, duration: 0.52, ease: SOFT_SPRING },
                height: { delay: 0.16, duration: 0.42, ease: SOFT_SPRING },
              },
            }}
            exit={{
              width: 14,
              height: 14,
              opacity: 0,
              transition: {
                width: { duration: 0.52, ease: SOFT_SPRING },
                height: { duration: 0.42, ease: SOFT_SPRING },
                opacity: { delay: 0.42, duration: 0.2 },
              },
            }}
          />
          <motion.div
            className="ows-savebar-content"
            initial={{ opacity: 0, filter: "blur(4px)" }}
            animate={{ opacity: 1, filter: "blur(0px)", transition: { delay: 0.38, duration: 0.26 } }}
            exit={{ opacity: 0, filter: "blur(4px)", transition: { duration: 0.26 } }}
          >
            <div className="ows-savebar-row">
              <span className="ows-savebar-state">
                <span className="ows-savebar-text">{done ? tc("saved") : t("unsaved")}</span>
                {errors > 0 && (
                  <span className="ows-savebar-errors">
                    <Counted text={t("errorsCount", { n: errors })} n={errors} />
                  </span>
                )}
              </span>
              <span className="ows-savebar-actions">
                <Tooltip label={t("undo")} withArrow>
                  <UnstyledButton
                    className="ows-savebar-icon"
                    aria-label={t("undo")}
                    disabled={!draft.canUndo}
                    onClick={draft.undo}
                  >
                    <GlyphUndo size={17} />
                  </UnstyledButton>
                </Tooltip>
                <Tooltip label={t("redo")} withArrow>
                  <UnstyledButton
                    className="ows-savebar-icon"
                    aria-label={t("redo")}
                    disabled={!draft.canRedo}
                    onClick={draft.redo}
                  >
                    <IconArrowForwardUp size={17} />
                  </UnstyledButton>
                </Tooltip>
                <UnstyledButton className="ows-savebar-discard" onClick={draft.discard}>
                  {tc("discard")}
                </UnstyledButton>
                <UnstyledButton
                  className="ows-savebtn ows-saving"
                  data-busy={draft.saving || undefined}
                  data-done={done || undefined}
                  aria-busy={draft.saving || undefined}
                  aria-label={done ? tc("saved") : tc("save")}
                  onClick={() => {
                    if (!done && !draft.saving) void draft.save();
                  }}
                >
                  <Saving label={tc("save")} done={done} />
                </UnstyledButton>
              </span>
            </div>
            {draft.saveError && (
              <div className="ows-savebar-refused">{t("saveRefused", { reason: draft.saveError })}</div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** A name longer than this is cut */
const LONGEST = 60;

/** The name of the project at the top of its pages, on the axis of the window: a link to its overview, whose title it
    is. It goes from that title to here and back, letter by letter (nameFlight.ts). */
function ProjectName() {
  const t = useT(messages);
  const { caseId, draft, saved } = useDraft();
  const name = draft?.name ?? saved?.name;
  if (!name) return null;
  return (
    <a
      className="ows-project-name"
      href={href(`projects/${encodeURIComponent(caseId)}/overview`)}
      aria-label={t("back", { name })}
    >
      <Letters key={name} text={name.length > LONGEST ? `${name.slice(0, LONGEST - 1).trimEnd()}…` : name} />
    </a>
  );
}

/** At the foot of each page of a project: the page before, the page after. */
function StepLinks({ caseId, section }: { caseId: string; section: ProjectSection }) {
  const t = useT(messages);
  const ts = useT(sectionMessages);
  const at = PROJECT_SECTIONS.findIndex((s) => s.key === section);
  const link = (step: 1 | -1) => {
    const page = PROJECT_SECTIONS.at(at + step);
    if (at + step < 0 || !page || at + step >= PROJECT_SECTIONS.length) return <span />;
    return (
      <a
        className="ows-step-link"
        data-way={step > 0 ? "after" : "before"}
        href={href(`projects/${encodeURIComponent(caseId)}/${page.key}`)}
      >
        <GlyphArrowRight size={16} aria-hidden="true" />
        <span>
          <small>{t(step > 0 ? "after" : "before")}</small>
          {ts(`project.${page.key}`)}
        </span>
      </a>
    );
  };
  return (
    <nav className="ows-step-links">
      {link(-1)}
      {link(1)}
    </nav>
  );
}

/** Says that the application's server does not answer */
function Offline() {
  const tc = useT(common);
  const health = useHealth();
  if (!health.isError) return null;
  return (
    // over the scene of the projects page, which goes up to the top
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
  // While the menu is open, the page behind it is out of reach
  const [menu, setMenu] = useState(false);
  const known = (caseId ? PROJECT_SECTIONS : GLOBAL_SECTIONS).some(({ key }) => key === section);
  const [main, setMain] = useState<HTMLElement | null>(null);

  /** The content area: what moves when the page changes (pageChange.ts) */
  const page = <div id="ows-page-root">{children}</div>;

  return (
    <AppShell className="ows-shell" padding={0}>
      <a
        className="ows-skip-link"
        href="#ows-main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("ows-main")?.focus();
        }}
      >
        {t("skip")}
      </a>

      <Menu caseId={caseId} section={section} onOpenChange={setMenu} />

      <AppShell.Main ref={setMain} id="ows-main" tabIndex={-1} style={{ outline: "none" }} inert={menu}>
        <PageModelContext.Provider value={known ? section : null}>
          <div className="ows-canvas">
            <i className="ows-waiting" aria-hidden="true" />
            {/* The projects page has the scene in its own frame, whole */}
            {section !== "projects" && <PageScene />}
            <div data-section={section} className="ows-canvas-body">
              <Offline />
              {/* A project has its own draft; its name and what is around it stay from page to page */}
              {caseId ? (
                <CaseDraftProvider key={caseId} caseId={caseId}>
                  {/* The title of the overview is the name itself */}
                  {section !== "overview" && <ProjectName />}
                  {page}
                  <StepLinks caseId={caseId} section={section as ProjectSection} />
                  {main && createPortal(<SaveBar />, main)}
                  <LeaveWindow />
                </CaseDraftProvider>
              ) : (
                page
              )}
            </div>
          </div>
        </PageModelContext.Provider>
      </AppShell.Main>
    </AppShell>
  );
}
