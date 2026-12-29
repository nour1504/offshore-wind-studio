import { Alert, Button, Code, Group, Stack, Table, Tabs, Text } from "@mantine/core";
import { useState } from "react";

import { useNamelistPreviews, useOffshorePreset } from "../../api/cases";
import { downloadText } from "../../api/client";
import { useWindowPlan } from "../../api/method";
import type { NamelistFile, NamelistValue } from "../../api/types";
import { useLoadedDraft } from "../../app/CaseDraft";
import { sectionMessages } from "../../app/sections";
import { useT } from "../../i18n";
import { common } from "../../i18n/common";
import { changePart } from "../../pageChange";
import { Fold, FoldGroup, FoldItem } from "../../ui/Fold";
import { GlideTabsList } from "../../ui/GlideTabs";
import { Page, type PageAbout } from "../../ui/Page";
import { ErrorState, LoadingState, QueryView } from "../../ui/States";
import { Window, WindowActions } from "../../ui/Window";
import { messages } from "./physics/messages";
import { NamelistEditor } from "./physics/NamelistEditor";
import { importMessages, NamelistImport } from "./physics/NamelistImport";
import { formatNamelistValue } from "./physics/values";

/** The help of the page, opened from its emblem: plain text, then what it writes. */
const ABOUT: PageAbout = {
  fr: {
    text: "Les schémas physiques et la dynamique de WRF : nuages, rayonnement, couche limite, surface, convection. On part du préréglage en mer, on peut tout changer ou importer des namelists existantes. L'éditeur règle aussi les autres options des deux fichiers, sauf celles d'une autre page, vers laquelle il renvoie.",
    writes: [
      {
        file: "namelist.input",
        group: "&physics",
        names:
          "mp_physics, ra_lw_physics, ra_sw_physics, sf_sfclay_physics, sf_surface_physics, bl_pbl_physics, cu_physics…",
      },
      { file: "namelist.input", group: "&dynamics", names: "toutes ses options" },
    ],
  },
  en: {
    text: "The physics schemes and the dynamics of WRF: clouds, radiation, boundary layer, surface, convection. You start from the offshore preset, and can change everything or import existing namelists. The editor also sets the other options of both files, except those of another page, to which it points.",
    writes: [
      {
        file: "namelist.input",
        group: "&physics",
        names:
          "mp_physics, ra_lw_physics, ra_sw_physics, sf_sfclay_physics, sf_surface_physics, bl_pbl_physics, cu_physics…",
      },
      { file: "namelist.input", group: "&dynamics", names: "all its options" },
    ],
  },
};

