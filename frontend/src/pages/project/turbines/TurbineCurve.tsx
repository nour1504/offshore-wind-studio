/**
 * The curves of a turbine type. CurveCard: the power curve, or Ct and Cp with the Betz limit, and
 * three figures read on it. CurvePoints: the points in three tabs, the table to edit, a paste from
 * a spreadsheet or a file, and the table WRF reads.
 */
import {
  ActionIcon,
  Button,
  Checkbox,
  Code,
  FileButton,
  Group,
  ScrollArea,
  SegmentedControl,
  Stack,
  Table,
  Tabs,
  Text,
  Textarea,
} from "@mantine/core";
import { useState } from "react";

import { downloadText } from "../../../api/client";
import { useWrfTable } from "../../../api/turbines";
import type { CurvePoint, TurbineType } from "../../../api/types";
import { useFormat, useT } from "../../../i18n";
import { common } from "../../../i18n/common";
import { CHART_COLORS, cssColor, useRoom } from "../../../ui/chart";
import { ExampleFile } from "../../../ui/ExampleFile";
import { GlideTabsList } from "../../../ui/GlideTabs";
import { GlyphTrash } from "../../../ui/icons";
import { Confirm, FieldLabel, NumberField } from "../../../ui/Inputs";
import { ErrorState, QueryView } from "../../../ui/States";
import { Curves } from "../analyses/Charts";
import {
  BETZ_LIMIT,
  checkTurbine,
  hasErrors,
  metrics,
  parseCurve,
  powerCoefficient,
  type PowerUnit,
  sortedCurve,
  toCurve,
} from "./curve";
import { messages } from "./messages";

const UNITS: PowerUnit[] = ["kW", "MW", "W"];
/** At its smallest: it takes the height the window has beyond the page (1250 px with the smallest chart) */
const CHART_HEIGHT = 236;

/** Wind speeds as written in the curve: 3, 11.4, 3.25 */
function useSpeed() {
  const f = useFormat();
  return (value: number) => f.number(value, Number.isInteger(value) ? 0 : Number.isInteger(value * 10) ? 1 : 2);
}

/** A figure under the curve: its name (with its explanation), the value and its unit. */
function Figure({
  label,
  info,
  value,
  unit,
  bad,
}: {
  label: string;
  info?: string;
  value: string;
  unit?: string;
  bad?: boolean;
}) {
  return (
    <div className="ows-type-figure">
      <div className="ows-type-figure-label">
        <FieldLabel label={label} info={info} />
      </div>
      <div className={bad ? "ows-type-figure-value ows-spec-bad" : "ows-type-figure-value"}>
        {value}
        {unit && <small>{unit}</small>}
      </div>
    </div>
  );
}

