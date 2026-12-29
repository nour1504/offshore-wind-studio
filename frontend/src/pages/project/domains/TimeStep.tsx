import { Button, Group, SimpleGrid, Text } from "@mantine/core";

import type { Case, Issue } from "../../../api/types";
import { useFormat, useT } from "../../../i18n";
import { Spec } from "../../../ui/Fold";
import { GlyphInfo, GlyphUndo } from "../../../ui/icons";
import { FieldLabel, NumberField } from "../../../ui/Inputs";
import { DOMAIN_COLUMNS, domainName, type TimeSteps } from "./grid";
import { domainMessages } from "./messages";

/** Server checks about the time step (written in English); this row shows them, in grey */
export const isTimeStepIssue = (issue: Issue) => /time.?step|adaptation_domain|target_h?cfl/i.test(issue.message);
// The server's 6 s per km warning, which the row already gives in the user's language
const sameRule = (issue: Issue) => issue.message.startsWith("Effective time steps exceed");

/**
 * WRF's time step, laid out as the domains are: that of d01, free to change, and those of its nests, which
 * follow it; then where it comes from, or what there is to say of it when it does not suit the domains, in
 * grey (never red before a launch).
 */
export function TimeStepRow({
  steps,
  issues,
  update,
}: {
  steps: TimeSteps;
  issues: Issue[];
  update: (change: (c: Case) => void) => void;
}) {
  const t = useT(domainMessages);
  const f = useFormat();
  // 15, 16,7 or 0,56: no needless decimals
  const digits = (n: number) => (Number.isInteger(n) ? 0 : n < 1 ? 2 : 1);
  const set = (value: number | null) =>
    update((next) => {
      const options = { ...next.namelist_input.domains };
      if (value === null) delete options.time_step;
      else options.time_step = value;
      if (Object.keys(options).length) next.namelist_input.domains = options;
      else delete next.namelist_input.domains;
    });
  const factor = Math.round((steps.automatic / steps.value) * 10) / 10;
  const said = [
    steps.adaptive && t("timeStepAdaptive"),
    steps.tooLarge.length > 0 &&
      t("timeStepLarge", { names: steps.tooLarge.map(domainName).join(", "), n: steps.automatic }),
    steps.tooSmall && t("timeStepSmall", { factor: f.number(factor, digits(factor)), n: steps.automatic }),
    ...issues.filter((issue) => isTimeStepIssue(issue) && !sameRule(issue)).map((issue) => issue.message),
  ].filter((note): note is string => Boolean(note));
  if (!said.length) said.push(steps.chosen ? t("timeStepChosen", { n: steps.automatic }) : t("timeStepAuto"));
  return (
    <Spec
      label={
        <span className="ows-domain-name">
          <FieldLabel label={t("timeStep")} info={t("timeStepInfo")} />
        </span>
      }
      value={f.number(Math.trunc(steps.value), 0)}
      unit="s"
      tools={
        steps.chosen && (
          <Button fullWidth variant="default" leftSection={<GlyphUndo size={16} />} onClick={() => set(null)}>
            {t("timeStepReset")}
          </Button>
        )
      }
    >
      <SimpleGrid cols={DOMAIN_COLUMNS} spacing="md" verticalSpacing="lg">
        <NumberField
          label={t("timeStepOf", { name: domainName(0) })}
          unit="s"
          min={1}
          allowDecimal={false}
          value={Math.trunc(steps.value)}
          onValue={set}
        />
        {steps.domains.slice(1).map((step, i) => {
          const short = steps.adaptive || step === null ? null : Math.round(step * 100) / 100;
          return (
            <NumberField
              key={i}
              label={t("timeStepOf", { name: domainName(i + 1) })}
              info={t("timeStepNestInfo")}
              unit="s"
              readOnly
              tabIndex={-1}
              data-follows
              decimalScale={short === null ? 0 : digits(short)}
              placeholder="–"
              value={short}
              onValue={() => undefined}
            />
          );
        })}
      </SimpleGrid>
      <div className="ows-domain-notes">
        {said.map((note, i) => (
          <Group key={i} gap={8} wrap="nowrap" align="flex-start">
            <GlyphInfo size={16} style={{ color: "var(--ows-muted)", flex: "none", marginTop: 2 }} aria-hidden />
            <Text size="sm" c="dimmed">
              {note}
            </Text>
          </Group>
        ))}
      </div>
    </Spec>
  );
}
