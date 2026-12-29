/**
 * The run whose results a page shows (every result page follows the same chosen run), and an empty state when
 * nothing is imported. At the top of these pages, the bar of what they show: the run, the run without turbines
 * compared with it, the import; then what the page itself lets choose.
 */
import { Button, Group, Select } from "@mantine/core";
import { IconFileCode } from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type CSSProperties, type ReactNode, useMemo } from "react";

import { get, isNotFound, put } from "../../../api/client";
import { runIdTime, useResultsSummary, useRunHistory } from "../../../api/results";
import type { ResultsSummary, RunStatus } from "../../../api/types";
import { useLoadedDraft } from "../../../app/CaseDraft";
import { defineMessages, useFormat, useT } from "../../../i18n";
import { href, setParams, useRoute } from "../../../router";
import { ChoiceBar } from "../../../ui/ChoiceBar";
import { GlyphCheck } from "../../../ui/icons";
import { EmptyState, ErrorState, LoadingState } from "../../../ui/States";
import { ImportOutputs } from "./ImportOutputs";
import { sharedMessages } from "./shared";

const messages = defineMessages({
  en: {
    empty: "No outputs",
    files: "WRF files",
    run: "Run",
    noFarm: "without turbines",
    none: "None",
    included: "Imported with this run",
  },
  fr: {
    empty: "Aucune sortie",
    files: "Fichiers WRF",
    run: "Calcul",
    noFarm: "sans éoliennes",
    none: "Aucun",
    included: "Importé avec ce calcul",
  },
});

export function ResultContext({ children }: { children: (summary: ResultsSummary) => ReactNode }) {
  const { caseId } = useLoadedDraft();
  const t = useT(messages);
  const route = useRoute();
  const history = useRunHistory(caseId);
  // A project without any run has no outputs to ask for
  const noRun = history.data?.length === 0;
  const query = useResultsSummary(caseId, route.params.get("run"), !history.isPending && !noRun);
  if (history.isPending || query.isLoading) return <LoadingState rows={5} />;
  if (noRun || isNotFound(query.error)) {
    return (
      <EmptyState
        emblem
        screen
        title={t("empty")}
        action={
          <Group gap="xs">
            <ImportOutputs />
            <Button
              component="a"
              variant="default"
              leftSection={<IconFileCode size={16} />}
              href={href(`projects/${caseId}/run`)}
            >
              {t("files")}
            </Button>
          </Group>
        }
      />
    );
  }
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return query.data ? children(query.data) : null;
}

interface RunSelectProps {
  /** Run history of the project, newest first */
  runs: RunStatus[];
  /** Run shown on the page */
  value: string;
  onChange: (runId: string) => void;
  /** Farm names by id, to describe scenario runs */
  farmNames: Record<string, string>;
  label: string;
}

/** The run whose results are shown: the finished runs of the project, newest first, by date. On opening, the runs come
    out of a stack (the newest in front, the older ones behind), like going back in time, and settle into the list. */
function RunSelect({ runs, value, onChange, farmNames, label }: RunSelectProps) {
  const t = useT(messages);
  const f = useFormat();

  const options = useMemo(() => {
    const done = runs.filter((r): r is RunStatus & { run_id: string } => r.state === "succeeded" && Boolean(r.run_id));
    const list = done.map((r) => {
      const farms = r.farms.map((id) => farmNames[id] ?? id).join(" + ");
      // The date alone; "without turbines" tells apart an import of the run without turbines
      const detail = r.tags.source === "import" ? (r.farms.length ? "" : t("noFarm")) : r.label || farms || t("noFarm");
      const date = f.dateTime(r.finished_at ?? r.started_at ?? runIdTime(r.run_id));
      return { value: r.run_id, label: detail ? `${date} · ${detail}` : date };
    });
    // Results imported into a run folder have no run status: still offer the one shown
    if (!list.some((o) => o.value === value)) list.unshift({ value, label: f.dateTime(runIdTime(value)) });
    return list;
  }, [runs, value, farmNames, f, t]);
  const order = useMemo(() => new Map(options.map((option, index) => [option.value, index])), [options]);

  return (
    <Select
      label={label}
      data={options}
      value={value}
      onChange={(next) => next && onChange(next)}
      allowDeselect={false}
      classNames={{ dropdown: "ows-run-stack" }}
      renderOption={({ option, checked }) => (
        <span
          className="ows-run-card"
          data-checked={checked || undefined}
          style={{ "--i": order.get(option.value) ?? 0 } as CSSProperties}
        >
          <span className="ows-run-card-label">{option.label}</span>
          {checked && <GlyphCheck size={14} aria-hidden="true" />}
        </span>
      )}
    />
  );
}