export function CurveCard({ turbine }: { turbine: TurbineType }) {
  const t = useT(messages);
  const f = useFormat();
  const speed = useSpeed();
  const height = CHART_HEIGHT + useRoom(1250);
  const [view, setView] = useState<"power" | "coefficients">("power");
  const m = metrics(turbine);
  // Wind speed to scale: rows every 0.1 m/s near rated speed do not stretch the curves
  const along = (y: (point: CurvePoint) => number | null) =>
    turbine.curve.map((point) => ({ x: point.wind_speed, y: y(point) ?? NaN }));
  const speeds = turbine.curve.map((point) => point.wind_speed).filter(Number.isFinite);
  const speedAxis = { label: t("charts.wind"), unit: "m/s", digits: 1 };
  const ctMax = turbine.curve.length ? Math.max(...turbine.curve.map((point) => point.thrust_coefficient)) : null;
  const orDash = (value: number | null, show: (v: number) => string) =>
    value === null || !Number.isFinite(value) ? "–" : show(value);

  return (
    <section className="ows-type-box">
      <div className="ows-type-box-head">
        <h3>{t("card.curve")}</h3>
        <SegmentedControl
          size="xs"
          aria-label={t("card.curve")}
          value={view}
          onChange={(value) => setView(value)}
          data={[
            { value: "power", label: t("card.power") },
            { value: "coefficients", label: t("card.coefficients") },
          ]}
        />
      </div>
      {view === "power" ? (
        <>
          <div className="ows-type-chart">
            <Curves
              key="power"
              height={height}
              label={t("charts.powerLabel")}
              x={speedAxis}
              y={{ label: t("card.power"), unit: "kW", digits: 0, from0: true }}
              curves={[
                {
                  key: "power",
                  label: t("charts.powerSeries"),
                  color: cssColor(CHART_COLORS.main),
                  kind: "line",
                  points: along((point) => point.power_kw),
                },
              ]}
            />
          </div>
          <div className="ows-type-figures">
            <Figure label={t("card.cutIn")} value={orDash(m.cutIn, speed)} unit="m/s" />
            <Figure label={t("card.rated")} value={orDash(m.rated, speed)} unit="m/s" />
            <Figure label={t("card.cutOut")} info={t("metrics.ratedInfo")} value={orDash(m.cutOut, speed)} unit="m/s" />
          </div>
        </>
      ) : (
        <>
          <div className="ows-type-chart">
            <Curves
              key="coefficients"
              height={height}
              label={t("charts.coefficientsLabel")}
              x={speedAxis}
              y={{ label: "", unit: "", digits: 3, from0: true }}
              curves={[
                {
                  key: "ct",
                  label: t("charts.ctSeries"),
                  color: cssColor("forest.7"),
                  kind: "line",
                  points: along((point) => point.thrust_coefficient),
                },
                {
                  key: "cp",
                  label: t("charts.cpSeries"),
                  color: cssColor("forest.4"),
                  kind: "line",
                  dashed: true,
                  points: along((point) => powerCoefficient(turbine, point)),
                },
                ...(speeds.length
                  ? [
                      {
                        key: "betz",
                        label: t("charts.betz"),
                        color: cssColor(CHART_COLORS.limit),
                        kind: "line" as const,
                        dashed: true,
                        points: [
                          { x: Math.min(...speeds), y: BETZ_LIMIT },
                          { x: Math.max(...speeds), y: BETZ_LIMIT },
                        ],
                      },
                    ]
                  : []),
              ]}
            />
          </div>
          <div className="ows-type-figures">
            <Figure label={t("card.ctMax")} value={orDash(ctMax, (v) => f.number(v, 3))} />
            <Figure
              label={t("card.cpMax")}
              value={orDash(m.maxCp, (v) => f.number(v, 3))}
              unit={m.maxCp === null || m.maxCpSpeed === null ? undefined : t("card.cpAt", { ws: speed(m.maxCpSpeed) })}
              bad={m.maxCp !== null && m.maxCp > BETZ_LIMIT}
            />
            <Figure label={t("card.betz")} info={t("metrics.maxCpInfo")} value={f.number(BETZ_LIMIT, 3)} />
          </div>
        </>
      )}
    </section>
  );
}

