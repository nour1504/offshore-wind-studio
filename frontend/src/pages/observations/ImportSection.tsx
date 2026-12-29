import { Button, Group, MultiSelect, Progress, Select, Stack, Text, Textarea, TextInput } from "@mantine/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import {
  type ObservationColumn,
  observationKeys,
  type ObservationMapping,
  observationsApi,
  useObservationMappings,
} from "../../api/observations";
import { useJob } from "../../api/system";
import { defineMessages, useT } from "../../i18n";
import { CHART_COLORS } from "../../ui/chart";
import { DataTable } from "../../ui/DataTable";
import { ExampleFile } from "../../ui/ExampleFile";
import { Fold } from "../../ui/Fold";
import { NumberField } from "../../ui/Inputs";
import { PathInput } from "../../ui/PathInput";
import { ErrorState } from "../../ui/States";
import { TimeChart } from "../project/results/TimeChart";

const messages = defineMessages({
  en: {
    title: "Import measurements",
    path: "Measurement file",
    preview: "Examine file",
    time: "Time columns",
    timezone: "Time zone",
    format: "Timestamp format (blank: detected)",
    label: "Timestamp position",
    instant: "Instantaneous sample",
    start: "Start of interval",
    centre: "Center of interval",
    end: "End of interval",
    average: "Averaging period",
    station: "Station name",
    stationId: "Station identifier",
    lat: "Latitude",
    lon: "Longitude",
    instrument: "Instrument",
    mast: "Met mast",
    lidar: "LiDAR",
    floating: "Floating LiDAR",
    buoy: "Buoy",
    platform: "Platform",
    other: "Other",
    heightRef: "Height reference",
    agl: "Above ground",
    asl: "Above sea level",
    platformHeight: "Above platform deck",
    elevation: "Platform elevation above sea level",
    columns: "Columns to import",
    variable: "Variable",
    unit: "Original unit",
    height: "Measurement height",
    statistic: "Statistic",
    mean: "Mean",
    std: "Standard deviation",
    min: "Minimum",
    max: "Maximum",
    sample: "Sample",
    direction: "Direction convention",
    from: "Where wind comes from",
    to: "Where wind goes",
    check: "Check conversion",
    import: "Import dataset",
    datasetId: "Dataset identifier",
    name: "Dataset name",
    advanced: "Advanced mapping (quality, missing codes, DST, distortion sectors)",
    apply: "Apply mapping JSON",
    invalid: "Invalid mapping JSON",
    mapping: "Reusable mapping",
    saveMapping: "Save mapping",
    mappingName: "Mapping name",
    ready: "Conversion is ready",
    notReady: "Fix the mapping before importing",
    success: "Dataset imported",
    job: "Import progress",
  },
  fr: {
    title: "Importer les mesures",
    path: "Fichier de mesures",
    preview: "Examiner le fichier",
    time: "Colonnes de date et heure",
    timezone: "Fuseau horaire",
    format: "Format des dates (vide : détection)",
    label: "Position de l'horodatage",
    instant: "Échantillon instantané",
    start: "Début de l'intervalle",
    centre: "Centre de l'intervalle",
    end: "Fin de l'intervalle",
    average: "Période de moyenne",
    station: "Nom de la station",
    stationId: "Identifiant de station",
    lat: "Latitude",
    lon: "Longitude",
    instrument: "Instrument",
    mast: "Mât météo",
    lidar: "LiDAR",
    floating: "LiDAR flottant",
    buoy: "Bouée",
    platform: "Plateforme",
    other: "Autre",
    heightRef: "Référence des hauteurs",
    agl: "Au-dessus du sol",
    asl: "Au-dessus de la mer",
    platformHeight: "Au-dessus du pont de plateforme",
    elevation: "Altitude de plateforme au-dessus de la mer",
    columns: "Colonnes à importer",
    variable: "Variable",
    unit: "Unité originale",
    height: "Hauteur de mesure",
    statistic: "Statistique",
    mean: "Moyenne",
    std: "Écart-type",
    min: "Minimum",
    max: "Maximum",
    sample: "Échantillon",
    direction: "Convention de direction",
    from: "Origine du vent",
    to: "Destination du vent",
    check: "Vérifier la conversion",
    import: "Importer le jeu de données",
    datasetId: "Identifiant du jeu de données",
    name: "Nom du jeu de données",
    advanced: "Correspondance avancée (qualité, valeurs manquantes, heure d'été, secteurs perturbés)",
    apply: "Appliquer la correspondance JSON",
    invalid: "Correspondance JSON invalide",
    mapping: "Correspondance réutilisable",
    saveMapping: "Enregistrer la correspondance",
    mappingName: "Nom de correspondance",
    ready: "La conversion est prête",
    notReady: "Corriger la correspondance avant l'import",
    success: "Jeu de données importé",
    job: "Progression de l'import",
  },
});

