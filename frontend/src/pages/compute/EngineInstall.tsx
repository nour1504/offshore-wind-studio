/**
 * The window that installs the engine (WRF/WPS): where it goes (this Linux, or a dedicated WSL on
 * Windows), the geography (NCAR high or low resolution, or a WPS_GEOG already there), what will be
 * installed with its size. The target is checked in the background: only what stands in the way is
 * shown. Nothing touches the machine before Install; the Compute page then shows the installation.
 * NCAR blocked (proxy 403): its archive can be sent from here. An installation stopped by an error
 * is resumed from here too, where its geography can be chosen again.
 */
import { Button, FileButton, Loader, Progress, UnstyledButton } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { IconAlertTriangle } from "@tabler/icons-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { get } from "../../api/client";
import {
  engineApi,
  type EngineCatalog,
  engineKeys,
  type Installation,
  type InstallRequest,
  type Preflight,
  uploadGeography,
  useEngineCatalog,
  useFoundGeography,
  useGeographyUploads,
  useInstallEngine,
  usePrepareWsl,
  useResumeEngine,
  useWslStatus,
} from "../../api/engine";
import { useJob } from "../../api/system";
import { defineMessages, useFormat, useT } from "../../i18n";
import { common } from "../../i18n/common";
import { FolderExplorer } from "../../ui/FolderExplorer";
import { GlyphCheck, GlyphFolder, GlyphInfo } from "../../ui/icons";
import { PathInput } from "../../ui/PathInput";
import { ErrorState, LoadingState } from "../../ui/States";
import { Window } from "../../ui/Window";
import { blankProfile, ENGINE_GB, validInstallRoot } from "./profile";

export type Target = "wsl" | "local";
type Geography = InstallRequest["geography"];

const messages = defineMessages({
  en: {
    title: "Install the engine",
    titleResume: "Resume the installation",
    where: "Where",
    change: "Change",
    wslNote: "The WSL is created the first time. It is not always allowed on a work PC.",
    geography: "Geography",
    geographies: {
      "mandatory-high": "High resolution",
      "mandatory-low": "Low resolution",
      existing: "Already on this PC",
    },
    gb: "{n} GB",
    found: "Found · 0 GB",
    noFolder: "No folder chosen",
    choose: "Choose",
    content: "What will be installed",
    programs: "WRF {wrf} and WPS {wps}",
    libraries: "Libraries",
    there: "Already there",
    unit: "GB",
    profiles: { wsl: "Windows · dedicated WSL", local: "Linux · local installation" },
    duration: "20 min to 2 h",
    durationAgain: "15 min to 1 h",
    install: "Install",
    use: "Use",
    resume: "Resume",
    preparing: "Preparing the WSL",
    checking: "Checking",
    folderStates: {
      ready: "Engine already there: kept as it is.",
      outdated: "Engine already there: WRF is compiled again.",
      partial: "Earlier installation: it goes on from where it stopped.",
    },
    problems: {
      root: "Absolute Linux folder, no spaces.",
      foreign: "This folder is used by something else.",
      busy: "An installation is already running in this folder.",
      space: "Free space: {free} GB. {need} GB are needed.",
      offline: "No internet connection.",
      blocked: "Access blocked: {hosts}.",
      tools: "Missing on this PC: {tools}.",
      system: "A Linux x86_64 PC is needed.",
      restart: "Restart Windows, then open this window again.",
    },
    send: "Send the file",
  },
  fr: {
    title: "Installer le moteur",
    titleResume: "Reprendre l'installation",
    where: "Où",
    change: "Changer",
    wslNote: "La WSL est créée la première fois. Elle n'est pas toujours permise sur un PC de travail.",
    geography: "Géographie",
    geographies: {
      "mandatory-high": "Haute résolution",
      "mandatory-low": "Basse résolution",
      existing: "Déjà sur ce PC",
    },
    gb: "{n} Go",
    found: "Trouvée · 0 Go",
    noFolder: "Aucun dossier choisi",
    choose: "Choisir",
    content: "Ce qui sera installé",
    programs: "WRF {wrf} et WPS {wps}",
    libraries: "Bibliothèques",
    there: "Déjà là",
    unit: "Go",
    profiles: { wsl: "Windows · WSL dédié", local: "Linux · installation locale" },
    duration: "20 min à 2 h",
    durationAgain: "15 min à 1 h",
    install: "Installer",
    use: "Utiliser",
    resume: "Reprendre",
    preparing: "Préparation de la WSL",
    checking: "Vérification",
    folderStates: {
      ready: "Moteur déjà là : gardé tel quel.",
      outdated: "Moteur déjà là : WRF est recompilé.",
      partial: "Installation précédente : elle reprend où elle s'était arrêtée.",
    },
    problems: {
      root: "Dossier Linux absolu, sans espaces.",
      foreign: "Ce dossier sert déjà à autre chose.",
      busy: "Une installation tourne déjà dans ce dossier.",
      space: "Espace libre : {free} Go. Il en faut {need} Go.",
      offline: "Pas de connexion à internet.",
      blocked: "Accès bloqué : {hosts}.",
      tools: "Il manque sur ce PC : {tools}.",
      system: "Il faut un PC Linux x86_64.",
      restart: "Redémarrer Windows, puis rouvrir cette fenêtre.",
    },
    send: "Envoyer le fichier",
  },
});