export default function PhysicsPage() {
  const t = useT(messages);
  const tc = useT(common);
  const ti = useT(importMessages);
  const ts = useT(sectionMessages);
  const { caseId, draft, update, replace, issues } = useLoadedDraft();
  const { structured, texts } = useNamelistPreviews(draft);
  const plan = useWindowPlan(draft).data;
  const preset = useOffshorePreset();
  const [tab, setTab] = useState<string | null>("namelists");
  const [file, setFile] = useState<NamelistFile>("namelist.input");
  const [presetOpen, setPresetOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [copyError, setCopyError] = useState<unknown>(null);
  const errors = issues.filter((issue) => /physics|namelist|MYNN|PBL|cumulus|dynamics/i.test(issue.message));
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyError(null);
    } catch (error) {
      setCopyError(error);
    }
  };
  // The dates in each previewed file, and which script rewrites them
  const when = (iso: string) => iso.replace("T", " ").slice(0, 16);
  const datesOf = (name: string) => {
    if (!plan?.windows.length) return undefined;
    if (name === "namelist.wps") {
      const pass = plan.wps_passes[0];
      return pass && t("wpsDates", { year: pass.year, start: when(pass.start), end: when(pass.end) });
    }
    if (name !== "namelist.input") return undefined;
    const first = plan.windows.reduce((a, b) => (b.order < a.order ? b : a));
    return t("inputDates", {
      n: plan.windows.length,
      start: when(first.simulation_start),
      end: when(first.simulation_end),
    });
  };
  const apply = () => {
    const proposed = preset.data;
    if (proposed)
      update((c) => {
        c.physics = structuredClone(proposed.physics);
        c.dynamics = structuredClone(proposed.dynamics);
      });
    setPresetOpen(false);
  };
  return (
    <Page
      title={ts("project.physics")}
      about={ABOUT}
      actions={
        <>
          <Button variant="default" onClick={() => setImportOpen(true)}>
            {ti("button")}
          </Button>
          <Button
            variant="default"
            loading={preset.isPending}
            onClick={() => {
              setPresetOpen(true);
              preset.mutate(draft);
            }}
          >
            {t("preset")}
          </Button>
        </>
      }
    >
      {errors.length > 0 && (
        <Fold title={t("checks")} aside={errors.length}>
          <Alert color="gray">
            <Stack gap={4}>
              {errors.map((issue, index) => (
                <Text size="sm" key={index}>
                  {issue.message}
                </Text>
              ))}
            </Stack>
          </Alert>
        </Fold>
      )}
      <Tabs value={tab} onChange={setTab} className="ows-view">
        {/* The two views on the left; on the right, which file the editor shows */}
        <Group justify="space-between" gap="md" className="ows-physics-tabs">
          <GlideTabsList>
            <Tabs.Tab value="namelists">{t("namelists")}</Tabs.Tab>
            <Tabs.Tab value="files">{t("preview")}</Tabs.Tab>
          </GlideTabsList>
          <Tabs
            className="ows-file-choice"
            data-away={tab !== "namelists" || undefined}
            inert={tab !== "namelists"}
            value={file}
            onChange={(value) =>
              value && changePart(() => setFile(value as NamelistFile), value === "namelist.wps" ? 1 : -1)
            }
          >
            <GlideTabsList className="ows-file-tabs" aria-label="namelist">
              <Tabs.Tab value="namelist.input">namelist.input</Tabs.Tab>
              <Tabs.Tab value="namelist.wps">namelist.wps</Tabs.Tab>
            </GlideTabsList>
          </Tabs>
        </Group>
        <Tabs.Panel value="namelists" pt="lg" className="ows-view ows-folds">
          <NamelistEditor caseId={caseId} draft={draft} update={update} structured={structured} file={file} />
        </Tabs.Panel>
        <Tabs.Panel value="files" pt="lg" className="ows-view ows-folds">
          <QueryView query={texts}>
            {(files) => (
              <FoldGroup>
                {Object.entries(files).map(([name, text]) => (
                  <FoldItem
                    key={name}
                    value={name}
                    title={
                      <Text span inherit ff="monospace">
                        {name}
                      </Text>
                    }
                    summary={datesOf(name)}
                  >
                    <Stack>
                      <Group>
                        <Button size="xs" variant="default" onClick={() => void copy(text)}>
                          {tc("copy")}
                        </Button>
                        <Button
                          size="xs"
                          variant="default"
                          onClick={() => downloadText(text, name, "text/plain;charset=utf-8")}
                        >
                          {tc("download")}
                        </Button>
                      </Group>
                      <Code block style={{ maxHeight: 480, overflow: "auto" }}>
                        {text}
                      </Code>
                    </Stack>
                  </FoldItem>
                ))}
              </FoldGroup>
            )}
          </QueryView>
          {Boolean(copyError) && <ErrorState error={copyError} />}
        </Tabs.Panel>
      </Tabs>
      <Window opened={presetOpen} onClose={() => setPresetOpen(false)} title={t("preset")} size="lg">
        <Stack gap="lg">
          {preset.isPending ? (
            <LoadingState />
          ) : preset.error ? (
            <ErrorState error={preset.error} />
          ) : (
            preset.data && (
              <>
                {(["physics", "dynamics"] as const).map((group) => (
                  <Stack gap="xs" key={group}>
                    <Text fw={600}>{t(group)}</Text>
                    <PresetTable now={draft[group]} preset={preset.data[group]} />
                  </Stack>
                ))}
                <WindowActions onCancel={() => setPresetOpen(false)}>
                  <Button onClick={apply}>{t("apply")}</Button>
                </WindowActions>
              </>
            )
          )}
        </Stack>
      </Window>
      <NamelistImport draft={draft} opened={importOpen} onClose={() => setImportOpen(false)} onApply={replace} />
    </Page>
  );
}

/** What the preset gives beside what the project has: what it changes stands out. */
function PresetTable({ now, preset }: { now: Record<string, NamelistValue>; preset: Record<string, NamelistValue> }) {
  const t = useT(messages);
  const ti = useT(importMessages);
  return (
    <Table fz="sm" verticalSpacing={6} className="ows-preset">
      <Table.Thead>
        <Table.Tr>
          {[ti("setting"), ti("before"), t("presetValue")].map((label) => (
            <Table.Th key={label}>{label}</Table.Th>
          ))}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {Object.entries(preset).map(([name, value]) => {
          const before = formatNamelistValue(now[name]),
            after = formatNamelistValue(value);
          return (
            <Table.Tr key={name} data-changed={before !== after || undefined}>
              <Table.Td ff="monospace">{name}</Table.Td>
              <Table.Td>{before}</Table.Td>
              <Table.Td>{after}</Table.Td>
            </Table.Tr>
          );
        })}
      </Table.Tbody>
    </Table>
  );
}
