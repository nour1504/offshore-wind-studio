import { Accordion, Alert, Button, Code, Group, Stack, Tabs, Text } from "@mantine/core";
import { useState } from "react";
import { useWindowPlan } from "../../api/method";
import type { NamelistFile } from "../../api/types";
import { useNamelistPreviews, useOffshorePreset } from "../../api/physics";
import { useLoadedDraft } from "../../app/CaseDraft";
import { sectionMessages } from "../../app/sections";
import { useT } from "../../i18n";
import { Page, Section } from "../../ui/Page";
import { ErrorState, LoadingState, QueryView } from "../../ui/States";
import { NamelistEditor } from "./physics/NamelistEditor";
import { NamelistImport, importMessages } from "./physics/NamelistImport";
import { messages } from "./physics/messages";
import { formatNamelistValue } from "./physics/values";
import { GlideTabsList } from "../../ui/GlideTabs";
import { Fold, FoldGroup, FoldPanel } from "../../ui/Fold";
import { downloadText } from "../../ui/download";
import { Window, WindowActions } from "../../ui/Window";
import type { PageAbout } from "../../ui/Page";

/** The help of the page, opened from its emblem: plain text, then what it writes. */
const ABOUT: PageAbout = {
  fr: {
    text: "Les schémas physiques et la dynamique de WRF : nuages, rayonnement, couche limite, surface, convection. On part du préréglage en mer, on peut tout changer ou importer des namelists existantes. L'éditeur règle aussi les autres options des deux fichiers, sauf celles d'une autre page, vers laquelle il renvoie.",
    writes: [
      { file: "namelist.input", group: "&physics", names: "mp_physics, ra_lw_physics, ra_sw_physics, sf_sfclay_physics, sf_surface_physics, bl_pbl_physics, cu_physics…" },
      { file: "namelist.input", group: "&dynamics", names: "toutes ses options" },
    ],
  },
  en: {
    text: "The physics schemes and the dynamics of WRF: clouds, radiation, boundary layer, surface, convection. You start from the offshore preset, and can change everything or import existing namelists. The editor also sets the other options of both files, except those of another page, to which it points.",
    writes: [
      { file: "namelist.input", group: "&physics", names: "mp_physics, ra_lw_physics, ra_sw_physics, sf_sfclay_physics, sf_surface_physics, bl_pbl_physics, cu_physics…" },
      { file: "namelist.input", group: "&dynamics", names: "all its options" },
    ],
  },
};

