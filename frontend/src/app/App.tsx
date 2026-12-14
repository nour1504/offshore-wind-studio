import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { Component, type ComponentType, type ErrorInfo, lazy, type ReactNode, Suspense, useEffect, useLayoutEffect } from "react";

import { caseKeys, casesApi } from "../api/cases";
import { docPage, docsApi } from "../api/docs";
import { observationKeys, observationsApi } from "../api/observations";
import { physicsKeys } from "../api/physics";
import { resultKeys, resultsApi } from "../api/results";
import { runKeys, runsApi } from "../api/runs";
import { keys as systemKeys, systemApi } from "../api/system";
import { whenIdle } from "../motion";
import { setPreparer, useRoute } from "../router";
import { ErrorState, LoadingState } from "../ui/States";
import { CaseDraftProvider, useDraft } from "./CaseDraft";
import { Layout } from "./Layout";
import type { ProjectSection } from "./sections";

type PageModule = { default: ComponentType };

// Each page is its own chunk, loaded when first opened
const projectPages: Record<ProjectSection, () => Promise<PageModule>> = {
  overview: () => import("../pages/project/OverviewPage"),
  data: () => import("../pages/project/DataPage"),
  domains: () => import("../pages/project/DomainsPage"),
  farms: () => import("../pages/project/FarmsPage"),
  turbines: () => import("../pages/project/TurbinesPage"),
  physics: () => import("../pages/project/PhysicsPage"),
  outputs: () => import("../pages/project/OutputsPage"),
  run: () => import("../pages/project/RunPage"),
  results: () => import("../pages/project/ResultsPage"),
  explorer: () => import("../pages/project/ExplorerPage"),
  analyses: () => import("../pages/project/AnalysesPage"),
  export: () => import("../pages/project/ExportPage"),
  media: () => import("../pages/project/MediaPage"),
};

const globalPages: Record<string, () => Promise<PageModule>> = {
  projects: () => import("../pages/ProjectsPage"),
  compute: () => import("../pages/ComputePage"),
  observations: () => import("../pages/ObservationsPage"),
  help: () => import("../pages/HelpPage"),
  settings: () => import("../pages/SettingsPage"),
};

/** Once a project is open, its other pages are loaded in the background, one at a time while the
    window has nothing else to do: the first opening of a page with a map then no longer reads the
    map's code during the page's transition (it stuttered). */
let warmed = false;
function warmProjectPages() {
  if (warmed) return;
  warmed = true;
  const keys = Object.keys(projectPages) as ProjectSection[];
  const next = () => {
    const key = keys.shift();
    if (key) whenIdle(() => void loadPage(`project/${key}`, projectPages[key]).catch(() => undefined).finally(next));
  };
  window.setTimeout(next, 1500);
}

// Pages whose code is read: shown at once, with no placeholder in between. A page first shown while
// it loads keeps its lazy component, so that it is never made twice
const pages = new Map<string, ComponentType>();
async function loadPage(key: string, load: () => Promise<PageModule>): Promise<PageModule> {
  const module = await load();
  if (!pages.has(key)) pages.set(key, module.default);
  return module;
}
function page(key: string, load: () => Promise<PageModule>): ComponentType {
  let component = pages.get(key);
  if (!component) {
    component = lazy(load);
    pages.set(key, component);
  }
  return component;
}

/** The pages that show the outputs of a run */
const OUTPUTS = new Set(["results", "explorer", "analyses", "export"]);

/** The longest the page on screen stays while the next one gets ready; then the next one shows what
    it has. */
const PATIENCE = 2500;

