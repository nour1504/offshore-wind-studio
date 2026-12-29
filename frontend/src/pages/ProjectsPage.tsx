import { ActionIcon, Button, Menu, SegmentedControl, Select, Stack, TextInput, UnstyledButton } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { IconFolderPlus } from "@tabler/icons-react";
import { type ReactNode, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { casesApi, useCases, useCreateCase, useDeleteCase } from "../api/cases";
import { defineMessages, useT } from "../i18n";
import { common } from "../i18n/common";
import { DURATION } from "../motion";
import { leaves } from "../nameFlight";
import { navigate, prepare } from "../router";
import { Glide, useGlide } from "../ui/Glide";
import { GlyphChevronLeft, GlyphCopy, GlyphDots, GlyphDownload, GlyphTrash } from "../ui/icons";
import { Confirm } from "../ui/Inputs";
import { Page, type PageAbout } from "../ui/Page";
import { QueryView } from "../ui/States";
import { Window, WindowActions } from "../ui/Window";
import { HomeScene, useHomeScene } from "./home/HomeScene";
import type { Project } from "./home/stage";
import { standOf } from "./project/overview/ProjectBlock";
import { exportProject, ImportProjectButton, transferMessages } from "./projects/ProjectTransfer";

/** The help of the page, opened from its emblem: plain text, then what it writes. */
const ABOUT: PageAbout = {
  fr: {
    text: "Tous les projets : en créer un, les ouvrir, les dupliquer, les exporter ou en importer un. Aucune variable de namelist ici.",
  },
  en: {
    text: "All the projects: create one, open them, duplicate or export them, or import one. No namelist variable here.",
  },
};

const messages = defineMessages({
  en: {
    new: "New project",
    newTitle: "New project",
    name: "Name",
    template: "Start from",
    blank: "Blank project",
    copy: "Copy of a project",
    copyOf: "{name} (copy)",
    created: "Project created",
    deleted: "Project deleted",
    deleteText: "With its calculations; the input data stay.",
  },
  fr: {
    new: "Nouveau projet",
    newTitle: "Nouveau projet",
    name: "Nom",
    template: "À partir de",
    blank: "Projet vierge",
    copy: "Copie d'un projet",
    copyOf: "{name} (copie)",
    created: "Projet créé",
    deleted: "Projet supprimé",
    deleteText: "Avec ses calculs ; les données d'entrée restent.",
  },
});

/** Duplicate, export, delete (with confirmation): the actions of a project, under its name. */
function ProjectMenu({ project, onDuplicate }: { project: Project; onDuplicate: () => void }) {
  const t = useT(messages);
  const tc = useT(common);
  const tt = useT(transferMessages);
  const { mutate: remove } = useDeleteCase();
  return (
    <Confirm
      title={tc("confirmDelete.title", { name: project.name })}
      text={t("deleteText")}
      confirmLabel={tc("delete")}
      color="red"
      // the window closes first: the project is then seen to go
      onConfirm={() =>
        window.setTimeout(
          () =>
            remove(project.id, {
              onSuccess: () => notifications.show({ message: t("deleted") }),
              onError: (e) => notifications.show({ color: "red", message: e.message }),
            }),
          DURATION.dialog,
        )
      }
    >
      {(confirm) => (
        <Menu position="bottom" withinPortal>
          <Menu.Target>
            <ActionIcon variant="subtle" color="gray" size="lg" aria-label={`${project.name}: actions`}>
              <GlyphDots size={20} />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item leftSection={<GlyphCopy size={16} />} onClick={onDuplicate}>
              {tc("duplicate")}
            </Menu.Item>
            <Menu.Item leftSection={<GlyphDownload size={16} />} onClick={() => exportProject(project.id)}>
              {tt("export")}
            </Menu.Item>
            <Menu.Item color="red" leftSection={<GlyphTrash size={16} />} onClick={confirm}>
              {tc("delete")}
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      )}
    </Confirm>
  );
}

interface DockItem {
  ref: (node: HTMLElement | null) => void;
  className: string;
  onPointerEnter: () => void;
  onFocus: () => void;
}

/** The two ways to add a project, side by side at the foot of the page, on its axis: a mark glides under the
    one that is pointed at. */
function Dock({ children }: { children: (item: (key: string) => DockItem) => ReactNode }) {
  const glide = useGlide();
  const [aimed, setAimed] = useState<string | null>(null);
  const [on, setOn] = useState(false);
  const aim = (key: string) => {
    setAimed(key);
    setOn(true);
  };
  const item = (key: string): DockItem => ({
    ref: glide.item(key),
    className: "ows-home-act",
    onPointerEnter: () => aim(key),
    onFocus: () => aim(key),
  });
  return (
    <div
      className="ows-home-dock"
      ref={glide.parent}
      data-aimed={on || undefined}
      onPointerLeave={() => setOn(false)}
      onBlur={() => setOn(false)}
    >
      <Glide glide={glide} active={aimed} className="ows-home-dock-mark" />
      {children(item)}
    </div>
  );
}

const pageOf = ({ id }: Project) => `projects/${id}/overview`;

export default function ProjectsPage() {
  const t = useT(messages);
  const tc = useT(common);
  const cases = useCases();
  const create = useCreateCase();
  const home = useHomeScene();
  const { scene, seen } = home;
  const [opened, { open, close }] = useDisclosure(false);
  const [name, setName] = useState("");
  const [template, setTemplate] = useState<string | null>(null);
  const [from, setFrom] = useState<"blank" | "copy">("blank");
  // The project that opens: the head of its page, laid out but not seen, tells its name where to go
  const [next, setNext] = useState<string | null>(null);
  const ahead = useRef<HTMLDivElement>(null);
  // At the blades, the name of the application goes back to the word
  const away = seen.at === "blades",
    importing = seen.coming !== null;

  const startNew = (source?: Project) => {
    setFrom(source ? "copy" : "blank");
    setTemplate(source?.id ?? cases.data?.[0]?.id ?? null);
    setName(source ? t("copyOf", { name: source.name }) : "");
    open();
  };

  const submit = async () => {
    if (from === "copy" && !template) return;
    try {
      const source = from === "blank" || !template ? await casesApi.blank() : await casesApi.get(template);
      const { id } = await create.mutateAsync({ ...source, name: name.trim() });
      notifications.show({ color: "teal", message: t("created") });
      close();
      navigate(`projects/${id}/overview`);
    } catch (error) {
      notifications.show({ color: "red", title: tc("error"), message: (error as Error).message });
    }
  };

  return (
    <Page
      title={
        <button
          type="button"
          className="ows-home-title"
          data-back={away || undefined}
          disabled={!away || importing}
          onClick={() => scene.go("home")}
        >
          <GlyphChevronLeft size={20} aria-hidden={!away} aria-label={tc("back")} />
          {tc("app")}
        </button>
      }
      className="ows-home-page"
      about={ABOUT}
      emblem={scene.draws ? () => scene.helped() : undefined}
    >
      <HomeScene
        state={home}
        projects={cases.data}
        onChoose={(project, name) => {
          prepare(pageOf(project));
          flushSync(() => setNext(project.name));
          const page = ahead.current;
          scene.aim(
            standOf(
              document.querySelector(".ows-home-backdrop"),
              page?.querySelector<HTMLElement>(".ows-hero-slot") ?? null,
            ),
          );
          leaves(name, page?.querySelector<HTMLElement>(".ows-letters"));
        }}
        onOpen={(project) => navigate(pageOf(project))}
        menu={(project) => <ProjectMenu key={project.id} project={project} onDuplicate={() => startNew(project)} />}
      />
      {next !== null && (
        <div ref={ahead} className="ows-home-ahead" inert>
          <Page title={next} className="ows-overview" hero={<div className="ows-hero-slot" />}>
            {null}
          </Page>
        </div>
      )}
      <Dock>
        {(item) => (
          <>
            <ImportProjectButton receiver={scene} busy={importing} {...item("import")} />
            <UnstyledButton disabled={importing} onClick={() => startNew()} {...item("new")}>
              <IconFolderPlus size={20} stroke={1.7} />
              {t("new")}
            </UnstyledButton>
          </>
        )}
      </Dock>
      {/* The scene shows the projects, and waits for them; here, why they are not there */}
      {cases.isError && (
        <div className="ows-home-error">
          <QueryView query={cases} loading={null}>
            {() => null}
          </QueryView>
        </div>
      )}

      <Window opened={opened} onClose={close} title={t("newTitle")}>
        <Stack gap="lg">
          <TextInput
            label={t("name")}
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            data-autofocus
            required
          />
          {(cases.data?.length ?? 0) > 0 && (
            <SegmentedControl
              value={from}
              onChange={(value) => setFrom(value)}
              data={[
                { value: "blank", label: t("blank") },
                { value: "copy", label: t("copy") },
              ]}
            />
          )}
          {from === "copy" && (
            <Select
              label={t("template")}
              value={template}
              onChange={setTemplate}
              allowDeselect={false}
              data={(cases.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
            />
          )}
          <WindowActions onCancel={close}>
            <Button
              onClick={() => void submit()}
              loading={create.isPending}
              disabled={!name.trim() || (from === "copy" && !template)}
            >
              {tc("create")}
            </Button>
          </WindowActions>
        </Stack>
      </Window>
    </Page>
  );
}
