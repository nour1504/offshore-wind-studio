import { FileButton, UnstyledButton, type UnstyledButtonProps } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconFileImport } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { type ComponentProps, useRef } from "react";

import { caseKeys, casesApi } from "../../api/cases";
import { ApiError } from "../../api/client";
import { defineMessages, useT } from "../../i18n";
import { common } from "../../i18n/common";

export const transferMessages = defineMessages({
  en: {
    import: "Import a project",
    export: "Export",
    imported: "Project imported: {name}",
    folders: "Weather files not found on this computer: {folders}. Choose them again in Period and data.",
    invalid: "This file is not an Offshore Wind Studio project",
  },
  fr: {
    import: "Importer un projet",
    export: "Exporter",
    imported: "Projet importé : {name}",
    folders:
      "Fichiers météo introuvables sur cet ordinateur : {folders}. Les choisir à nouveau dans Période et données.",
    invalid: "Ce fichier n'est pas un projet Offshore Wind Studio",
  },
});

/** Saves the project as a file (.owstudio.zip), through the browser's or the window's download. */
export function exportProject(caseId: string) {
  const link = document.createElement("a");
  link.href = `/api/cases/${encodeURIComponent(caseId)}/export`;
  link.download = "";
  document.body.append(link);
  link.click();
  link.remove();
}

/** What shows a project on its way, from the choice of its file until it has its place in the list */
interface Receiver {
  importing: (name: string) => void;
  /** The project is in the list (its id), or could not be read: resolves once this is shown. */
  imported: (id: string | null) => Promise<void>;
}

/** Imports a project exported by the application (.zip) or a case.yaml; `busy` while one is on its way. */
export function ImportProjectButton({
  receiver,
  busy,
  ...props
}: { receiver: Receiver; busy: boolean } & UnstyledButtonProps & ComponentProps<"button">) {
  const t = useT(transferMessages);
  const tc = useT(common);
  const client = useQueryClient();
  // The same file can be chosen twice in a row
  const reset = useRef<() => void>(null);
  const receive = async (file: File | null) => {
    reset.current?.();
    if (!file) return;
    receiver.importing(file.name.replace(/(\.owstudio)?\.(zip|ya?ml)$/i, ""));
    try {
      const { id, name, missing_folders: folders } = await casesApi.import(file);
      await client.invalidateQueries({ queryKey: caseKeys.list });
      await receiver.imported(id);
      notifications.show({ color: "teal", message: t("imported", { name }) });
      if (folders.length)
        notifications.show({ color: "gray", autoClose: false, message: t("folders", { folders: folders.join(", ") }) });
    } catch (error) {
      void receiver.imported(null);
      const refused = error instanceof ApiError && error.status === 422;
      notifications.show({
        color: "red",
        title: refused ? t("invalid") : tc("error"),
        message: (error as Error).message,
      });
    }
  };
  return (
    <FileButton onChange={(file) => void receive(file)} accept=".zip,.yaml,.yml" resetRef={reset}>
      {({ onClick }) => (
        <UnstyledButton {...props} onClick={onClick} disabled={busy}>
          <IconFileImport size={20} stroke={1.7} />
          {t("import")}
        </UnstyledButton>
      )}
    </FileButton>
  );
}