export default function PhysicsPage() {
  const t = useT(messages); const ti = useT(importMessages); const ts = useT(sectionMessages); const { caseId, draft, update, replace, issues } = useLoadedDraft();
  const { structured, texts } = useNamelistPreviews(draft); const plan = useWindowPlan(draft); const preset = useOffshorePreset();
  const [tab, setTab] = useState<string | null>("namelists"); const [file, setFile] = useState<NamelistFile>("namelist.input");
  const [presetOpen, setPresetOpen] = useState(false); const [importOpen, setImportOpen] = useState(false); const [copyError, setCopyError] = useState<unknown>(null);
  const errors = issues.filter((issue) => /physics|namelist|MYNN|PBL|cumulus|dynamics/i.test(issue.message));
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setCopyError(null); } catch (error) { setCopyError(error); } };
  // The dates in each previewed file, and which script rewrites them
  const when = (iso: string) => iso.replace("T", " ").slice(0, 16);
  const datesOf = (name: string) => {
    const windowPlan = plan.data;
    if (!windowPlan?.windows.length) return null;
    if (name === "namelist.wps") { const pass = windowPlan.wps_passes[0]; return pass ? t("wpsDates", { year: pass.year, start: when(pass.start), end: when(pass.end) }) : null; }
    if (name !== "namelist.input") return null;
    const first = [...windowPlan.windows].sort((a, b) => a.order - b.order)[0];
    return t("inputDates", { n: windowPlan.windows.length, start: when(first.simulation_start), end: when(first.simulation_end) });
  };
  return <Page className="ows-physics" title={ts("project.physics")} about={ABOUT} fluid actions={<><Button variant="default" onClick={() => setImportOpen(true)}>{ti("button")}</Button><Button variant="light" loading={preset.isPending} onClick={() => { setPresetOpen(true); preset.mutate(draft); }}>{t("preset")}</Button></>}>
    {errors.length > 0 && <Fold title={t("checks")} aside={String(errors.length)}><Alert color="gray"><Stack gap={4}>{errors.map((issue, index) => <Text size="sm" key={index}>{issue.message}</Text>)}</Stack></Alert></Fold>}
    <Tabs value={tab} onChange={setTab} keepMounted={false}>
      {/* The two views on the left; on the right, which file the editor shows */}
      <Group justify="space-between" gap="md" className="ows-physics-tabs">
        <GlideTabsList><Tabs.Tab value="namelists">{t("namelists")}</Tabs.Tab><Tabs.Tab value="files">{t("preview")}</Tabs.Tab></GlideTabsList>
        {tab === "namelists" && <Tabs value={file} onChange={(value) => value && setFile(value as NamelistFile)}><GlideTabsList className="ows-file-tabs" aria-label="namelist"><Tabs.Tab value="namelist.input">namelist.input</Tabs.Tab><Tabs.Tab value="namelist.wps">namelist.wps</Tabs.Tab></GlideTabsList></Tabs>}
      </Group>
      <Tabs.Panel value="namelists" pt="lg">
        <NamelistEditor caseId={caseId} draft={draft} update={update} structured={structured} file={file} />
      </Tabs.Panel>
      <Tabs.Panel value="files" pt="lg"><Section help="namelists">
        <QueryView query={texts}>{(files) => <FoldGroup>{Object.entries(files).map(([name, text]) => <Accordion.Item value={name} key={name}><Accordion.Control><Group justify="space-between" gap="sm" pr="sm"><Text size="sm" fw={600} ff="monospace">{name}</Text>{datesOf(name) && <Text size="xs" c="dimmed" className="ows-num ows-file-dates">{datesOf(name)}</Text>}</Group></Accordion.Control><FoldPanel><Stack><Group><Button size="xs" variant="light" onClick={() => void copy(text)}>{t("copy")}</Button><Button size="xs" variant="default" onClick={() => downloadText(text, name, "text/plain;charset=utf-8")}>{t("download")}</Button></Group><Code block style={{ maxHeight: 480, overflow: "auto" }}>{text}</Code></Stack></FoldPanel></Accordion.Item>)}</FoldGroup>}</QueryView>{Boolean(copyError) && <ErrorState error={copyError} />}
      </Section></Tabs.Panel>
    </Tabs>
    <Window opened={presetOpen} onClose={() => setPresetOpen(false)} title={t("preset")} size="lg"><Stack gap="lg">{preset.isPending ? <LoadingState /> : preset.error ? <ErrorState error={preset.error} /> : preset.data && <>{(["physics", "dynamics"] as const).map((g) => <Stack gap={2} key={g}><Text fw={600}>{t(g)}</Text>{Object.entries(preset.data[g]).map(([name, value]) => <Text size="xs" ff="monospace" key={name}>{name}: {formatNamelistValue(draft[g][name])} → {formatNamelistValue(value)}</Text>)}</Stack>)}<WindowActions><Button onClick={() => { const proposed = preset.data; if (proposed) update((c) => { c.physics = structuredClone(proposed.physics); c.dynamics = structuredClone(proposed.dynamics); }); setPresetOpen(false); }}>{t("apply")}</Button></WindowActions></>}</Stack></Window>
    <NamelistImport draft={draft} opened={importOpen} onClose={() => setImportOpen(false)} onApply={replace} />
  </Page>;
}