const GEOGRAPHIES: Geography[] = ["mandatory-high", "mandatory-low", "existing"];

/** A folder of Windows as the WSL sees it: D:\Maps\WPS_GEOG is /mnt/d/Maps/WPS_GEOG. */
function fromWsl(path: string): string {
  const drive = /^([A-Za-z]):[\\/]?(.*)$/.exec(path);
  return drive ? `/mnt/${drive[1].toLowerCase()}/${drive[2].replace(/\\/g, "/")}`.replace(/\/$/, "") : path;
}

const host = (url: string) =>
  url.includes("ucar") ? "NCAR" : url.includes("anaconda") ? "conda" : url.includes("github") ? "GitHub" : url;

export function EngineInstall({
  taken,
  target,
  resume,
  existing = false,
  onClose,
}: {
  taken: string[];
  target: Target;
  /** The installation to resume, stopped by an error */
  resume?: Installation;
  /** An engine is already there: its folder is asked first */
  existing?: boolean;
  onClose: () => void;
}) {
  const t = useT(messages);
  const catalog = useEngineCatalog();
  const [busy, setBusy] = useState(false);
  return (
    <Window
      opened
      centered
      onClose={() => {
        if (!busy) onClose();
      }}
      title={t(resume ? "titleResume" : "title")}
      size={640}
      className="ows-engine-window"
    >
      {catalog.data ? (
        <Form
          catalog={catalog.data}
          taken={taken}
          target={target}
          resume={resume}
          existing={existing}
          onBusy={setBusy}
          onClose={onClose}
        />
      ) : (
        <div className="ows-engine-window-body">
          {catalog.error ? <ErrorState error={catalog.error} /> : <LoadingState rows={6} />}
        </div>
      )}
    </Window>
  );
}