/** What a route needs before it shows: its code, its project, and what it first shows of the server. */
function prepareRoute(client: QueryClient, route: string): Promise<unknown> | null {
  const [path, query = ""] = route.split("?");
  const [first = "projects", second, third] = path.split("/").filter(Boolean).map(decodeURIComponent);
  const waits: Promise<unknown>[] = [];
  /** Asks what is not known yet, then what follows from it */
  const need = <T,>(key: readonly unknown[], ask: () => Promise<T>, then?: (data: T) => void | Promise<unknown>) => {
    const known = client.getQueryData<T>(key);
    if (known !== undefined) return void then?.(known);
    waits.push(client.fetchQuery({ queryKey: key, queryFn: ask, retry: false }).then((data) => then && again(() => then(data))));
  };
  /** What is asked once something has arrived is waited for too */
  const again = (run: () => void) => {
    const before = waits.length;
    run();
    return Promise.all(waits.slice(before));
  };
  if (first === "projects" && second) {
    const section = (third && third in projectPages ? third : "overview") as ProjectSection;
    if (!pages.has(`project/${section}`)) waits.push(loadPage(`project/${section}`, projectPages[section]));
    need(caseKeys.one(second), () => casesApi.get(second), (project) => {
      if (section === "turbines" || section === "farms") need(caseKeys.catalog, casesApi.turbineCatalog);
      if (section !== "physics") return;
      need(caseKeys.schema, casesApi.namelistSchema);
      need(physicsKeys.structured(project), () => casesApi.structuredNamelists(project));
    });
    if (section === "overview" || section === "media" || OUTPUTS.has(section)) need(runKeys.history(second), () => runsApi.history(second), (runs) => {
      const run = new URLSearchParams(query).get("run");
      if (runs.length && OUTPUTS.has(section)) need(resultKeys.summary(second, run), () => resultsApi.summary(second, run));
    });
  } else {
    const key = first in globalPages ? first : "projects", lang = document.documentElement.lang;
    if (!pages.has(key)) waits.push(loadPage(key, globalPages[key]));
    if (key === "projects") need(caseKeys.list, casesApi.list);
    if (key === "observations") need(observationKeys.datasets, observationsApi.datasets);
    if (key === "compute") need(systemKeys.profiles, systemApi.profiles);
    if (key === "help") {
      if (second) need(docPage(second, lang).queryKey, () => docsApi.page(second, lang));
      else need(["docs", lang], () => docsApi.index(lang));
    }
  }
  if (!waits.length) return null;
  return Promise.race([Promise.allSettled(waits), new Promise((done) => window.setTimeout(done, PATIENCE))]);
}

class Boundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  componentDidUpdate(previous: { resetKey: string }) {
    if (previous.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render() {
    return this.state.error ? <ErrorState error={this.state.error} /> : this.props.children;
  }
}

function ProjectPage({ section }: { section: ProjectSection }) {
  const draft = useDraft();
  useEffect(() => {
    if (draft.draft) warmProjectPages();
  }, [draft.draft]);
  if (draft.loading || (!draft.draft && !draft.error)) return <LoadingState rows={6} />;
  if (draft.error) return <ErrorState error={draft.error} />;
  const Page = page(`project/${section}`, projectPages[section]);
  return <Page />;
}

export function App() {
  const route = useRoute();
  const client = useQueryClient();
  useLayoutEffect(() => setPreparer((next) => prepareRoute(client, next)), [client]);
  const [first = "projects", second, third] = route.segments;
  const resetKey = route.segments.join("/");

  if (first === "projects" && second) {
    const section = (third && third in projectPages ? third : "overview") as ProjectSection;
    return (
      <CaseDraftProvider key={second} caseId={second}>
        <Layout caseId={second} section={section}>
          <Boundary resetKey={resetKey}>
            <Suspense fallback={<LoadingState rows={6} />}>
              <ProjectPage section={section} />
            </Suspense>
          </Boundary>
        </Layout>
      </CaseDraftProvider>
    );
  }

  const key = first in globalPages ? first : "projects";
  const Page = page(key, globalPages[key]);
  return (
    <Layout caseId={null} section={key}>
      <Boundary resetKey={resetKey}>
        <Suspense fallback={<LoadingState rows={6} />}>
          <Page />
        </Suspense>
      </Boundary>
    </Layout>
  );
}
