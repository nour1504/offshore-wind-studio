/**
 * The Compute page: the calculation engine in one block (a ring, its state, its buttons, a line of
 * figures), then its folders and advanced settings, which are changed where they are shown, or the
 * steps of an installation under way. The page shows the engine of the default profile; the
 * software chooses where to install it (WSL on Windows, this computer on Linux).
 */
import { Button, Group, Loader, Textarea, TextInput } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";

import {
  type Installation,
  unfinishedInstallation,
  useEngineOutputs,
  useInstallationAction,
  useInstallations,
  useReinstallEngine,
  useRemoveEngine,
  useUpdateDataFolder,
  useVerifyEngine,
  useWslStatus,
} from "../api/engine";
import { keys, useProfiles, useSaveProfile, useVerifyProfile } from "../api/system";
import type { ComputeProfile, ProfileWithStatus } from "../api/types";
import { sectionMessages } from "../app/sections";
import { defineMessages, useT } from "../i18n";
import { common } from "../i18n/common";
import { FoldGroup, FoldItem } from "../ui/Fold";
import { GlyphCompute, GlyphStop } from "../ui/icons";
import { FieldLabel } from "../ui/Inputs";
import { Page, type PageAbout } from "../ui/Page";
import { PathInput } from "../ui/PathInput";
import { ErrorState, QueryView } from "../ui/States";
import { Window } from "../ui/Window";
import { EngineInstall, Note, type Target } from "./compute/EngineInstall";
import { ENGINE_GB, installedEngine, localProfile, normalize, oldDataFolder, removedEngine } from "./compute/profile";
import { INSTALL_STEPS, installFailure, installSteps } from "./compute/stage";
import { CopyPathButton } from "./settings/CopyPath";

/** The help of the page, opened from its emblem. */
const ABOUT: PageAbout = {
  fr: {
    text: "Le moteur de calcul (WRF et WPS), sur un PC Linux ou, sous Windows, dans une WSL : son installation, son état et ses dossiers.",
  },
  en: {
    text: "The calculation engine (WRF and WPS), on a Linux PC or, on Windows, in a WSL: its installation, its state and its folders.",
  },
};