const empty = (): ObservationMapping => ({
  description: "",
  file: {},
  time: { columns: [], format: "", timezone: null, label: null, averaging_s: null },
  station: { id: "station", name: "", lat: null, lon: null, instrument: "lidar", height_reference: "agl" },
  columns: [],
});
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const optionalNumber = (value: unknown) => value === null || (typeof value === "number" && Number.isFinite(value));

/** Validate the fields read by the editor before replacing its state; the server validates
 * scientific units, quality codes, DST rules and all remaining schema constraints. */
function isMapping(value: unknown): value is ObservationMapping {
  if (
    !object(value) ||
    typeof value.description !== "string" ||
    !object(value.file) ||
    !object(value.time) ||
    !object(value.station) ||
    !Array.isArray(value.columns)
  )
    return false;
  const time = value.time,
    station = value.station;
  return (
    Array.isArray(time.columns) &&
    time.columns.every((c) => typeof c === "string") &&
    typeof time.format === "string" &&
    (time.timezone === null || typeof time.timezone === "string") &&
    (time.label === null || ["instant", "start", "centre", "end"].includes(String(time.label))) &&
    optionalNumber(time.averaging_s) &&
    ["id", "name", "instrument", "height_reference"].every((key) => typeof station[key] === "string") &&
    optionalNumber(station.lat) &&
    optionalNumber(station.lon) &&
    value.columns.every(
      (c) =>
        object(c) &&
        ["column", "variable", "unit", "statistic"].every((key) => typeof c[key] === "string") &&
        optionalNumber(c.height_m),
    )
  );
}

