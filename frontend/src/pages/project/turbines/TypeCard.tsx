/**
 * The chosen turbine type, in three folds: its settings (its number and its name, edited in place, with
 * Duplicate and Delete; what to fix or check; then two equal boxes side by side, the turbine in 3D with its
 * four dimensions, its curve with three figures), the farms that use it, and the points of its curve. They
 * stay open or closed from a type to another, and what they hold comes in as a page does.
 */
import { Button, Group, Stack, Text, Tooltip } from "@mantine/core";
import { IconAlertCircle } from "@tabler/icons-react";
import type { ReactNode } from "react";

import type { Case, TurbineType } from "../../../api/types";
import { useFormat, useT } from "../../../i18n";
import { common } from "../../../i18n/common";
import { useComes } from "../../../pageChange";
import { href } from "../../../router";
import { Fold } from "../../../ui/Fold";
import { GlyphArrowRight, GlyphCheck, GlyphCopy, GlyphTrash } from "../../../ui/icons";
import { Confirm, FieldLabel, NumberField } from "../../../ui/Inputs";
import { domainName } from "../domains/grid";
import { checkTurbine, farmGrid, hasErrors, metrics } from "./curve";
import { messages } from "./messages";
import { Turbine3D } from "./Turbine3D";
import { CurveCard, CurvePoints } from "./TurbineCurve";

const FIELDS = [
  { key: "rated_power_mw", label: "rated", unit: "MW", min: 0.001 },
  { key: "rotor_diameter_m", label: "rotor", unit: "m", min: 0.001 },
  { key: "hub_height_m", label: "hub", unit: "m", min: 0.001 },
  { key: "standing_thrust_coefficient", label: "standing", unit: undefined, min: 0 },
] as const;

/** The head of a type card: "Type N", the name, then the tools on the right. */
function TypeHead({ number, name, children }: { number: number; name: ReactNode; children?: ReactNode }) {
  const t = useT(messages);
  return (
    <div className="ows-type-head">
      <span className="ows-type-number">{t("typeN", { n: number })}</span>
      {name}
      {children}
    </div>
  );
}

interface Props {
  caseId: string;
  draft: Case;
  number: number;
  model: TurbineType;
  /** Defined in the project (type 1 may show WRF's built-in table instead) */
  stored: boolean;
  /** Turbines of the farms using this type */
  count: number;
  /** Its settings, open or closed */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  edit: (change: (value: TurbineType) => void) => void;
  update: (change: (c: Case) => void) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export function TypeFolds({
  caseId,
  draft,
  number,
  model,
  stored,
  count,
  open,
  onOpenChange,
  edit,
  update,
  onDuplicate,
  onDelete,
}: Props) {
  const t = useT(messages);
  const tc = useT(common);
  const f = useFormat();
  const settings = useComes<HTMLDivElement>(number),
    farms = useComes<HTMLDivElement>(number),
    points = useComes<HTMLDivElement>(number);
  const m = metrics(model);
  const grid = farmGrid(draft);
  const spacing = grid && model.rotor_diameter_m > 0 ? grid.dx / model.rotor_diameter_m : null;
  const problems = checkTurbine(model);
  const problemText = (problem: ReturnType<typeof checkTurbine>[number]) =>
    t(`problems.${problem.code}`, {
      rows: "rows" in problem ? problem.rows.join(", ") : "",
      speeds: "speeds" in problem ? f.numbers(problem.speeds, 2) : "",
      max: "maxKw" in problem ? f.number(problem.maxKw, 0) : "",
      rated: "ratedKw" in problem ? f.number(problem.ratedKw, 0) : "",
    });

  // Delete is always in its place: greyed, with the reason, when the type cannot go
  const removal =
    stored && count === 0 ? (
      <Confirm
        title={t("editor.deleteTitle", { n: number, name: model.name })}
        text={t("editor.deleteText")}
        color="red"
        onConfirm={onDelete}
      >
        {(open) => (
          <Button size="sm" variant="subtle" color="red" leftSection={<GlyphTrash size={16} />} onClick={open}>
            {tc("delete")}
          </Button>
        )}
      </Confirm>
    ) : (
      <Tooltip label={t(stored ? "editor.inUse" : "editor.builtIn")} multiline maw={320}>
        <span className="ows-type-disabled">
          <Button size="sm" variant="subtle" color="red" leftSection={<GlyphTrash size={16} />} disabled>
            {tc("delete")}
          </Button>
        </span>
      </Tooltip>
    );

  const hub = t("card.hub", { h: f.number(model.hub_height_m, Number.isInteger(model.hub_height_m) ? 0 : 1) });
  const verdict = problems.length > 0 && t(hasErrors(problems) ? "problems.errors" : "problems.warnings");
  return (
    <>
      <Fold
        title={t("card.settings")}
        aside={verdict ? `${hub} · ${verdict}` : hub}
        ownValue
        open={open}
        onOpenChange={onOpenChange}
      >
        <div ref={settings}>
          <TypeHead
            number={number}
            name={
              <input
                key={number}
                className="ows-type-name"
                aria-label={t("editor.name")}
                value={model.name}
                placeholder={t("unnamed")}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  edit((item) => {
                    item.name = value;
                  });
                }}
              />
            }
          >
            <Button size="sm" variant="default" leftSection={<GlyphCopy size={16} />} onClick={onDuplicate}>
              {tc("duplicate")}
            </Button>
            {removal}
          </TypeHead>