const messages = defineMessages({
  en: {
    engine: "Calculation engine",
    states: {
      ready: "Installed",
      run: "Installing",
      stop: "Installation stopped",
      rem: "Engine removed",
      none: "No engine",
    },
    kept: "The calculations and the data are kept.",
    check: "Check",
    checking: "Checking…",
    reinstall: "Reinstall",
    remove: "Remove",
    removing: "Removing…",
    resume: "Resume",
    follow: "Follow",
    stop: "Stop",
    stopTitle: "Stop the installation",
    stopText: "It can resume where it stopped.",
    install: "Install",
    useExisting: "Use an existing engine",
    version: "Version",
    where: "Where",
    geography: "Geography",
    size: "Size",
    gb: "{n} GB",
    duration: "Duration",
    durationValue: "20 min to 2 h",
    geographies: {
      "mandatory-high": "High resolution",
      "mandatory-low": "Low resolution",
      existing: "Already on this PC",
    },
    inOrder: "Everything is in order",
    noProgram: "wrf.exe not found",
    outdated: "Older engine: reinstall it",
    folders: "Folders",
    advanced: "Advanced settings",
    paths: { wrf_dir: "WRF", wps_dir: "WPS", geog_dir: "Geography", input_dir: "Input data" },
    mpi: "MPI command",
    mpiHelp: "{ranks} = number of MPI processes. Examples: mpirun -np {ranks}, srun -n {ranks}.",
    env: "Commands before the run",
    envHelp: "Commands run before WPS and WRF (module load, source). Same environment as for compiling WRF.",
    notes: "Notes",
    nothing: "None",
    edit: "Edit",
    steps: "Steps",
    stepStopped: "Stopped",
    stepNames: {
      space: "Free space",
      libraries: "Libraries",
      sources: "WRF and WPS sources",
      geography: "Geography",
      tests: "Tests",
      patch: "WRF adaptation",
      wrf: "WRF compilation",
      wps: "WPS compilation",
      verify: "Verification",
    },
    oldData: "Inside the engine (before 0.6.2)",
    moveData: "Move to {folder}",
    log: "Log",
    errors: {
      running: "Engine running: resume after the end of the calculation",
      sources: "WRF sources changed by hand: reinstall the engine",
      space: "Disk full: free some space, then resume",
      network: "Download failed: check the network, then resume",
      blocked: "NCAR blocked: resume to send the file",
      corrupted: "Damaged download: resume to fetch it again",
      build: "Compilation failed: see the log",
      tools: "Tool missing on Linux: see the log",
      busy: "Another installation is running in this folder",
      taken: "Geography folder already there: resume and choose “Already on this PC”",
      memory: "Out of memory: close other programs, then resume",
      other: "Stopped on an error: see the log",
    },
    reinstallTitle: "Reinstall the engine",
    redone: "Redone",
    redoneValue: "WRF and WPS",
    redoneAll: "WRF, WPS and the libraries",
    keptLabel: "Kept",
    keptValue: "Libraries, geography, data and calculations",
    keptAll: "Geography, data and calculations",
    againValue: "15 min to 1 h",
    unusable: "The engine cannot be used in the meantime.",
    removeTitle: "Remove the engine",
    removeText: "The geography, the data and the calculations stay.",
  },
  fr: {
    engine: "Moteur de calcul",
    states: {
      ready: "Présent",
      run: "Installation en cours",
      stop: "Installation arrêtée",
      rem: "Moteur supprimé",
      none: "Aucun moteur",
    },
    kept: "Les calculs et les données sont gardés.",
    check: "Vérifier",
    checking: "Vérification…",
    reinstall: "Réinstaller",
    remove: "Supprimer",
    removing: "Suppression…",
    resume: "Reprendre",
    follow: "Suivre",
    stop: "Arrêter",
    stopTitle: "Arrêter l'installation",
    stopText: "Elle pourra reprendre là où elle s'est arrêtée.",
    install: "Installer",
    useExisting: "Utiliser un moteur existant",
    version: "Version",
    where: "Où",
    geography: "Géographie",
    size: "Taille",
    gb: "{n} Go",
    duration: "Durée",
    durationValue: "20 min à 2 h",
    geographies: {
      "mandatory-high": "Haute résolution",
      "mandatory-low": "Basse résolution",
      existing: "Déjà sur ce PC",
    },
    inOrder: "Tout est en ordre",
    noProgram: "wrf.exe introuvable",
    outdated: "Moteur ancien : le réinstaller",
    folders: "Dossiers",
    advanced: "Réglages avancés",
    paths: { wrf_dir: "WRF", wps_dir: "WPS", geog_dir: "Géographie", input_dir: "Données d'entrée" },
    mpi: "Commande MPI",
    mpiHelp: "{ranks} = nombre de processus MPI. Exemples : mpirun -np {ranks}, srun -n {ranks}.",
    env: "Commandes avant le calcul",
    envHelp:
      "Commandes lancées avant WPS et WRF (module load, source). Même environnement que pour la compilation de WRF.",
    notes: "Notes",
    nothing: "Aucune",
    edit: "Modifier",
    steps: "Étapes",
    stepStopped: "Arrêtée",
    stepNames: {
      space: "Espace libre",
      libraries: "Bibliothèques",
      sources: "Sources de WRF et WPS",
      geography: "Géographie",
      tests: "Tests",
      patch: "Adaptation de WRF",
      wrf: "Compilation de WRF",
      wps: "Compilation de WPS",
      verify: "Vérification",
    },
    oldData: "Dans le moteur (avant 0.6.2)",
    moveData: "Déplacer vers {folder}",
    log: "Journal",
    errors: {
      running: "Moteur en cours d'utilisation : reprendre après la fin du calcul",
      sources: "Sources de WRF modifiées à la main : réinstaller le moteur",
      space: "Disque plein : libérer de la place, puis reprendre",
      network: "Téléchargement raté : vérifier le réseau, puis reprendre",
      blocked: "NCAR bloqué : reprendre pour envoyer le fichier",
      corrupted: "Téléchargement abîmé : reprendre pour le refaire",
      build: "Compilation ratée : voir le journal",
      tools: "Outil manquant sur Linux : voir le journal",
      busy: "Une autre installation tourne dans ce dossier",
      taken: "Dossier de géographie déjà là : reprendre et choisir « Déjà sur ce PC »",
      memory: "Mémoire pleine : fermer d'autres logiciels, puis reprendre",
      other: "Arrêtée par une erreur : voir le journal",
    },
    reinstallTitle: "Réinstaller le moteur",
    redone: "Refait",
    redoneValue: "WRF et WPS",
    redoneAll: "WRF, WPS et les bibliothèques",
    keptLabel: "Gardé",
    keptValue: "Bibliothèques, géographie, données et calculs",
    keptAll: "Géographie, données et calculs",
    againValue: "15 min à 1 h",
    unusable: "Le moteur n'est pas utilisable pendant ce temps.",
    removeTitle: "Supprimer le moteur",
    removeText: "La géographie, les données et les calculs restent.",
  },
});