interface Reference {
  kind: "run" | "included" | "none";
  case_id?: string;
  run_id?: string;
}
interface References {
  current: Reference;
  included: boolean;
  options: { case_id: string; case_name: string; run_id: string; finished_at: string | null }[];
}

const referenceValue = (choice: Reference) =>
  choice.kind === "run" ? `run:${choice.case_id}:${choice.run_id}` : choice.kind;

/** The run without turbines compared with the run shown, for the wake losses: none, the one imported with it, or any run
    without turbines on the same grid, of this project or another. */
function ReferenceSelect({ caseId, runId }: { caseId: string; runId: string }) {
  const t = useT(messages);
  const ts = useT(sharedMessages);
  const f = useFormat();
  const client = useQueryClient();
  const url = `/api/cases/${encodeURIComponent(caseId)}/runs/${encodeURIComponent(runId)}/reference`;
  const query = useQuery({ queryKey: ["reference", caseId, runId], queryFn: () => get<References>(url) });
  const choose = useMutation({
    mutationFn: (next: string) => {
      const [kind, otherCase = "", otherRun = ""] = next.split(":");
      return put<References>(url, { kind, case_id: otherCase, run_id: otherRun });
    },
    // Every result of the run depends on it: energy, losses, maps, analyses
    onSuccess: () => void client.invalidateQueries(),
  });
  const data = query.data;
  // No run without turbines to choose from: no choice at all
  if (data && !data.included && !data.options.length && data.current.kind === "none") return null;
  const options = [
    { value: "none", label: t("none") },
    ...(data?.included ? [{ value: "included", label: t("included") }] : []),
    ...(data?.options ?? []).map((o) => ({
      value: `run:${o.case_id}:${o.run_id}`,
      // The project is named only when it is another one
      label: `${o.finished_at ? f.dateTime(o.finished_at) : o.run_id}${o.case_id === caseId ? "" : ` · ${o.case_name}`}`,
    })),
  ];
  return (
    <Select
      label={ts("withoutFarm")}
      data={options}
      value={data ? referenceValue(data.current) : null}
      onChange={(next) => next && choose.mutate(next)}
      disabled={!data || choose.isPending}
      allowDeselect={false}
      checkIconPosition="right"
      error={choose.error ? String(choose.error.message) : undefined}
    />
  );
}

export function ResultBar({
  summary,
  children,
}: {
  summary: ResultsSummary;
  /** The other choices of the page, on a second line */
  children?: ReactNode;
}) {
  const { caseId, draft } = useLoadedDraft();
  const t = useT(messages);
  const ts = useT(sharedMessages);
  const history = useRunHistory(caseId);
  // The comparison without turbines is offered when the run has turbine power
  const turbinePower = summary.turbines > 0 && summary.mean_power_mw !== null;
  return (
    <ChoiceBar className="ows-results-head" more={children}>
      <RunSelect
        label={turbinePower ? ts("withFarm") : t("run")}
        runs={history.data ?? []}
        value={summary.run_id}
        onChange={(run) => setParams({ run })}
        farmNames={Object.fromEntries(draft.farms.map((farm) => [farm.id, farm.name]))}
      />
      {turbinePower && <ReferenceSelect caseId={caseId} runId={summary.run_id} />}
      <ImportOutputs cell />
    </ChoiceBar>
  );
}