          {verdict && (
            <div className="ows-type-alert" role="status">
              <IconAlertCircle size={18} stroke={1.8} aria-hidden />
              <div>
                <strong>{verdict}</strong>
                <ul>
                  {problems.map((problem, index) => (
                    <li key={index}>{problemText(problem)}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          <div className="ows-type-pair" key={number}>
            <section className="ows-type-box">
              <div className="ows-type-box-head">
                <h3>{t("card.dimensions")}</h3>
              </div>
              <div className="ows-type-dimensions">
                <Turbine3D diameter={model.rotor_diameter_m} height={model.hub_height_m} />
                <div className="ows-type-fields">
                  {FIELDS.map((field) => (
                    <NumberField
                      key={field.key}
                      label={
                        field.key === "rated_power_mw" && m.specificPower !== null ? (
                          <span className="ows-type-field-label">
                            <FieldLabel label={t(`editor.${field.label}`)} info={t(`editor.${field.label}Info`)} />
                            <span className="ows-type-field-aside">
                              {t("rows.specific", { w: f.number(m.specificPower, 0) })}
                            </span>
                          </span>
                        ) : (
                          <FieldLabel label={t(`editor.${field.label}`)} info={t(`editor.${field.label}Info`)} />
                        )
                      }
                      unit={field.unit}
                      min={field.min}
                      value={model[field.key]}
                      onValue={(value) =>
                        edit((item) => {
                          item[field.key] = value;
                        })
                      }
                    />
                  ))}
                </div>
              </div>
            </section>
            <CurveCard turbine={model} />
          </div>
        </div>
      </Fold>

      <Fold title={t("rows.farms")} aside={count ? t("select.count", { n: count }) : t("select.unused")}>
        <div ref={farms}>
          {!draft.farms.length ? (
            <Group justify="space-between" wrap="wrap" gap="sm" className="ows-type-farms-empty">
              <Text size="sm" c="dimmed">
                {t("use.ready")}
              </Text>
              <Button
                component="a"
                size="sm"
                variant="default"
                href={href(`projects/${encodeURIComponent(caseId)}/farms`)}
                rightSection={<GlyphArrowRight size={14} />}
              >
                {t("use.goFarms")}
              </Button>
            </Group>
          ) : (
            <div>
              {draft.farms.map((farm) => {
                const mine = farm.turbines.filter((tb) => tb.type === number).length;
                const total = farm.turbines.length;
                const all = total > 0 && mine === total;
                return (
                  <div key={farm.id} className="ows-type-farm">
                    <span className="ows-type-farm-name">{farm.name}</span>
                    <span className="ows-type-farm-bar">
                      <i style={{ width: `${total ? (100 * mine) / total : 0}%` }} />
                    </span>
                    <span className="ows-type-farm-count">{`${f.number(mine, 0)} / ${f.number(total, 0)}`}</span>
                    <span className="ows-type-farm-end">
                      {all ? (
                        <span className="ows-type-farm-ok" aria-hidden>
                          <GlyphCheck size={16} stroke={2.2} />
                        </span>
                      ) : (
                        total > 0 && (
                          <Button
                            size="compact-sm"
                            variant="default"
                            aria-label={t("use.label", { n: number, farm: farm.name })}
                            onClick={() =>
                              update((c) => {
                                c.farms
                                  .find((item) => item.id === farm.id)
                                  ?.turbines.forEach((tb) => {
                                    tb.type = number;
                                  });
                              })
                            }
                          >
                            {t("use.assign")}
                          </Button>
                        )
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          {spacing !== null && (
            <div className={spacing < 5 ? "ows-type-grid ows-spec-bad" : "ows-type-grid"}>
              <FieldLabel
                label={t("rows.spacing", { d: f.number(spacing, 1) })}
                info={t("metrics.gridInfo", {
                  dx: f.number(grid!.dx / 1000, 2),
                  domain: domainName(grid!.domain - 1),
                  min: 5,
                })}
              />
            </div>
          )}
        </div>
      </Fold>

      <Fold title={t("card.points")} aside={t("card.pointsCount", { n: model.curve.length })} lazy>
        <div ref={points}>
          <CurvePoints
            key={number}
            turbine={model}
            number={number}
            onChange={(patch) => edit((item) => Object.assign(item, patch))}
          />
        </div>
      </Fold>
    </>
  );
}

/** A type used by turbines but defined nowhere: the message and the way out. */
export function MissingType({ number, count, onBlank }: { number: number; count: number; onBlank: () => void }) {
  const t = useT(messages);
  return (
    <section className="ows-type-card">
      <TypeHead
        number={number}
        name={<span className="ows-type-name ows-type-name-plain">{t("list.notDefined")}</span>}
      />
      <Stack gap="sm" align="flex-start" className="ows-type-missing">
        <Text size="sm">{t("missing.text", { n: number, count })}</Text>
        <Button size="sm" variant="default" onClick={onBlank}>
          {t("missing.blank")}
        </Button>
      </Stack>
    </section>
  );
}