type Geography = keyof typeof messages.en.geographies;
const FOLDERS = ["wrf_dir", "wps_dir", "geog_dir", "input_dir"] as const;
const geographyOf = (id: string | undefined): Geography =>
  id === "mandatory-low" || id === "existing" ? id : "mandatory-high";

function EngineHome({ profiles, taken }: { profiles: ProfileWithStatus[]; taken: string[] }) {
  const t = useT(messages);
  const installations = useInstallations();
  const wsl = useWslStatus(true);
  const follow = useInstallationAction("follow");
  const cancel = useInstallationAction("cancel");
  const resume = useInstallationAction("resume");
  const reinstall = useReinstallEngine();
  const remove = useRemoveEngine();
  // The installation window: for a new engine, for one already there, or to resume an installation
  // that an error stopped (what stands in the way is said there)
  const [installing, setInstalling] = useState<{ existing?: boolean; resume?: Installation } | null>(null);
  const rows = (installations.data ?? []).filter((row) => localProfile(row.profile));
  // An installation that ends, or stops, changes the engine of its profile: the profiles are read again
  const client = useQueryClient();
  const states = rows.map((row) => `${row.id}:${row.state}`).join(" ");
  useEffect(() => {
    void client.invalidateQueries({ queryKey: keys.profiles });
  }, [client, states]);

  const active = rows.find(unfinishedInstallation);
  // The latest installation, when it stopped before its end
  const stopped = !active && (rows[0]?.state === "failed" || rows[0]?.state === "cancelled") ? rows[0] : undefined;
  const byDefault = (list: ProfileWithStatus[]) => list.find((p) => p.default) ?? list[0];
  // The engine the software installed, or one set by hand whose folders are all given
  const main =
    byDefault(profiles.filter(installedEngine)) ??
    byDefault(profiles.filter((p) => !installedEngine(p) && !removedEngine(p) && p.missing.length === 0));
  const gone = byDefault(profiles.filter(removedEngine));
  const state = active ? "run" : main ? "ready" : stopped ? "stop" : gone ? "rem" : "none";
  // The software chooses where the engine goes: WSL on Windows, this computer on Linux
  const target: Target | undefined = wsl.data ? (wsl.data.native ? "local" : "wsl") : undefined;
  const busy = reinstall.isPending || remove.isPending;
  const row = active ?? stopped;
  // Stopped within a few seconds: the installer ends its own programs first
  const stopping = Boolean(active) && cancel.variables === active?.id && (cancel.isPending || cancel.isSuccess);
  const place = (kind: string) => (kind === "wsl" ? "WSL" : "Linux");
  const whole = (geography: Geography) =>
    t("gb", { n: ENGINE_GB.programs + ENGINE_GB.libraries + ENGINE_GB[geography] });

  return (
    <>
      {state === "ready" && main ? (
        <Ready
          profile={main}
          busy={busy}
          removing={remove.isPending}
          onReinstall={() => reinstall.mutate(main.id)}
          onRemove={() => remove.mutate(main.id)}
        />
      ) : row ? (
        <EngineCard
          ring={
            <Ring kind={state === "run" ? "run" : "stop"} percent={installSteps(row.stage, row.progress).percent} />
          }
          state={t(`states.${state === "run" ? "run" : "stop"}`)}
          actions={
            state === "stop" ? (
              <Button
                loading={resume.isPending}
                onClick={() => (row.state === "cancelled" ? resume.mutate(row.id) : setInstalling({ resume: row }))}
              >
                {t("resume")}
              </Button>
            ) : (
              <>
                {!row.followed && (
                  <Button onClick={() => follow.mutate(row.id)} loading={follow.isPending}>
                    {t("follow")}
                  </Button>
                )}
                <Ask
                  title={t("stopTitle")}
                  confirm={t("stop")}
                  onConfirm={() => cancel.mutate(row.id)}
                  body={<p>{t("stopText")}</p>}
                >
                  {(open) => (
                    <Button
                      variant="default"
                      leftSection={<GlyphStop size={16} stroke={1.8} />}
                      loading={stopping}
                      onClick={open}
                    >
                      {t("stop")}
                    </Button>
                  )}
                </Ask>
              </>
            )
          }
          facts={[
            [t("where"), place(row.profile.kind)],
            [t("geography"), t(`geographies.${geographyOf(row.options.geography)}`)],
            // Compiled again where it is: nothing of this size is downloaded
            ...(row.options.fresh ? [] : [[t("size"), whole(geographyOf(row.options.geography))] as [string, string]]),
          ]}
          band={
            row.state === "failed" && (
              <div className="ows-engine-band">{t(`errors.${installFailure(row.error ?? "")}`)}</div>
            )
          }
        />
      ) : state === "rem" && gone ? (
        <EngineCard
          ring={<Ring kind="rem" />}
          state={t("states.rem")}
          sentence={t("kept")}
          actions={
            <Ask
              title={t("reinstallTitle")}
              confirm={t("reinstall")}
              onConfirm={() => reinstall.mutate(gone.id)}
              body={
                <Terms
                  rows={[
                    [t("redone"), t("redoneAll")],
                    [t("keptLabel"), t("keptAll")],
                    [t("duration"), t("durationValue")],
                  ]}
                />
              }
            >
              {(open) => (
                <Button onClick={open} loading={reinstall.isPending}>
                  {t("reinstall")}
                </Button>
              )}
            </Ask>
          }
        />
      ) : (
        <EngineCard
          ring={<Ring kind="none" />}
          state={t("states.none")}
          actions={
            <>
              <Button onClick={() => setInstalling({})}>{t("install")}</Button>
              <Button variant="default" onClick={() => setInstalling({ existing: true })}>
                {t("useExisting")}
              </Button>
            </>
          }
          facts={[
            [t("where"), target ? place(target) : "–"],
            [t("size"), whole("mandatory-high")],
            [t("duration"), t("durationValue")],
          ]}
        />
      )}
      {row && state !== "ready" && <Steps row={row} stopped={state === "stop"} />}
      {follow.error && <ErrorState error={follow.error} />}
      {cancel.error && <ErrorState error={cancel.error} />}
      {resume.error && <ErrorState error={resume.error} />}
      {reinstall.error && <ErrorState error={reinstall.error} />}
      {remove.error && <ErrorState error={remove.error} />}
      {installing && (installing.resume || target) && (
        <EngineInstall
          taken={taken}
          target={installing.resume?.profile.kind ?? target!}
          {...installing}
          onClose={() => setInstalling(null)}
        />
      )}
    </>
  );
}