export function CurvePoints({
  turbine,
  number,
  onChange,
}: {
  turbine: TurbineType;
  number: number;
  onChange: (patch: Partial<TurbineType>) => void;
}) {
  const t = useT(messages);
  const tc = useT(common);
  const f = useFormat();
  const speed = useSpeed();
  const [tab, setTab] = useState<string | null>("points");
  const [pasted, setPasted] = useState("");
  const [unit, setUnit] = useState<PowerUnit>("kW");
  const [fileError, setFileError] = useState(false);
  const [copyError, setCopyError] = useState<unknown>(null);
  const [copied, setCopied] = useState(false);
  const [setRated, setSetRated] = useState(true);
  const problems = checkTurbine(turbine);
  const table = useWrfTable(hasErrors(problems) ? null : turbine);
  const parsed = parseCurve(pasted);
  const curve = parsed.ok ? toCurve(parsed.rows, parsed.headerUnit ?? unit) : [];
  // A curve from another turbine: offer to take its maximum as the rated power (a WRF table brings its own)
  const curveMw = curve.length ? Math.round(Math.max(...curve.map((point) => point.power_kw))) / 1000 : 0;
  const ratedDiffers =
    parsed.ok && !parsed.characteristics && curveMw > 0 && Math.abs(curveMw - turbine.rated_power_mw) > 0.001;
  const replace = () => {
    if (!parsed.ok) return;
    onChange({
      curve,
      ...(parsed.characteristics ?? {}),
      ...(ratedDiffers && setRated ? { rated_power_mw: curveMw } : {}),
    });
    setPasted("");
    setTab("points");
  };
  const setPoint = (index: number, key: keyof CurvePoint, value: number) => {
    const next: CurvePoint[] = structuredClone(turbine.curve);
    next[index][key] = value;
    onChange({ curve: next });
  };
  const addRow = () => {
    const last = turbine.curve.at(-1);
    onChange({
      curve: [
        ...turbine.curve,
        {
          wind_speed: (last?.wind_speed ?? -1) + 1,
          power_kw: last?.power_kw ?? 0,
          thrust_coefficient: last?.thrust_coefficient ?? 0.8,
        },
      ],
    });
  };

  return (
    <Tabs value={tab} onChange={setTab}>
      <GlideTabsList>
        <Tabs.Tab value="points">{t("curve.points")}</Tabs.Tab>
        <Tabs.Tab value="paste">{t("curve.paste")}</Tabs.Tab>
        <Tabs.Tab value="wrf">{t("wrf.title")}</Tabs.Tab>
      </GlideTabsList>

      <Tabs.Panel value="points" pt="md">
        <Stack gap="sm">
          <ScrollArea.Autosize mah={440} type="auto" offsetScrollbars>
            <Table stickyHeader aria-label={t("curve.tableLabel", { n: number })}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t("curve.speed")} (m/s)</Table.Th>
                  <Table.Th>{t("curve.power")} (kW)</Table.Th>
                  <Table.Th>{t("curve.ct")}</Table.Th>
                  <Table.Th>{t("curve.cp")}</Table.Th>
                  <Table.Th />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {turbine.curve.map((point, index) => (
                  <Table.Tr key={index}>
                    {(["wind_speed", "power_kw", "thrust_coefficient"] as const).map((key) => (
                      <Table.Td key={key}>
                        <NumberField
                          size="xs"
                          min={0}
                          aria-label={t(
                            key === "wind_speed"
                              ? "curve.speedRow"
                              : key === "power_kw"
                                ? "curve.powerRow"
                                : "curve.ctRow",
                            { n: index + 1 },
                          )}
                          value={point[key]}
                          onValue={(value) => setPoint(index, key, value)}
                        />
                      </Table.Td>
                    ))}
                    <Table.Td className="ows-num">{f.number(powerCoefficient(turbine, point), 3)}</Table.Td>
                    <Table.Td>
                      <ActionIcon
                        variant="subtle"
                        color="red"
                        aria-label={t("curve.removeRow", { n: index + 1 })}
                        onClick={() => onChange({ curve: turbine.curve.filter((_, i) => i !== index) })}
                      >
                        <GlyphTrash size={16} />
                      </ActionIcon>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </ScrollArea.Autosize>
          <Group gap="xs">
            <Button size="xs" variant="default" onClick={addRow}>
              {t("curve.add")}
            </Button>
            <Confirm
              title={t("curve.sort")}
              text={t("curve.sortText")}
              onConfirm={() => onChange({ curve: sortedCurve(turbine.curve) })}
            >
              {(open) => (
                <Button size="xs" variant="default" onClick={open}>
                  {t("curve.sort")}
                </Button>
              )}
            </Confirm>
          </Group>
        </Stack>
      </Tabs.Panel>

      <Tabs.Panel value="paste" pt="md">
        <Stack gap="sm">
          <Textarea
            label={<FieldLabel label={t("paste.label")} info={t("paste.help")} />}
            autosize
            minRows={6}
            maxRows={14}
            value={pasted}
            onChange={(event) => setPasted(event.currentTarget.value)}
            error={
              pasted.trim() && !parsed.ok
                ? t(`paste.${parsed.error}`, {
                    line: "line" in parsed ? parsed.line : "",
                    text: "text" in parsed ? parsed.text : "",
                  })
                : undefined
            }
            className="ows-code-field"
          />
          <Group justify="space-between" wrap="wrap" gap="sm">
            <Group gap="sm" wrap="wrap">
              <Group gap={8} wrap="nowrap">
                <Text size="sm" c="dimmed">
                  {t("paste.unit")}
                </Text>
                <SegmentedControl
                  size="xs"
                  aria-label={t("paste.unit")}
                  data={UNITS}
                  value={parsed.ok && parsed.headerUnit ? parsed.headerUnit : unit}
                  disabled={parsed.ok && Boolean(parsed.headerUnit)}
                  onChange={(value) => setUnit(value)}
                />
              </Group>
              <FileButton
                accept=".csv,.txt,.tbl"
                onChange={(file) => {
                  if (file)
                    void file
                      .text()
                      .then((text) => {
                        setPasted(text);
                        setFileError(false);
                      })
                      .catch(() => setFileError(true));
                }}
              >
                {(props) => (
                  <Button {...props} size="xs" variant="default">
                    {t("paste.file")}
                  </Button>
                )}
              </FileButton>
              <ExampleFile files={["courbe-puissance.csv", "wind-turbine-2.tbl"]} onUse={setPasted} />
            </Group>
            <Confirm title={t("paste.replace")} onConfirm={replace}>
              {(open) => (
                <Button size="xs" disabled={!parsed.ok} onClick={open}>
                  {t("paste.replace")}
                </Button>
              )}
            </Confirm>
          </Group>
          {fileError && (
            <Text size="sm" c="red">
              {t("paste.fileError")}
            </Text>
          )}
          {parsed.ok && (
            <Text size="sm" c="dimmed">
              {t("paste.read", {
                n: curve.length,
                from: speed(curve[0].wind_speed),
                to: speed(curve.at(-1)!.wind_speed),
                max: f.number(Math.max(...curve.map((point) => point.power_kw)), 0),
              })}
              {parsed.characteristics ? ` ${t("paste.wrf")}` : ""}
            </Text>
          )}
          {ratedDiffers && (
            <Checkbox
              size="sm"
              checked={setRated}
              onChange={(event) => setSetRated(event.currentTarget.checked)}
              label={t("paste.setRated", { mw: f.number(curveMw, 3) })}
            />
          )}
        </Stack>
      </Tabs.Panel>

      <Tabs.Panel value="wrf" pt="md">
        {hasErrors(problems) ? (
          <Text size="sm" c="dimmed">
            {t("wrf.fixFirst")}
          </Text>
        ) : (
          <QueryView query={table}>
            {(text) => (
              <Stack gap="sm">
                <Group justify="space-between" wrap="wrap" gap="sm">
                  <Text size="sm" ff="monospace" c="dimmed">
                    <FieldLabel label={`wind-turbine-${number}.tbl`} info={t("wrf.description", { n: number })} />
                  </Text>
                  <Group gap="xs">
                    <Button
                      size="xs"
                      variant="default"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(text);
                          setCopied(true);
                          setCopyError(null);
                        } catch (error) {
                          setCopyError(error);
                        }
                      }}
                    >
                      {tc(copied ? "copied" : "copy")}
                    </Button>
                    <Button
                      size="xs"
                      variant="default"
                      onClick={() => downloadText(text, `wind-turbine-${number}.tbl`, "text/plain;charset=utf-8")}
                    >
                      {tc("download")}
                    </Button>
                  </Group>
                </Group>
                <Code block style={{ maxHeight: 360, overflow: "auto" }} aria-label={t("wrf.label", { n: number })}>
                  {text}
                </Code>
              </Stack>
            )}
          </QueryView>
        )}
        {Boolean(copyError) && <ErrorState error={copyError} />}
      </Tabs.Panel>
    </Tabs>
  );
}
