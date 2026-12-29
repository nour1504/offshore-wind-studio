import { Alert, Anchor, Button, Checkbox, Code, Group, Progress, Select, SimpleGrid, Stack, Text } from "@mantine/core";
import { IconFileText } from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type PointerEvent, useEffect, useRef, useState } from "react";

import { get, post } from "../../api/client";
import { useRunHistory } from "../../api/results";
import { useLoadedDraft } from "../../app/CaseDraft";
import { sectionMessages } from "../../app/sections";
import { defineMessages, useFormat, useLang, useT } from "../../i18n";
import { common } from "../../i18n/common";
import { ChoiceBar } from "../../ui/ChoiceBar";
import { Fold } from "../../ui/Fold";
import { GlyphDownload, GlyphStop } from "../../ui/icons";
import { NumberField } from "../../ui/Inputs";
import { Page, type PageAbout } from "../../ui/Page";
import { EmptyState, ErrorState, LoadingState } from "../../ui/States";
import { domainName } from "./domains/grid";
import { ImportOutputs } from "./results/ImportOutputs";

/** The help of the page, opened from its emblem: plain text, then what it writes. */
const ABOUT: PageAbout = {
  fr: {
    text: "Les vidéos d'une variable et le rapport PDF du projet. Elle lit les sorties du calcul et ne change aucune variable de namelist.",
  },
  en: {
    text: "Videos of a variable and the PDF report of the project. It reads the outputs of the run and changes no namelist variable.",
  },
};

const messages = defineMessages({
  en: {
    video: "Animation",
    report: "PDF report",
    exports: "Saved exports",
    run: "Run",
    config: "Configuration only",
    domain: "Domain",
    variable: "Variable",
    height: "Height (m)",
    first: "First output",
    last: "Last output",
    stride: "One output in",
    fps: "Frames per second",
    width: "Width (px)",
    vectors: "Show wind vectors",
    render: "Render MP4",
    create: "Create PDF",
    empty: "No export",
    noOutputsTitle: "No outputs",
    frames: "{n} frames · {seconds} seconds of video",
    range: "{first} → {last}",
    unsaved: "Save the project first",
    cancel: "Stop",
    progress: "Export progress",
    log: "Log",
    done: "Export completed",
    failed: "Export failed",
    stopped: "Export cancelled",
    runningVideo: "Video in progress",
    runningReport: "PDF report in progress",
    wind: "Wind speed",
    direction: "Wind direction",
    temperature: "Air temperature",
    pblh: "Boundary layer height",
    sst: "Sea surface temperature",
    power: "WRF power per cell",
    tke: "Turbulent kinetic energy",
  },
  fr: {
    video: "Animation",
    report: "Rapport PDF",
    exports: "Exports enregistrés",
    run: "Calcul",
    config: "Configuration seule",
    domain: "Domaine",
    variable: "Variable",
    height: "Hauteur (m)",
    first: "Première sortie",
    last: "Dernière sortie",
    stride: "Une sortie sur",
    fps: "Images par seconde",
    width: "Largeur (px)",
    vectors: "Afficher les vecteurs de vent",
    render: "Créer le MP4",
    create: "Créer le PDF",
    empty: "Aucun export",
    noOutputsTitle: "Aucune sortie",
    frames: "{n} images · {seconds} secondes de vidéo",
    range: "{first} → {last}",
    unsaved: "Enregistrer d'abord le projet",
    cancel: "Arrêter",
    progress: "Progression de l'export",
    log: "Journal",
    done: "Export terminé",
    failed: "Échec de l'export",
    stopped: "Export annulé",
    runningVideo: "Vidéo en cours",
    runningReport: "Rapport PDF en cours",
    wind: "Vitesse du vent",
    direction: "Direction du vent",
    temperature: "Température de l'air",
    pblh: "Hauteur de couche limite",
    sst: "Température de surface de la mer",
    power: "Puissance WRF par maille",
    tke: "Énergie cinétique turbulente",
  },
});