/** The engine in place: check, reinstall, remove; then its folders and advanced settings. */
function Ready({
  profile,
  busy,
  removing,
  onReinstall,
  onRemove,
}: {
  profile: ProfileWithStatus;
  busy: boolean;
  removing: boolean;
  onReinstall: () => void;
  onRemove: () => void;
}) {
  const t = useT(messages);
  const ours = installedEngine(profile);
  const engineCheck = useVerifyEngine();
  const pathCheck = useVerifyProfile();
  const checking = engineCheck.isPending || pathCheck.isPending;
  // Ready is said of the engine as it is on its machine: not without its wrf.exe
  const outputs = useEngineOutputs(ours ? profile : undefined);
  const manifest = profile.engine_manifest ?? {};
  // What a check said holds for the engine it checked: not once that engine is removed or built again
  const built = `${profile.id} ${manifest.state ?? ""} ${manifest.created_at ?? ""}`;
  const { reset: resetEngine } = engineCheck;
  const { reset: resetPaths } = pathCheck;
  useEffect(() => {
    resetEngine();
    resetPaths();
  }, [resetEngine, resetPaths, built]);
  const check = () => (ours ? engineCheck.mutate(profile.id) : pathCheck.mutate(normalize(profile)));
  // A check by hand: every line fine, or the first that is not
  const failed = pathCheck.data ? pathCheck.data.checks.find((c) => c.status === "fail") : undefined;
  const result = engineCheck.data
    ? { ok: engineCheck.data.ok, text: engineCheck.data.error ?? "" }
    : pathCheck.data
      ? { ok: pathCheck.data.reachable && !failed, text: failed ? `${failed.label} : ${failed.detail}` : "" }
      : outputs.data?.tslist === "absent"
        ? { ok: false, text: t("noProgram") }
        : outputs.data?.tslist === "no"
          ? { ok: false, text: t("outdated") }
          : null;
  return (
    <>
      <EngineCard
        ring={<Ring kind="ready" checking={checking} />}
        state={t("states.ready")}
        actions={
          <>
            <Button
              onClick={check}
              aria-busy={checking}
              data-busy={checking || undefined}
              leftSection={checking ? <Loader size={15} color="white" /> : undefined}
              disabled={busy}
            >
              {checking ? t("checking") : t("check")}
            </Button>
            {ours && (
              <Ask
                title={t("reinstallTitle")}
                confirm={t("reinstall")}
                onConfirm={onReinstall}
                body={
                  <>
                    <Terms
                      rows={[
                        [t("redone"), t("redoneValue")],
                        [t("keptLabel"), t("keptValue")],
                        [t("duration"), t("againValue")],
                      ]}
                    />
                    <Note>{t("unusable")}</Note>
                  </>
                }
              >
                {(open) => (
                  <Button variant="default" onClick={open} disabled={busy || checking}>
                    {t("reinstall")}
                  </Button>
                )}
              </Ask>
            )}
            {ours && (
              <Ask
                title={t("removeTitle")}
                confirm={t("remove")}
                color="red"
                onConfirm={onRemove}
                body={<p>{t("removeText")}</p>}
              >
                {(open) => (
                  <Button variant="subtle" color="red" onClick={open} disabled={busy || checking}>
                    {removing ? t("removing") : t("remove")}
                  </Button>
                )}
              </Ask>
            )}
          </>
        }
        facts={
          ours
            ? [
                [t("version"), `WRF ${manifest.wrf_version} · WPS ${manifest.wps_version}`],
                [t("geography"), t(`geographies.${geographyOf(manifest.geography?.id)}`)],
              ]
            : undefined
        }
        band={
          result && (
            <div className="ows-engine-band" data-ok={result.ok || undefined} key={result.text}>
              {result.ok && <IconTick />}
              {result.ok ? t("inOrder") : result.text}
            </div>
          )
        }
      />
      <FoldGroup multiple>
        <Folders profile={profile} />
        <Advanced profile={profile} />
      </FoldGroup>
    </>
  );
}

