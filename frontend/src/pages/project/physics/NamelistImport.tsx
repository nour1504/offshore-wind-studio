import { Alert, Button, FileButton, Group, List, ScrollArea, Stack, Table, Tabs, Text, Textarea } from "@mantine/core";
import { useMemo, useState } from "react";

import { useNamelistImport } from "../../../api/cases";
import type { Case } from "../../../api/types";
import { defineMessages, useT } from "../../../i18n";
import { ExampleFile } from "../../../ui/ExampleFile";
import { GlideTabsList } from "../../../ui/GlideTabs";
import { Confirm, FieldLabel } from "../../../ui/Inputs";
import { ErrorState } from "../../../ui/States";
import { Window, WindowActions } from "../../../ui/Window";

export const importMessages = defineMessages({
  en: {
    button: "Import",
    title: "Import namelists",
    readFile: "Open a text file",
    examine: "Review changes",
    changes: "{n|One setting changes|# settings change}",
    nothing: "Nothing changes",
    raw: "{n|One namelist value kept as written|# namelist values kept as written}",
    show: "Show",
    hide: "Hide",
    setting: "Setting",
    before: "Now",
    after: "Imported",
    warnings: "{n|One note on the import|# notes on the import}",
    apply: "Apply to the draft",
    confirm: "Apply the imported namelists?",
    confirmText: "They replace the draft's values; nothing is saved yet.",
    fileError: "The text file could not be read.",
    stale: "Project or text changed: check again before applying.",
  },
  fr: {
    button: "Importer",
    title: "Importer des namelists",
    readFile: "Ouvrir un fichier texte",
    examine: "Voir les changements",
    changes: "{n|Un réglage change|# réglages changent}",
    nothing: "Rien ne change",
    raw: "{n|Une valeur des namelists gardée telle quelle|# valeurs des namelists gardées telles quelles}",
    show: "Voir",
    hide: "Masquer",
    setting: "Réglage",
    before: "Actuel",
    after: "Importé",
    warnings: "{n|Une remarque sur l'import|# remarques sur l'import}",
    apply: "Appliquer au brouillon",
    confirm: "Appliquer les namelists importées ?",
    confirmText: "Elles remplacent les valeurs du brouillon ; rien n'est encore enregistré.",
    fileError: "Le fichier texte n'a pas pu être lu.",
    stale: "Projet ou texte modifié : vérifier à nouveau avant d'appliquer.",
  },
});
/** The settings of the interface an import can change, then the raw namelist values it keeps */
const MAIN = ["period", "grid", "physics", "dynamics"] as const;
const RAW = ["namelist_input", "namelist_wps"] as const;
type Change = { path: string; now: string; imported: string };

/** Every value of a part, by its path (grid.domains[2].e_we); empty and missing are alike */
function leaves(value: unknown, path: string, out: Map<string, string>): void {
  if (value === null || value === undefined) return;
  if (typeof value === "object") {
    const entries: [string, unknown][] = Array.isArray(value)
      ? value.map((item, index) => [`${path}[${index + 1}]`, item])
      : Object.entries(value).map(([key, item]) => [`${path}.${key}`, item]);
    for (const [key, item] of entries) leaves(item, key, out);
  } else if (typeof value === "string") {
    // 2025-10-01T00:00:00 and 2025-10-01T00:00:00Z are the same instant (UTC)
    out.set(path, value.replace(/^(\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?)(?:\.0+)?(?:Z|[+-]00:?00)$/, "$1"));
  } else out.set(path, JSON.stringify(value));
}

/** The values an import changes in these parts, with their value now and the imported one */
function changes(now: Case, imported: Case, sections: readonly string[]): Change[] {
  const a = new Map<string, string>();
  const b = new Map<string, string>();
  for (const section of sections) {
    leaves((now as unknown as Record<string, unknown>)[section], section, a);
    leaves((imported as unknown as Record<string, unknown>)[section], section, b);
  }
  return [...new Set([...a.keys(), ...b.keys()])]
    .map((path) => ({ path, now: a.get(path) ?? "–", imported: b.get(path) ?? "–" }))
    .filter((row) => row.now !== row.imported);
}