function Form({
  catalog,
  taken,
  target,
  resume,
  existing,
  onBusy,
  onClose,
}: {
  catalog: EngineCatalog;
  taken: string[];
  target: Target;
  resume?: Installation;
  existing: boolean;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const t = useT(messages);
  const tc = useT(common);
  const f = useFormat();
  const client = useQueryClient();
  const isWsl = target === "wsl";
  const wsl = useWslStatus(true);
  const targetExists = isWsl ? Boolean(wsl.data?.managed_exists && wsl.data.ready) : true;

  const [root, setRoot] = useState(resume?.root ?? (isWsl ? "" : catalog.native_root));
  const [changing, setChanging] = useState(existing && !isWsl);
  const [geography, setGeography] = useState<Geography>(resume?.options.geography ?? "mandatory-high");
  const [geogPath, setGeogPath] = useState(resume?.options.geog_path ?? "");
  const [exploring, setExploring] = useState(false);

  // A geography already there is chosen at first, the high resolution before the low one: nothing
  // to download
  const search = useFoundGeography(target, targetExists);
  const found = useMemo(
    () =>
      [...(search.data ?? [])].sort(
        (a, b) => Number(b.resolutions.includes("default")) - Number(a.resolutions.includes("default")),
      )[0],
    [search.data],
  );
  const touched = useRef(Boolean(resume));
  useEffect(() => {
    if (!found || touched.current) return;
    setGeography("existing");
    setGeogPath(found.path);
  }, [found]);
  const choose = (next: Geography) => {
    touched.current = true;
    setGeography(next);
    if (next === "existing" && !geogPath && found) setGeogPath(found.path);
  };

  // A stopped reinstallation is checked as what it is: WRF and WPS compiled again where they are
  const again = Boolean(resume?.options.fresh);
  const body = useMemo<InstallRequest>(() => {
    const there = geography === "existing";
    return {
      profile: blankProfile(target, t(`profiles.${target}`), taken),
      root: root.trim(),
      jobs: 4,
      dependency_mode: "managed",
      geography,
      geog_path: there ? geogPath.trim() : "",
      extras: there ? [] : (resume?.options.extras ?? []),
      ...(again ? { fresh: true } : {}),
    };
  }, [target, taken, root, geography, geogPath, resume, again, t]);
  const rootValid = isWsl || validInstallRoot(root);
  const valid = rootValid && (geography !== "existing" || geogPath.trim().startsWith("/"));

  // The target is checked again after each change, once it exists
  const uploads = useGeographyUploads();
  const [checked] = useDebouncedValue(body, 600);
  const checkKey = ["engine-preflight", checked, uploads.data];
  const preflight = useQuery({
    queryKey: checkKey,
    queryFn: () => engineApi.preflight(checked),
    enabled: targetExists && valid,
    retry: false,
    staleTime: 60_000,
  });
  const result = valid && targetExists ? preflight.data : undefined;

  // After the click: the WSL prepared (once), the target checked, the installation started
  const [phase, setPhase] = useState<"choose" | "prepare" | "check">("choose");
  const [failed, setFailed] = useState("");
  const prepare = usePrepareWsl();
  const prepareJob = useJob<{ state: string }>(prepare.data?.job_id ?? null);
  const install = useInstallEngine();
  const resumed = useResumeEngine();
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => onBusy(phase === "check"), [onBusy, phase]);

  const launch = async () => {
    setPhase("check");
    try {
      const said = await engineApi.preflight(body);
      client.setQueryData(checkKey, said);
      if (!alive.current) return;
      if (!said.ready) return setPhase("choose");
      const order = { ...body, jobs: Math.max(1, Math.min(said.suggested_jobs || 4, 8)) };
      const { job_id } = resume
        ? await resumed.mutateAsync({
            id: resume.id,
            changes: { geography: order.geography, geog_path: order.geog_path, extras: order.extras },
          })
        : await install.mutateAsync(order);
      // The page shows the installation from here on; one refused at once says why
      const job = await get<{ state: string; error: string | null }>(`/api/jobs/${job_id}`);
      if (job.state === "failed") throw new Error(job.error ?? "");
      onClose();
    } catch (error) {
      setFailed((error as Error).message);
      setPhase("choose");
    }
  };
  const go = () => {
    setFailed("");
    if (targetExists) return void launch();
    setPhase("prepare");
    prepare.mutate(catalog.local_folder, {
      onError: (error) => {
        setFailed(error.message);
        setPhase("choose");
      },
    });
  };
  // The WSL ready: the check and the installation follow on their own
  const prepared = prepareJob.data?.state === "succeeded" ? prepareJob.data.result?.state : null;
  useEffect(() => {
    if (phase !== "prepare") return;
    if (prepared === "ready") {
      void client.invalidateQueries({ queryKey: engineKeys.wsl });
      void launch();
    } else if (prepared || prepareJob.data?.state === "failed") {
      setFailed(prepared === "needs_restart" ? t("problems.restart") : (prepareJob.data?.error ?? ""));
      setPhase("choose");
    }
  }, [prepared, prepareJob.data?.state, phase]);

  // What is left to install, with its size: nothing for what the folder already holds
  const present = new Set(result?.present);
  const built = present.has("WRF/.ows-built") && present.has("WPS/.ows-built");
  const kept = built && present.has("WRF/tslist-outputs") && !again;
  const sizes = {
    programs: again ? ENGINE_GB.again : built ? 0 : ENGINE_GB.programs,
    libraries: present.has("runtime/.ows-ready") ? 0 : ENGINE_GB.libraries,
    geography: present.has(`geography/${geography}/.ows-geog-ready`) ? 0 : ENGINE_GB[geography],
  };
  const total = sizes.programs + sizes.libraries + sizes.geography;
  const size = (n: number) => (n ? t("gb", { n }) : t("there"));
  const ours = result?.checks.find((c) => c.key === "folder")?.detail === "ours";

  const problems = [...(rootValid ? [] : [{ text: t("problems.root"), ncar: false }]), ...standing(result)];
  function standing(said: Preflight | undefined): { text: string; ncar: boolean }[] {
    const out: { text: string; ncar: boolean }[] = [];
    const bad = (key: string) => said?.checks.find((c) => c.key === key && c.status === "fail")?.detail;
    const folder = bad("folder");
    if (folder) out.push({ text: t(folder === "busy" ? "problems.busy" : "problems.foreign"), ncar: false });
    const space = bad("space");
    if (space) {
      const [free, need] = space.split("/").map(Number);
      out.push({
        text: t("problems.space", {
          free: f.number(Math.floor(free / 1e9), 0),
          need: f.number(Math.ceil(need / 1e9), 0),
        }),
        ncar: false,
      });
    }
    // "github.com 000 www2.mmm.ucar.edu 403": the addresses the target cannot reach, with the
    // answer of each ("000" without any)
    const words = (bad("network") ?? "").split(" ").filter(Boolean);
    const closed = words.flatMap((word, k) => (k % 2 ? [] : [{ name: host(word), code: words[k + 1] ?? "000" }]));
    if (closed.length) {
      const offline = closed.every((one) => one.code === "000") && (said?.blocked?.length ?? 0) >= 3;
      out.push({
        text: offline
          ? t("problems.offline")
          : t("problems.blocked", {
              hosts: closed.map((one) => (one.code === "000" ? one.name : `${one.name} (${one.code})`)).join(", "),
            }),
        ncar: !offline && geography !== "existing" && closed.some((one) => one.name === "NCAR"),
      });
    }
    if (bad("system")) out.push({ text: t("problems.system"), ncar: false });
    const missing = [bad("tools"), bad("python") && "Python 3.6"].filter(Boolean).join(" ");
    if (missing) out.push({ text: t("problems.tools", { tools: missing }), ncar: false });
    return out;
  }
  const error = failed || (valid && preflight.error ? preflight.error.message : "");
  const working = phase !== "choose";

  return (
    <>
      <div className="ows-engine-window-body" inert={working}>
        <Section label={t("where")}>
          <div className="ows-engine-where">
            <span className="ows-engine-os">{isWsl ? "WSL" : "Linux"}</span>
            {!isWsl &&
              (changing ? (
                <PathInput
                  className="ows-engine-root"
                  aria-label={t("where")}
                  value={root}
                  onChange={setRoot}
                  machine="here"
                  data-autofocus={existing || undefined}
                />
              ) : (
                <>
                  <span className="ows-engine-root ows-engine-path" title={root}>
                    {root}
                  </span>
                  {!resume && (
                    <Button size="sm" variant="default" onClick={() => setChanging(true)}>
                      {t("change")}
                    </Button>
                  )}
                </>
              ))}
          </div>
          {isWsl && wsl.data && !wsl.data.managed_exists && <Note>{t("wslNote")}</Note>}
          {ours && !resume && (
            <Note>{t(!built ? "folderStates.partial" : kept ? "folderStates.ready" : "folderStates.outdated")}</Note>
          )}
        </Section>

        <Section label={t("geography")}>
          <div className="ows-engine-choices" role="radiogroup" aria-label={t("geography")}>
            {GEOGRAPHIES.map((one) => (
              <UnstyledButton
                key={one}
                className="ows-engine-choice"
                role="radio"
                aria-checked={geography === one}
                onClick={() => choose(one)}
              >
                <b>{t(`geographies.${one}`)}</b>
                <span data-found={(one === "existing" && Boolean(found)) || undefined}>
                  {one === "existing" && found ? t("found") : t("gb", { n: ENGINE_GB[one] })}
                </span>
                <i>{geography === one && <GlyphCheck size={13} stroke={2.6} aria-hidden />}</i>
              </UnstyledButton>
            ))}
          </div>
          {geography === "existing" && (
            <div className="ows-engine-where">
              <span className="ows-engine-box" data-empty={!geogPath || undefined} title={geogPath}>
                {geogPath || t("noFolder")}
              </span>
              <Button
                size="sm"
                variant="default"
                leftSection={<GlyphFolder size={16} stroke={1.8} />}
                onClick={() => setExploring(true)}
              >
                {t("choose")}
              </Button>
            </div>
          )}
        </Section>

        <Section label={t("content")}>
          <div className="ows-engine-list">
            <div>
              <span>{t("programs", { wrf: catalog.wrf.version, wps: catalog.wps.version })}</span>
              <span>{size(sizes.programs)}</span>
            </div>
            <div>
              <span>{t("libraries")}</span>
              <span>{size(sizes.libraries)}</span>
            </div>
            <div>
              <span>{t("geography")}</span>
              <span>{geography === "existing" ? t("gb", { n: 0 }) : size(sizes.geography)}</span>
            </div>
          </div>
        </Section>

        {problems.map((one) => (
          <Problem key={one.text} text={one.text}>
            {one.ncar && <SendArchive geography={geography} />}
          </Problem>
        ))}
        {error && <Problem text={error} />}
      </div>
      <div className="ows-window-foot">
        <div className="ows-window-figures" aria-live="polite">
          {working ? (
            <span className="ows-engine-working">
              <Loader size={16} />
              {t(phase === "prepare" ? "preparing" : "checking")}
            </span>
          ) : (
            <>
              <span>
                <b>{total}</b>
                {t("unit")}
              </span>
              {!kept && (
                <span>
                  <b>{t(again ? "durationAgain" : "duration")}</b>
                </span>
              )}
            </>
          )}
        </div>
        <Button variant="default" onClick={onClose} disabled={phase === "check"}>
          {tc("cancel")}
        </Button>
        <Button
          onClick={go}
          disabled={working || !valid || problems.length > 0 || wsl.isLoading || preflight.isFetching}
        >
          {t(resume ? "resume" : kept ? "use" : "install")}
        </Button>
      </div>
      <FolderExplorer
        opened={exploring}
        onClose={() => setExploring(false)}
        machine={isWsl && targetExists ? "engine" : "here"}
        value={targetExists ? geogPath : ""}
        expect="geog"
        onChoose={(path) => {
          touched.current = true;
          setGeogPath(isWsl ? fromWsl(path) : path);
        }}
      />
    </>
  );
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="ows-engine-section">
      <span className="mantine-InputWrapper-label">{label}</span>
      {children}
    </section>
  );
}