/** A short question before an action on the engine, with the look of the installation window. */
function Ask({
  title,
  body,
  confirm,
  color,
  onConfirm,
  children,
}: {
  title: string;
  body: ReactNode;
  confirm: string;
  color?: string;
  onConfirm: () => void;
  children: (open: () => void) => ReactNode;
}) {
  const t = useT(common);
  const [opened, { open, close }] = useDisclosure(false);
  return (
    <>
      {children(open)}
      <Window opened={opened} centered onClose={close} title={title} size={500} className="ows-engine-window">
        <div className="ows-engine-window-body">{body}</div>
        <div className="ows-window-foot">
          <Button variant="default" onClick={close}>
            {t("cancel")}
          </Button>
          <Button
            color={color}
            onClick={() => {
              onConfirm();
              close();
            }}
            data-autofocus
          >
            {confirm}
          </Button>
        </div>
      </Window>
    </>
  );
}

/** What an action does, in short lines: a word, then what it stands for. */
function Terms({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="ows-engine-terms">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The top block: a ring, the state as a title, the buttons on the right, a line of figures below. */
function EngineCard({
  ring,
  state,
  sentence,
  actions,
  facts,
  band,
}: {
  ring: ReactNode;
  state: string;
  sentence?: string;
  actions?: ReactNode;
  facts?: [string, string][];
  band?: ReactNode;
}) {
  const t = useT(messages);
  return (
    <section className="ows-engine" data-solo={!facts || undefined}>
      <div className="ows-engine-top">
        {ring}
        <div className="ows-engine-id">
          <div className="ows-engine-kicker">{t("engine")}</div>
          <h2 className="ows-engine-state" key={state}>
            {state}
          </h2>
          {sentence && <p className="ows-engine-sentence">{sentence}</p>}
        </div>
        {actions && (
          <Group gap={8} wrap="nowrap" className="ows-engine-actions">
            {actions}
          </Group>
        )}
      </div>
      {facts && (
        <div className="ows-engine-facts" style={{ ["--n" as string]: facts.length }}>
          {facts.map(([label, value]) => (
            <div key={label} className="ows-engine-fact">
              <div className="ows-engine-fact-label">{label}</div>
              <div className="ows-engine-fact-value">{value}</div>
            </div>
          ))}
        </div>
      )}
      {band}
    </section>
  );
}

const ARC = 2 * Math.PI * 40;

/** The ring of the engine: full with a tick, filling with a bead, stopped, empty or dotted. */
function Ring({
  kind,
  percent = 0,
  checking = false,
}: {
  kind: "ready" | "run" | "stop" | "rem" | "none";
  percent?: number;
  checking?: boolean;
}) {
  const share = kind === "ready" ? 1 : kind === "run" || kind === "stop" ? percent / 100 : 0;
  return (
    <div className="ows-ring" data-kind={kind} data-checking={checking || undefined}>
      <svg width="96" height="96" viewBox="0 0 96 96" aria-hidden="true">
        <circle className="ows-ring-track" cx="48" cy="48" r="40" fill="none" strokeWidth="7" />
        <circle
          className="ows-ring-arc"
          cx="48"
          cy="48"
          r="40"
          fill="none"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={ARC}
          style={{ strokeDashoffset: ARC * (1 - share), opacity: share > 0 ? 1 : 0 }}
        />
        {kind === "run" && (
          <g className="ows-ring-bead" style={{ transform: `rotate(${share * 360}deg)` }}>
            <circle className="ows-ring-halo" cx="88" cy="48" r="9" fill="currentColor" opacity=".22" />
            <circle cx="88" cy="48" r="5" fill="currentColor" />
          </g>
        )}
      </svg>
      <div className="ows-ring-centre">
        {kind === "ready" ? (
          <IconTick size={34} />
        ) : kind === "run" ? (
          <span className="ows-num">{percent} %</span>
        ) : kind === "stop" ? (
          <svg
            aria-hidden="true"
            width="30"
            height="30"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          >
            <path d="M9.5 7v10M14.5 7v10" />
          </svg>
        ) : kind === "none" ? (
          <svg
            aria-hidden="true"
            width="30"
            height="30"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M12 6v12M6 12h12" />
          </svg>
        ) : (
          <GlyphCompute size={30} />
        )}
      </div>
    </div>
  );
}

function IconTick({ size = 20 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 12.5l4.2 4.2L19 7" />
    </svg>
  );
}

/** The steps of an installation under way, or stopped: done, the one at work with its share, to come.
 * One stopped by an error shows the end of its log too. */
function Steps({ row, stopped }: { row: Installation; stopped: boolean }) {
  const t = useT(messages);
  const { at, share } = installSteps(row.stage, row.progress);
  return (
    <FoldGroup multiple defaultValue={["steps"]}>
      <FoldItem value="steps" title={t("steps")} summary={`${at} / ${INSTALL_STEPS.length}`}>
        <div className="ows-engine-steps">
          {INSTALL_STEPS.map((step, k) => {
            const status = k < at ? "done" : k === at ? (stopped ? "stop" : "now") : "todo";
            return (
              <div key={step} className="ows-engine-step" data-status={status}>
                <span className="ows-engine-step-dot">
                  {status === "done" ? (
                    <IconTick size={15} />
                  ) : status === "stop" ? (
                    <svg
                      aria-hidden="true"
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                    >
                      <path d="M9.5 7v10M14.5 7v10" />
                    </svg>
                  ) : null}
                </span>
                <span className="ows-engine-step-name">{t(`stepNames.${step}`)}</span>
                <span className="ows-engine-step-share ows-num">
                  {status === "stop"
                    ? t("stepStopped")
                    : status === "now" && share
                      ? `${Math.round(share * 100)} %`
                      : ""}
                </span>
              </div>
            );
          })}
        </div>
      </FoldItem>
      {row.state === "failed" && row.error && (
        <FoldItem value="log" title={t("log")}>
          <pre className="ows-engine-log">
            <span>{row.error.trim()}</span>
          </pre>
        </FoldItem>
      )}
    </FoldGroup>
  );
}

/** A fold whose rows are changed where they are shown: Edit, then Cancel or Save at the bottom. */
function EditableFold({
  value,
  title,
  profile,
  rows,
  fields,
}: {
  value: string;
  title: string;
  profile: ProfileWithStatus;
  rows: ReactNode;
  fields: (draft: ComputeProfile, change: (edit: (p: ComputeProfile) => void) => void) => ReactNode;
}) {
  const t = useT(messages);
  const tc = useT(common);
  const save = useSaveProfile();
  const [draft, setDraft] = useState<ComputeProfile | null>(null);
  const change = (edit: (p: ComputeProfile) => void) =>
    setDraft((current) => {
      const next = structuredClone(current ?? profile);
      edit(next);
      return next;
    });
  const close = () => {
    setDraft(null);
    save.reset();
  };
  return (
    <FoldItem value={value} title={title}>
      {draft ? (
        <div className="ows-engine-form">
          {fields(draft, change)}
          {save.error && <ErrorState error={save.error} />}
          <div className="ows-engine-foot">
            <Button variant="default" onClick={close}>
              {tc("cancel")}
            </Button>
            <Button loading={save.isPending} onClick={() => save.mutate(normalize(draft), { onSuccess: close })}>
              {tc("save")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {rows}
          <div className="ows-engine-foot">
            <Button variant="default" onClick={() => setDraft(structuredClone(profile))}>
              {t("edit")}
            </Button>
          </div>
        </>
      )}
    </FoldItem>
  );
}

function Row({ label, children, tool }: { label: string; children: ReactNode; tool?: ReactNode }) {
  return (
    <div className="ows-engine-row">
      <span className="ows-engine-row-label">{label}</span>
      <span className="ows-engine-row-value">{children}</span>
      <span className="ows-engine-row-tool">{tool}</span>
    </div>
  );
}

/** WRF, WPS, the geography and the input data: a path each, to copy. */
function Folders({ profile }: { profile: ProfileWithStatus }) {
  const t = useT(messages);
  const moveData = useUpdateDataFolder();
  const newData = oldDataFolder(profile);
  return (
    <EditableFold
      value="folders"
      title={t("folders")}
      profile={profile}
      rows={
        <>
          {FOLDERS.map((field) => {
            const path = profile.install[field];
            return (
              <Row key={field} label={t(`paths.${field}`)} tool={path ? <CopyPathButton path={path} /> : null}>
                {field === "input_dir" && newData ? (
                  <span className="ows-engine-old">
                    <span>{t("oldData")}</span>
                    <Button
                      size="compact-sm"
                      variant="default"
                      onClick={() => moveData.mutate(profile.id)}
                      loading={moveData.isPending}
                    >
                      {t("moveData", { folder: newData })}
                    </Button>
                  </span>
                ) : (
                  <span className="ows-engine-path" title={path}>
                    {path || "–"}
                  </span>
                )}
              </Row>
            );
          })}
          {moveData.error && <ErrorState error={moveData.error} />}
        </>
      }
      fields={(draft, change) =>
        FOLDERS.map((field) => (
          <PathInput
            key={field}
            label={t(`paths.${field}`)}
            value={draft.install[field]}
            placeholder="/…"
            machine="engine"
            profile={profile.id}
            expect={
              field === "wrf_dir" ? "wrf" : field === "wps_dir" ? "wps" : field === "geog_dir" ? "geog" : undefined
            }
            marks={FOLDERS.filter((other) => other !== field)
              .map((other) => draft.install[other])
              .filter(Boolean)}
            onChange={(value) =>
              change((p) => {
                p.install[field] = value;
              })
            }
          />
        ))
      }
    />
  );
}

/** The MPI command, the commands run before the calculation, notes. */
function Advanced({ profile }: { profile: ProfileWithStatus }) {
  const t = useT(messages);
  const none = <span className="ows-engine-none">{t("nothing")}</span>;
  return (
    <EditableFold
      value="advanced"
      title={t("advanced")}
      profile={profile}
      rows={
        <>
          <Row label={t("mpi")}>
            <span className="ows-engine-path">{profile.resources.mpi_command}</span>
          </Row>
          <Row label={t("env")}>
            {profile.install.env_setup.trim() ? (
              <span className="ows-engine-path ows-engine-lines">{profile.install.env_setup}</span>
            ) : (
              none
            )}
          </Row>
          <Row label={t("notes")}>
            {profile.notes.trim() ? <span className="ows-engine-lines">{profile.notes}</span> : none}
          </Row>
        </>
      }
      fields={(draft, change) => (
        <>
          <TextInput
            label={<FieldLabel label={t("mpi")} info={t("mpiHelp")} />}
            className="ows-code-field"
            value={draft.resources.mpi_command}
            onChange={(e) => {
              const value = e.currentTarget.value;
              change((p) => {
                p.resources.mpi_command = value;
              });
            }}
          />
          <Textarea
            label={<FieldLabel label={t("env")} info={t("envHelp")} />}
            placeholder="module load …"
            minRows={3}
            autosize
            className="ows-code-field"
            value={draft.install.env_setup}
            onChange={(e) => {
              const value = e.currentTarget.value;
              change((p) => {
                p.install.env_setup = value;
              });
            }}
          />
          <Textarea
            label={t("notes")}
            minRows={2}
            autosize
            value={draft.notes}
            onChange={(e) => {
              const value = e.currentTarget.value;
              change((p) => {
                p.notes = value;
              });
            }}
          />
        </>
      )}
    />
  );
}

/** The Compute page: the engine of the default profile, its folders and advanced settings. */
export default function ComputePage() {
  const ts = useT(sectionMessages);
  const profiles = useProfiles();
  return (
    <Page title={ts("global.compute")} about={ABOUT}>
      <QueryView query={profiles}>
        {(data) => <EngineHome profiles={data.profiles.filter(localProfile)} taken={data.profiles.map((p) => p.id)} />}
      </QueryView>
    </Page>
  );
}
