/**
 * The wrfout fold of the Exporter tab: one variable of the history files at one point (a turbine,
 * a tslist point or a position), at each output time, over the period chosen; the choices of the
 * Variable explorer.
 */
import { Button, Group, SegmentedControl, Select, SimpleGrid, Stack, Text } from "@mantine/core";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { downloadText } from "../../../api/client";
import { exportApi } from "../../../api/export";
import type { ResultsSummary } from "../../../api/types";
import { useLoadedDraft } from "../../../app/CaseDraft";
import { parseUtc, useFormat, useT } from "../../../i18n";
import { RangeField } from "../../../ui/ChoiceBar";
import { GlyphDownload } from "../../../ui/icons";
import { NumberField } from "../../../ui/Inputs";
import { ErrorState } from "../../../ui/States";
import { domainName } from "../domains/grid";
import { isQuantity, prettyUnit, quantityNames } from "../explorer/quantities";
import { usePlaces, useVariables } from "../explorer/readings";
import { sharedMessages } from "../results/shared";
import type { ExportInitial } from "./link";
import { DAY_AND_CLOCK, exportMessages } from "./messages";

const POSITION = "__position";

export function WrfoutExport({
  caseId,
  summary,
  initial,
}: {
  caseId: string;
  summary: ResultsSummary;
  initial: ExportInitial["wrfout"];
}) {
  const { draft } = useLoadedDraft();
  const t = useT(exportMessages);
  const tq = useT(quantityNames);
  const ts = useT(sharedMessages);
  const run = summary.run_id;
  const name = (key: string, fallback?: unknown) => (isQuantity(key) ? tq(key) : String(fallback ?? key));
  const [variable, setVariable] = useState(initial.variable ?? "wind_speed");
  const [domain, setDomain] = useState(
    initial.domain !== null && summary.domains.includes(initial.domain)
      ? initial.domain
      : (summary.farm_domain ?? summary.domains.at(-1) ?? 1),
  );
  const [height, setHeight] = useState<number | null>(initial.height ?? summary.hub_height_m);
  const [stage, setStage] = useState<"main" | "control">(summary.has_control ? initial.stage : "main");
  const locations = usePlaces(draft);
  const [location, setLocation] = useState(
    initial.location ?? (initial.lat !== null && initial.lon !== null ? POSITION : (locations[0]?.value ?? POSITION)),
  );
  const [lat, setLat] = useState<number | null>(initial.lat);
  const [lon, setLon] = useState<number | null>(initial.lon);
  const [range, setRange] = useState<[number, number] | null>(null);
  const short = useFormat().utc(DAY_AND_CLOCK);

  const { diagnostics, derived, raw, needsHeight, times: written } = useVariables(caseId, run, domain, stage, variable);

  // The period: from one output time to another (all at first); the server keeps ]start, end]
  const times = written.map((time) => parseUtc(time).getTime());
  const last = Math.max(0, times.length - 1);
  const [from, to] = range && range[1] <= last ? range : [0, last];
  const whole = from === 0 && to === last;
  const position = location === POSITION;
  const ready =
    Boolean(variable) &&
    !diagnostics.isPending &&
    (!position || (lat !== null && lon !== null)) &&
    (!needsHeight || (height !== null && height > 0));
  const choice = {
    variable,
    domain,
    stage,
    height: needsHeight ? height : undefined,
    location: position ? undefined : location,
    lat: position ? lat : undefined,
    lon: position ? lon : undefined,
    start: whole || !times.length ? undefined : new Date(times[from] - 1000).toISOString(),
    end: whole || !times.length ? undefined : new Date(times[to]).toISOString(),
  };
  const where = position ? `${lat ?? ""}_${lon ?? ""}` : location;
  const download = useMutation({
    mutationFn: () => exportApi.wrfoutCsv(caseId, run, choice),
    onSuccess: (text) =>
      downloadText(text, `${caseId}-wrfout-${variable}-${where}.csv`.replace(/[^A-Za-z0-9_.-]+/g, "-")),
  });

  return (
    <Stack gap="xl">
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="md">
        <Select
          searchable
          label={t("variable")}
          value={variable}
          onChange={(value) => value && setVariable(value)}
          allowDeselect={false}
          maxDropdownHeight={360}
          data={[
            {
              group: t("derived"),
              items: derived.map((d) => ({
                value: d.key,
                label: `${name(d.key, d.label)}${prettyUnit(d.unit) ? ` (${prettyUnit(d.unit)})` : ""}`,
              })),
            },
            {
              group: t("raw"),
              items: raw.map((v) => ({
                value: v.name,
                label: `${v.name}${prettyUnit(v.units) ? ` (${prettyUnit(v.units)})` : ""}`,
              })),
            },
          ]}
        />
        {needsHeight && (
          <NumberField
            label={t("height")}
            unit="m"
            min={0}
            value={height}
            onValue={setHeight}
            onClear={() => setHeight(null)}
          />
        )}
        <Select
          searchable
          label={t("point")}
          value={location}
          allowDeselect={false}
          onChange={(value) => value && setLocation(value)}
          data={[...locations, { value: POSITION, label: t("position") }]}
        />
        {position && (
          <>
            <NumberField label={t("lat")} unit="°" value={lat} onValue={setLat} onClear={() => setLat(null)} />
            <NumberField label={t("lon")} unit="°" value={lon} onValue={setLon} onClear={() => setLon(null)} />
          </>
        )}
      </SimpleGrid>
      {(summary.domains.length > 1 || summary.has_control) && (
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
          {summary.domains.length > 1 && (
            <Stack gap={6}>
              <Text size="sm" fw={500}>
                {t("domain")}
              </Text>
              <SegmentedControl
                fullWidth
                value={String(domain)}
                onChange={(value) => {
                  setDomain(Number(value));
                  setRange(null);
                }}
                data={summary.domains.map((d) => ({ value: String(d), label: domainName(d - 1) }))}
              />
            </Stack>
          )}
          {summary.has_control && (
            <Stack gap={6}>
              <Text size="sm" fw={500}>
                {t("runs")}
              </Text>
              <SegmentedControl
                fullWidth
                value={stage}
                onChange={(value) => setStage(value)}
                data={[
                  { value: "main", label: ts("withFarm") },
                  { value: "control", label: ts("withoutFarm") },
                ]}
              />
            </Stack>
          )}
        </SimpleGrid>
      )}
      {times.length > 1 && (
        <RangeField
          label={t("period")}
          last={last}
          value={[from, to]}
          onChange={setRange}
          read={(k) => short.format(times[k])}
        />
      )}
      {download.error && <ErrorState error={download.error} />}
      <Group justify="flex-end">
        <Button
          leftSection={<GlyphDownload size={18} />}
          disabled={!ready}
          loading={download.isPending}
          onClick={() => download.mutate()}
        >
          {t("download")}
        </Button>
      </Group>
    </Stack>
  );
}