interface ExportFile {
  name: string;
  path: string;
  size: number;
  kind: string;
  url: string;
  warnings?: string[];
}
const isVideo = (item: ExportFile) => item.kind === "video" || item.name.toLowerCase().endsWith(".mp4");

interface ExportJob {
  state: string;
  progress: number;
  error: string | null;
  log: string;
  result: ExportFile | null;
}

/** A clapperboard whose bar closes when its button is pointed at. */
function Clap({ size = 17 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 10h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />
      <g className="ows-clap-bar">
        <path d="M4 6h16v4H4z" />
        <path d="M9 6l-2 4M14 6l-2 4M19 6l-2 4" />
      </g>
    </svg>
  );
}

/** The saved animations as strips: the one pointed at (or chosen with ←→) opens, its frames follow the pointer. */
function Strips({ items }: { items: ExportFile[] }) {
  const [open, setOpen] = useState(0);
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const scrub = (k: number, event: PointerEvent<HTMLDivElement>) => {
    const video = videos.current[k];
    if (!video || !Number.isFinite(video.duration) || !video.duration) return;
    const box = event.currentTarget.getBoundingClientRect();
    video.currentTime = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * video.duration;
  };
  return (
    <div
      className="ows-strips"
      role="list"
      onKeyDown={(event) => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        const k = Math.max(0, Math.min(items.length - 1, open + (event.key === "ArrowRight" ? 1 : -1)));
        setOpen(k);
        (event.currentTarget.children[k] as HTMLElement | undefined)?.focus();
      }}
    >
      {items.map((item, k) => (
        <div
          key={item.name}
          role="listitem"
          tabIndex={k === open ? 0 : -1}
          className="ows-strip"
          data-open={k === open || undefined}
          aria-label={item.name}
          onPointerEnter={() => setOpen(k)}
          onFocus={() => setOpen(k)}
          onPointerMove={(event) => scrub(k, event)}
        >
          <video
            ref={(video) => {
              videos.current[k] = video;
            }}
            src={item.url}
            preload="metadata"
            muted
            playsInline
          />
          <span className="ows-strip-name">{item.name}</span>
        </div>
      ))}
    </div>
  );
}

