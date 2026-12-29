/**
 * The scene of the projects page (scene.ts) as a part of the page. It is made once and kept as long as
 * the application is open: here it is given the projects and its words in the language of the interface, and
 * what it shows is said again as plain text, for who does not see it and where the browser cannot draw it.
 * The other pages have it behind their head (PageScene), with the block of the project on its overview.
 */
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { caseKeys, casesApi } from "../../api/cases";
import type { CaseSummary } from "../../api/types";
import { hidesPage } from "../../app/opening";
import { defineMessages, useFormat, useT } from "../../i18n";
import { common } from "../../i18n/common";
import { previousRoute } from "../../router";
import { Scene, type Seen } from "./scene";
import type { Project, Words } from "./stage";

const messages = defineMessages({
  en: {
    projects: "Projects",
    turbines: "{n|# turbine|# turbines}",
    domains: "{n|# domain|# domains}",
    empty: "No project yet",
    importing: "Importing {name}",
    searchLabel: "Search for a project",
  },
  fr: {
    projects: "Projets",
    turbines: "{n|# éolienne|# éoliennes}",
    domains: "{n|# domaine|# domaines}",
    empty: "Aucun projet",
    importing: "Import de {name}",
    searchLabel: "Rechercher un projet",
  },
});

function useWords(): Words {
  const t = useT(messages);
  const tc = useT(common);
  const f = useFormat();
  return useMemo(
    () => ({
      projects: t("projects"),
      month: ({ start }) => f.month(start),
      dates: ({ start, end }) => f.period(start, end),
      numbers: ({ turbines, domains }) =>
        [turbines > 0 && t("turbines", { n: turbines }), domains > 0 && t("domains", { n: domains })]
          .filter(Boolean)
          .join("   "),
      state: ({ last_run_state: state }) => (state === "succeeded" ? "" : tc(`state.${state}`)),
      empty: t("empty"),
      importing: (name) => t("importing", { name }),
      search: tc("search"),
      searchLabel: t("searchLabel"),
      none: tc("none"),
    }),
    [t, tc, f],
  );
}

/** The project opened last, which the page shows first */
const LAST = "ows.home.last";
function lastOpened(): string | null {
  try {
    return window.localStorage.getItem(LAST);
  } catch {
    return null;
  }
}
function remember(id: string) {
  try {
    window.localStorage.setItem(LAST, id);
  } catch {
    // storage unavailable: the first project of the list
  }
}

/** The project whose pages have just been left, if any */
function justLeft(): string | null {
  const [first, id] = previousRoute().split("?")[0].split("/").filter(Boolean).map(decodeURIComponent);
  return first === "projects" && id ? id : null;
}

/** The scene, and how many times another may take its place when the graphics card fails it */
let kept: Scene | null = null;
let chances = 3;
const followers = new Set<() => void>();
const follow = (run: () => void) => {
  followers.add(run);
  return () => void followers.delete(run);
};

interface HomeSceneState {
  scene: Scene;
  words: Words;
  seen: Seen;
  /** Another scene takes over */
  renew: (draw: boolean) => void;
}

/** The scene of the page and where it is. */
export function useHomeScene(): HomeSceneState {
  const client = useQueryClient();
  const words = useWords();
  const make = (draw: boolean) =>
    (kept = new Scene(
      words,
      (id) => client.fetchQuery({ queryKey: caseKeys.plans(id), queryFn: () => casesApi.farmPlans(id) }),
      draw,
      lastOpened(),
    ));
  const scene = useSyncExternalStore(follow, () => kept ?? make(true));
  const seen = useSyncExternalStore(scene.subscribe, scene.snapshot);
  const renew = (draw: boolean) => {
    kept?.dispose();
    make(draw && chances-- > 0);
    followers.forEach((run) => run());
  };
  return { scene, words, seen, renew };
}

/** `menu`: the actions of a project, shown under its name; `onChoose`: it is about to open, with the name shown here; `onOpen`: its page can come. */
export function HomeScene({
  state: { scene, words, seen, renew },
  projects,
  menu,
  onChoose,
  onOpen,
}: {
  state: HomeSceneState;
  projects: CaseSummary[] | undefined;
  menu: (project: Project) => ReactNode;
  onChoose: (project: Project, name: HTMLElement | null) => void;
  onOpen: (project: Project) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const calls = useRef({ onChoose, onOpen, renew });
  useLayoutEffect(() => {
    calls.current = { onChoose, onOpen, renew };
  });
  useLayoutEffect(() => scene.speak(words), [scene, words]);
  useLayoutEffect(() => {
    if (projects) scene.update(projects);
  }, [scene, projects]);
  useLayoutEffect(() => {
    const frame = host.current!,
      page = frame.closest<HTMLElement>(".ows-home-page")!,
      from = justLeft();
    if (from) remember(from);
    scene.attach({
      frame,
      page,
      over: [...page.querySelectorAll<HTMLElement>(".ows-page-head, .ows-home-dock")],
      from,
      hidden: hidesPage(),
      choose: (project, name) => {
        remember(project.id);
        calls.current.onChoose(project, name);
      },
      open: (project) => calls.current.onOpen(project),
      renew: (draw) => calls.current.renew(draw),
    });
    return () => scene.detach();
  }, [scene]);

  const { at, project, coming } = seen;
  const facts = project && [words.dates(project), words.numbers(project), words.state(project)].filter(Boolean);
  return (
    <div ref={host} className="ows-home-backdrop">
      <div className="ows-home-said" role="status">
        {coming !== null ? (
          words.importing(coming)
        ) : at === "home" ? null : facts ? (
          <>
            <b>{project.name}</b>
            {facts.map((fact) => (
              <span key={fact}>{fact}</span>
            ))}
          </>
        ) : projects?.length === 0 ? (
          words.empty
        ) : null}
      </div>
      {project &&
        createPortal(
          <>
            {!scene.draws && (
              <div className="ows-home-facts" aria-hidden>
                {facts?.map((fact) => (
                  <span key={fact}>{fact}</span>
                ))}
              </div>
            )}
            {menu(project)}
          </>,
          scene.actions,
        )}
    </div>
  );
}

/** Behind the head of every other page: the same glass, which goes on as the pages change. */
export function PageScene() {
  const { scene, renew } = useHomeScene();
  const host = useRef<HTMLDivElement>(null),
    call = useRef(renew);
  useLayoutEffect(() => {
    call.current = renew;
  });
  useLayoutEffect(() => {
    scene.stand(host.current!, (draw) => call.current(draw));
    return () => scene.detach();
  }, [scene]);
  return <div ref={host} className="ows-page-scene" aria-hidden="true" />;
}