export function ImportSection() {
  const t = useT(messages);
  const client = useQueryClient();
  const [path, setPath] = useState("");
  const [mapping, setMapping] = useState<ObservationMapping>(empty);
  const [advanced, setAdvanced] = useState<string | null>(null);
  const [advancedError, setAdvancedError] = useState(false);
  const [datasetId, setDatasetId] = useState("");
  const [name, setName] = useState("");
  const [mappingName, setMappingName] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const job = useJob(jobId);
  const check = useMutation({ mutationFn: () => observationsApi.check(path, mapping) });
  const edit = (m: ObservationMapping) => {
    setMapping(m);
    check.reset();
    setAdvanced(null);
  };
  const preview = useMutation({
    mutationFn: () => observationsApi.preview(path, mapping.file),
    // Only the fields of a column of the mapping: the server refuses any other (the suggestion
    // also says why it was made and how much of the column is numeric)
    onSuccess: (p) =>
      edit({
        ...mapping,
        time: { ...mapping.time, columns: p.time_columns },
        columns: p.suggestions
          .filter((s) => s.variable)
          .map(({ column, variable, height_m, unit, statistic }) => ({
            column,
            variable: variable!,
            height_m,
            unit,
            statistic,
          })),
      }),
  });
  const importFile = useMutation({
    mutationFn: () => observationsApi.import(path, mapping, datasetId, name),
    onSuccess: (r) => setJobId(r.job),
  });
  useEffect(() => {
    if (job.data?.state === "succeeded") void client.invalidateQueries({ queryKey: observationKeys.datasets });
  }, [job.data?.state, client]);
  const mappings = useObservationMappings();
  const load = useMutation({
    mutationFn: observationsApi.mapping,
    onSuccess: (m) => {
      edit(m);
      preview.reset();
    },
  });
  const save = useMutation({
    mutationFn: () => observationsApi.saveMapping(mappingName, mapping),
    onSuccess: () => void client.invalidateQueries({ queryKey: observationKeys.mappings }),
  });
  const advancedDirty = advanced !== null && advanced !== JSON.stringify(mapping, null, 2);
  const column = (index: number, patch: Partial<ObservationColumn>) =>
    edit({ ...mapping, columns: mapping.columns.map((c, i) => (i === index ? { ...c, ...patch } : c)) });
  const time = (patch: Partial<ObservationMapping["time"]>) =>
    edit({ ...mapping, time: { ...mapping.time, ...patch } });
  const station = (patch: Partial<ObservationMapping["station"]>) =>
    edit({ ...mapping, station: { ...mapping.station, ...patch } });
  const applyAdvanced = () => {
    try {
      const m: unknown = JSON.parse(advanced ?? "null");
      if (!isMapping(m)) throw Error();
      edit(m);
      setAdvancedError(false);
    } catch {
      setAdvancedError(true);
    }
  };

  return (
    <Fold title={t("title")}>
      <Stack>
        <PathInput
          kind="file"
          example="observation"
          label={t("path")}
          value={path}
          onChange={(p) => {
            setPath(p);
            preview.reset();
            check.reset();
          }}
        />
        <Group>
          <ExampleFile files={["mesures-mat-fictives.csv"]} />
        </Group>
        <Group>
          <Button disabled={!path} loading={preview.isPending} onClick={() => preview.mutate()}>
            {t("preview")}
          </Button>
          <Select
            label={t("mapping")}
            value={null}
            onChange={(v) => v && load.mutate(v)}
            data={(mappings.data ?? []).map((m) => ({ value: m.name, label: m.name }))}
          />
        </Group>
        {preview.error && <ErrorState error={preview.error} />} {load.error && <ErrorState error={load.error} />}
        {preview.data && (
          <>
            <DataTable
              rows={preview.data.rows.slice(0, 8)}
              columns={preview.data.columns.map((key) => ({ key, header: key }))}
              rowKey={(r) => JSON.stringify(r)}
              maxHeight={250}
            />
            {preview.data.flags.map((flag, i) => (
              <Text size="xs" c="dimmed" key={i}>
                {flag.message}
              </Text>
            ))}
          </>
        )}
        <Group grow>
          <MultiSelect
            label={t("time")}
            value={mapping.time.columns}
            data={preview.data?.columns ?? mapping.time.columns}
            onChange={(columns) => time({ columns })}
          />
          <TextInput
            label={t("timezone")}
            placeholder="UTC / Europe/Paris"
            value={mapping.time.timezone ?? ""}
            onChange={(e) => time({ timezone: e.currentTarget.value || null })}
          />
          <TextInput
            label={t("format")}
            value={mapping.time.format}
            onChange={(e) => time({ format: e.currentTarget.value })}
          />
        </Group>
        <Group grow>
          <Select
            label={t("label")}
            value={mapping.time.label}
            onChange={(label) => time({ label, averaging_s: label === "instant" ? 0 : mapping.time.averaging_s })}
            data={["instant", "start", "centre", "end"].map((value) => ({ value, label: t(value as "instant") }))}
          />
          <NumberField
            label={t("average")}
            unit="s"
            min={0}
            disabled={mapping.time.label === "instant"}
            value={mapping.time.averaging_s}
            onValue={(v) => time({ averaging_s: v })}
            onClear={() => time({ averaging_s: null })}
          />
        </Group>
        <Group grow>
          <TextInput
            label={t("stationId")}
            value={mapping.station.id}
            onChange={(e) => station({ id: e.currentTarget.value })}
          />
          <TextInput
            label={t("station")}
            value={mapping.station.name}
            onChange={(e) => station({ name: e.currentTarget.value })}
          />
          <Select
            label={t("instrument")}
            value={mapping.station.instrument}
            onChange={(v) => v && station({ instrument: v })}
            data={[
              ["met_mast", "mast"],
              ["lidar", "lidar"],
              ["floating_lidar", "floating"],
              ["buoy", "buoy"],
              ["platform", "platform"],
              ["other", "other"],
            ].map(([value, key]) => ({ value, label: t(key as "mast") }))}
          />
        </Group>
        <Group grow>
          <NumberField
            label={t("lat")}
            unit="°"
            min={-90}
            max={90}
            value={mapping.station.lat}
            onValue={(v) => station({ lat: v })}
            onClear={() => station({ lat: null })}
          />
          <NumberField
            label={t("lon")}
            unit="°"
            min={-180}
            max={180}
            value={mapping.station.lon}
            onValue={(v) => station({ lon: v })}
            onClear={() => station({ lon: null })}
          />
          <Select
            label={t("heightRef")}
            value={mapping.station.height_reference}
            onChange={(v) => v && station({ height_reference: v })}
            data={[
              { value: "agl", label: t("agl") },
              { value: "asl", label: t("asl") },
              { value: "platform", label: t("platformHeight") },
            ]}
          />
          {mapping.station.height_reference === "platform" && (
            <NumberField
              label={t("elevation")}
              unit="m"
              value={mapping.station.platform_elevation_m as number | null | undefined}
              onValue={(v) => station({ platform_elevation_m: v })}
              onClear={() => station({ platform_elevation_m: null })}
            />
          )}
        </Group>
        <Text fw={600}>{t("columns")}</Text>
        {preview.data && (
          <MultiSelect
            label={t("columns")}
            value={mapping.columns.map((c) => c.column)}
            data={preview.data.columns.filter((c) => !mapping.time.columns.includes(c))}
            onChange={(columns) =>
              edit({
                ...mapping,
                columns: columns.map(
                  (c) =>
                    mapping.columns.find((s) => s.column === c) ?? {
                      column: c,
                      variable: "wind_speed",
                      unit: "",
                      height_m: null,
                      statistic: "mean",
                    },
                ),
              })
            }
          />
        )}
        {mapping.columns.map((c, i) => (
          <Stack key={c.column} gap="xs" p="sm" style={{ border: "1px solid var(--ows-border)", borderRadius: 8 }}>
            <Text size="sm" fw={600}>
              {c.column}
            </Text>
            <Group grow>
              <TextInput
                label={t("variable")}
                value={c.variable}
                onChange={(e) => column(i, { variable: e.currentTarget.value })}
              />
              <TextInput
                label={t("unit")}
                value={c.unit}
                onChange={(e) => column(i, { unit: e.currentTarget.value })}
              />
              <NumberField
                label={t("height")}
                unit="m"
                value={c.height_m}
                onValue={(v) => column(i, { height_m: v })}
                onClear={() => column(i, { height_m: null })}
              />
              <Select
                label={t("statistic")}
                value={c.statistic}
                onChange={(v) => v && column(i, { statistic: v })}
                data={["mean", "std", "min", "max", "sample"].map((value) => ({ value, label: t(value as "mean") }))}
              />
            </Group>
            {c.variable === "wind_direction" && (
              <Select
                label={t("direction")}
                value={c.direction ?? null}
                onChange={(v) => column(i, { direction: v })}
                data={[
                  { value: "from", label: t("from") },
                  { value: "to", label: t("to") },
                ]}
              />
            )}
          </Stack>
        ))}
        <Fold
          title={t("advanced")}
          onOpenChange={() => {
            if (advanced === null) setAdvanced(JSON.stringify(mapping, null, 2));
          }}
        >
          <Stack>
            <Textarea
              autosize
              minRows={10}
              maxRows={28}
              aria-label={t("advanced")}
              value={advanced ?? JSON.stringify(mapping, null, 2)}
              onChange={(e) => {
                setAdvanced(e.currentTarget.value);
                check.reset();
              }}
              error={advancedError ? t("invalid") : undefined}
            />
            <Button variant="default" onClick={applyAdvanced}>
              {t("apply")}
            </Button>
          </Stack>
        </Fold>
        <Group align="end">
          <TextInput
            label={t("mappingName")}
            value={mappingName}
            onChange={(e) => setMappingName(e.currentTarget.value)}
          />
          <Button
            variant="default"
            disabled={!mappingName || advancedDirty}
            loading={save.isPending}
            onClick={() => save.mutate()}
          >
            {t("saveMapping")}
          </Button>
          <Button disabled={!path || advancedDirty} loading={check.isPending} onClick={() => check.mutate()}>
            {t("check")}
          </Button>
        </Group>
        {save.error && <ErrorState error={save.error} />} {check.error && <ErrorState error={check.error} />}
        {check.data && (
          <Stack>
            <Text fw={600}>{check.data.ready ? t("ready") : t("notReady")}</Text>
            {check.data.flags.map((flag, i) => (
              <Text size="sm" c={flag.severity === "error" ? "red" : "dimmed"} key={i}>
                {flag.message}
              </Text>
            ))}
            {check.data.series.slice(0, 2).map((s) => (
              <TimeChart
                key={s.meta.key}
                title={s.meta.key}
                unit={s.meta.unit}
                rows={s.times.map((time, i) => ({ time, value: s.values[i] }))}
                series={[{ name: "value", label: s.meta.variable, color: CHART_COLORS.main }]}
              />
            ))}
          </Stack>
        )}
        <Group align="end">
          <TextInput label={t("datasetId")} value={datasetId} onChange={(e) => setDatasetId(e.currentTarget.value)} />
          <TextInput label={t("name")} value={name} onChange={(e) => setName(e.currentTarget.value)} />
          <Button
            disabled={
              !check.data?.ready ||
              advancedDirty ||
              !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(datasetId) ||
              !name.trim() ||
              job.data?.state === "running"
            }
            loading={importFile.isPending}
            onClick={() => importFile.mutate()}
          >
            {t("import")}
          </Button>
        </Group>
        {importFile.error && <ErrorState error={importFile.error} />} {job.error && <ErrorState error={job.error} />}
        {job.data && (
          <Stack>
            <Text size="sm">{job.data.state === "succeeded" ? t("success") : t("job")}</Text>
            <Progress value={job.data.progress * 100} aria-label={t("job")} />
            {job.data.error && <ErrorState error={job.data.error} />}
          </Stack>
        )}
      </Stack>
    </Fold>
  );
}