export default function MediaPage() {
  const t = useT(messages);
  const tc = useT(common);
  const ts = useT(sectionMessages);
  const f = useFormat();
  const { lang } = useLang();
  const { caseId, dirty } = useLoadedDraft();
  const client = useQueryClient();
  const history = useRunHistory(caseId);
  // Not chosen yet: the latest run that succeeded, so that a report has its results by default
  const [chosen, setRun] = useState<string | null | undefined>(undefined);
  const [domain, setDomain] = useState("1");
  const [variable, setVariable] = useState("wind_speed");
  const [height, setHeight] = useState(100);
  const [first, setFirst] = useState(0);
  const [last, setLast] = useState<number | null>(null);
  const [stride, setStride] = useState(1);
  const [fps, setFps] = useState(12);
  const [width, setWidth] = useState("1280");
  const [vectors, setVectors] = useState(true);
  const [started, setStarted] = useState<{ id: string; kind: "video" | "report" } | null>(null);
  const jobId = started?.id ?? null;
  const base = `/api/cases/${caseId}/media`;
  const runs = (history.data ?? []).filter((r) => r.state === "succeeded" && r.run_id);
  const latest = runs.reduce<(typeof runs)[number] | null>(
    (best, r) => (!best || (r.started_at ?? "") > (best.started_at ?? "") ? r : best),
    null,
  );
  const run = chosen === undefined ? (latest?.run_id ?? null) : chosen;
  const inventory = useQuery({
    queryKey: ["media-outputs", caseId, run],
    queryFn: () => get<{ times: Record<string, string[]> }>(`/api/cases/${caseId}/runs/${run}/variables`),
    enabled: Boolean(run),
    retry: false,
  });
  const exports = useQuery({ queryKey: ["media", caseId], queryFn: () => get<ExportFile[]>(base) });
  const job = useQuery({
    queryKey: ["media-job", jobId],
    queryFn: () => get<ExportJob>(`/api/jobs/${jobId}`),
    enabled: Boolean(jobId),
    refetchInterval: (q) => (q.state.data?.state === "running" ? 1000 : false),
  });
  const busy = job.data?.state === "running";
  useEffect(() => {
    if (job.data?.state === "succeeded") void client.invalidateQueries({ queryKey: ["media", caseId] });
  }, [job.data?.state, client, caseId]);
  useEffect(() => {
    setFirst(0);
    setLast(null);
  }, [run, domain]);
  const times = inventory.data?.times[domain] ?? [];
  const end = last ?? Math.max(0, times.length - 1);
  const count = first <= end ? Math.floor((end - first) / stride) + 1 : 0;
  const surface = ["power", "sst", "pblh"].includes(variable);
  const render = useMutation({
    mutationFn: () =>
      post<{ job_id: string }>(`${base}/video`, {
        run,
        domain: Number(domain),
        variable,
        height_m: surface ? null : height,
        first,
        last: end,
        stride,
        fps,
        width: Number(width),
        vectors,
      }),
    onSuccess: (data) => setStarted({ id: data.job_id, kind: "video" }),
  });
  const report = useMutation({
    mutationFn: () => post<{ job_id: string }>(`${base}/report`, { run, lang }),
    onSuccess: (data) => setStarted({ id: data.job_id, kind: "report" }),
  });
  // Running until the job's first state is read, never "failed" in the meantime
  const running = busy || (!job.data && !job.error);
  const cancel = useMutation({
    mutationFn: () => post(`/api/jobs/${jobId}/cancel`),
    onSuccess: () => void job.refetch(),
  });
  return (
    <Page title={ts("project.media")} about={ABOUT}>
      <ChoiceBar>
        <Select
          label={t("run")}
          value={run ?? ""}
          onChange={(v) => setRun(v || null)}
          data={[
            { value: "", label: t("config") },
            ...runs.map((r) => ({ value: r.run_id!, label: f.dateTime(r.finished_at ?? r.started_at) })),
          ]}
          allowDeselect={false}
          checkIconPosition="right"
        />
        <ImportOutputs cell />
      </ChoiceBar>
      {dirty && <Alert color="gray">{t("unsaved")}</Alert>}
      <Fold title={t("video")}>
        <Stack>
          {!run && <EmptyState emblem title={t("noOutputsTitle")} />}
          {inventory.isLoading && <LoadingState rows={3} />}
          {inventory.error && <ErrorState error={inventory.error} />}
          {run && (
            <>
              <SimpleGrid cols={2}>
                <Select
                  label={t("domain")}
                  data={Object.keys(inventory.data?.times ?? {}).map((d) => ({
                    value: d,
                    label: domainName(Number(d) - 1),
                  }))}
                  value={domain}
                  onChange={(v) => v && setDomain(v)}
                />
                <Select
                  label={t("variable")}
                  value={variable}
                  onChange={(v) => v && setVariable(v)}
                  allowDeselect={false}
                  data={[
                    { value: "wind_speed", label: t("wind") },
                    { value: "wind_direction", label: t("direction") },
                    { value: "temperature", label: t("temperature") },
                    { value: "tke", label: t("tke") },
                    { value: "power", label: t("power") },
                    { value: "sst", label: t("sst") },
                    { value: "pblh", label: t("pblh") },
                  ]}
                />
                <NumberField label={t("height")} value={height} min={0} disabled={surface} onValue={setHeight} />
                <Select
                  label={t("width")}
                  value={width}
                  onChange={(v) => v && setWidth(v)}
                  data={["640", "1280", "1920", "2560"]}
                />
                <NumberField
                  label={t("first")}
                  value={first}
                  min={0}
                  max={Math.max(0, times.length - 1)}
                  onValue={setFirst}
                  allowDecimal={false}
                />
                <NumberField
                  label={t("last")}
                  value={end}
                  min={first}
                  max={Math.max(0, times.length - 1)}
                  onValue={setLast}
                  allowDecimal={false}
                />
                <NumberField label={t("stride")} value={stride} min={1} onValue={setStride} allowDecimal={false} />
                <NumberField label={t("fps")} value={fps} min={1} max={60} onValue={setFps} allowDecimal={false} />
              </SimpleGrid>
              <Checkbox
                label={t("vectors")}
                checked={vectors}
                disabled={surface}
                onChange={(e) => setVectors(e.currentTarget.checked)}
              />
              {times.length > 0 && (
                <Text size="sm" c="dimmed">
                  {t("range", {
                    first: times[first] ? f.dateTime(times[first]) : "–",
                    last: times[end] ? f.dateTime(times[end]) : "–",
                  })}
                  <br />
                  {t("frames", { n: count, seconds: f.number(count / fps, 1) })}
                </Text>
              )}
              {render.error && <ErrorState error={render.error} />}
              <Group justify="flex-end">
                <Button
                  leftSection={<Clap />}
                  onClick={() => render.mutate()}
                  loading={render.isPending}
                  disabled={!run || !times.length || !count || busy}
                >
                  {t("render")}
                </Button>
              </Group>
            </>
          )}
        </Stack>
      </Fold>
      <Fold title={t("report")}>
        <Stack>
          {report.error && <ErrorState error={report.error} />}
          <Group justify="flex-end">
            <Button
              leftSection={<IconFileText size={17} />}
              loading={report.isPending}
              disabled={dirty || busy}
              onClick={() => report.mutate()}
            >
              {t("create")}
            </Button>
          </Group>
        </Stack>
      </Fold>
      {started && (
        <Fold
          key={started.id}
          defaultOpen
          title={t(
            running
              ? started.kind === "video"
                ? "runningVideo"
                : "runningReport"
              : job.data?.state === "succeeded"
                ? "done"
                : job.data?.state === "cancelled"
                  ? "stopped"
                  : "failed",
          )}
          aside={running ? f.percent(job.data?.progress ?? 0, 0) : undefined}
        >
          <Stack>
            {job.isLoading && <LoadingState rows={2} />}
            {job.error && <ErrorState error={job.error} />}
            <Progress aria-label={t("progress")} value={(job.data?.progress ?? 0) * 100} animated={busy} />
            {job.data?.error && <Alert color="red">{job.data.error}</Alert>}
            {job.data?.result && (
              <Anchor href={job.data.result.url} download>
                {tc("download")} · {job.data.result.name}
              </Anchor>
            )}
            {job.data?.result?.warnings?.map((w) => (
              <Text key={w} size="sm" c="dimmed">
                {w}
              </Text>
            ))}
            {busy && (
              <Group justify="flex-end">
                <Button
                  variant="default"
                  leftSection={<GlyphStop size={16} />}
                  loading={cancel.isPending}
                  onClick={() => cancel.mutate()}
                >
                  {t("cancel")}
                </Button>
              </Group>
            )}
            {job.data?.log && (
              <Fold title={t("log")}>
                <Code block>{job.data.log}</Code>
              </Fold>
            )}
          </Stack>
        </Fold>
      )}
      <Fold title={t("exports")}>
        {exports.isLoading && <LoadingState rows={3} />}
        {exports.error && <ErrorState error={exports.error} />}
        {exports.data?.length === 0 && <EmptyState icon={<IconFileText size={26} stroke={1.5} />} title={t("empty")} />}
        {exports.data && exports.data.some(isVideo) && <Strips items={exports.data.filter(isVideo).slice(0, 8)} />}
        <Stack>
          {exports.data?.map((item) => (
            <Group key={item.name} justify="space-between">
              <Stack gap={2}>
                <Anchor href={item.url} download>
                  <Group gap={6}>
                    <GlyphDownload size={15} />
                    {item.name}
                  </Group>
                </Anchor>
                <Text size="xs" c="dimmed">
                  {item.path}
                </Text>
              </Stack>
              <Text size="sm">{f.bytes(item.size)}</Text>
            </Group>
          ))}
        </Stack>
      </Fold>
    </Page>
  );
}