function ChangeTable({ rows, labels }: { rows: Change[]; labels: [string, string, string] }) {
  return (
    <ScrollArea.Autosize mah={280} type="auto" offsetScrollbars="present">
      <Table fz="sm" verticalSpacing={6}>
        <Table.Thead>
          <Table.Tr>
            {labels.map((label) => (
              <Table.Th key={label}>{label}</Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((row) => (
            <Table.Tr key={row.path}>
              <Table.Td ff="monospace">
                {row.path.replace(/^namelist_input\./, "").replace(/^namelist_wps\./, "wps · ")}
              </Table.Td>
              <Table.Td>{row.now}</Table.Td>
              <Table.Td fw={600}>{row.imported}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </ScrollArea.Autosize>
  );
}

export function NamelistImport({
  draft,
  opened,
  onClose,
  onApply,
}: {
  draft: Case;
  opened: boolean;
  onClose: () => void;
  onApply: (proposed: Case) => void;
}) {
  const t = useT(importMessages);
  const imported = useNamelistImport();
  const [input, setInput] = useState("");
  const [wps, setWps] = useState("");
  const [fileError, setFileError] = useState(false);
  const current =
    imported.data &&
    imported.variables?.input === input &&
    imported.variables?.wps === wps &&
    JSON.stringify(imported.variables?.case) === JSON.stringify(draft);
  const main = useMemo(
    () => (current && imported.data ? changes(draft, imported.data.case, MAIN) : []),
    [current, draft, imported.data],
  );
  const raw = useMemo(
    () => (current && imported.data ? changes(draft, imported.data.case, RAW) : []),
    [current, draft, imported.data],
  );
  const [rawShown, setRawShown] = useState(false);
  const labels: [string, string, string] = [t("setting"), t("before"), t("after")];
  return (
    <Window opened={opened} onClose={onClose} title={t("title")} size="xl">
      <Stack gap="lg">
        <Tabs defaultValue="input">
          <GlideTabsList>
            <Tabs.Tab value="input">namelist.input</Tabs.Tab>
            <Tabs.Tab value="wps">namelist.wps</Tabs.Tab>
          </GlideTabsList>
          {(["input", "wps"] as const).map((file) => (
            <Tabs.Panel key={file} value={file} pt="md">
              <Stack>
                <Textarea
                  label={file === "input" ? "namelist.input" : "namelist.wps"}
                  minRows={10}
                  maxRows={18}
                  autosize
                  value={file === "input" ? input : wps}
                  onChange={(event) => {
                    const text = event.currentTarget.value;
                    if (file === "input") setInput(text);
                    else setWps(text);
                    imported.reset();
                  }}
                  className="ows-code-field"
                />
                <Group>
                  <FileButton
                    accept=".input,.wps,.txt,.nml"
                    onChange={(chosen) => {
                      if (chosen)
                        void chosen
                          .text()
                          .then((text) => {
                            if (file === "input") setInput(text);
                            else setWps(text);
                            imported.reset();
                            setFileError(false);
                          })
                          .catch(() => setFileError(true));
                    }}
                  >
                    {(props) => (
                      <Button {...props} variant="default" size="xs">
                        {t("readFile")}
                      </Button>
                    )}
                  </FileButton>
                  <ExampleFile
                    files={[file === "input" ? "namelist.input" : "namelist.wps"]}
                    onUse={(text) => {
                      if (file === "input") setInput(text);
                      else setWps(text);
                      imported.reset();
                    }}
                  />
                </Group>
              </Stack>
            </Tabs.Panel>
          ))}
        </Tabs>
        {fileError && <Alert color="red">{t("fileError")}</Alert>}
        {imported.error && <ErrorState error={imported.error} />}
        {imported.data && !current && <Alert color="orange">{t("stale")}</Alert>}
        {current && (
          <>
            {main.length + raw.length === 0 && <Text fw={600}>{t("nothing")}</Text>}
            {main.length > 0 && (
              <>
                <Text fw={600}>{t("changes", { n: main.length })}</Text>
                <ChangeTable rows={main} labels={labels} />
              </>
            )}
            {raw.length > 0 && (
              <>
                <Group justify="space-between" wrap="nowrap">
                  <Text size="sm" c="dimmed">
                    {t("raw", { n: raw.length })}
                  </Text>
                  <Button size="xs" variant="default" onClick={() => setRawShown((shown) => !shown)}>
                    {t(rawShown ? "hide" : "show")}
                  </Button>
                </Group>
                {rawShown && <ChangeTable rows={raw} labels={labels} />}
              </>
            )}
            {imported.data.warnings.length > 0 && (
              <Text size="sm" c="dimmed">
                <FieldLabel
                  label={t("warnings", { n: imported.data.warnings.length })}
                  info={
                    <List size="sm" spacing={4}>
                      {imported.data.warnings.map((warning, index) => (
                        <List.Item key={index}>{warning}</List.Item>
                      ))}
                    </List>
                  }
                />
              </Text>
            )}
          </>
        )}
        <WindowActions onCancel={onClose}>
          <Button
            variant="default"
            loading={imported.isPending}
            disabled={!input.trim() && !wps.trim()}
            onClick={() => imported.mutate({ case: draft, input, wps })}
          >
            {t("examine")}
          </Button>
          <Confirm
            title={t("confirm")}
            text={t("confirmText")}
            confirmLabel={t("apply")}
            onConfirm={() => {
              if (current) {
                onApply(imported.data.case);
                onClose();
                imported.reset();
              }
            }}
          >
            {(open) => (
              <Button disabled={!current} onClick={open}>
                {t("apply")}
              </Button>
            )}
          </Confirm>
        </WindowActions>
      </Stack>
    </Window>
  );
}