/** A fact to know before the click: grey, with its icon. */
export function Note({ children }: { children: ReactNode }) {
  return (
    <div className="ows-engine-note">
      <GlyphInfo size={18} stroke={1.7} aria-hidden />
      <span>{children}</span>
    </div>
  );
}

/** What stands in the way, on one line, with what solves it when there is something to do here. */
function Problem({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="ows-engine-problem" role="alert">
      <IconAlertTriangle size={18} stroke={1.8} aria-hidden />
      <span>{text}</span>
      {children}
    </div>
  );
}

/** The NCAR archive sent from this computer, when the target cannot download it. */
function SendArchive({ geography }: { geography: Geography }) {
  const t = useT(messages);
  const client = useQueryClient();
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const send = async (file: File | null) => {
    if (!file) return;
    setError("");
    setProgress(0);
    try {
      await uploadGeography(geography, file, setProgress);
      await client.invalidateQueries({ queryKey: engineKeys.geographyUploads });
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setProgress(null);
    }
  };
  return (
    <>
      {error && <span>{error}</span>}
      {progress === null ? (
        <FileButton accept=".gz,.tar.gz,application/gzip" onChange={(file) => void send(file)}>
          {(props) => (
            <Button {...props} size="sm" variant="default">
              {t("send")}
            </Button>
          )}
        </FileButton>
      ) : (
        <Progress value={progress * 100} w={140} size="sm" />
      )}
    </>
  );
}
