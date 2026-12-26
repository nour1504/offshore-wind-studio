import "@mantine/core/styles.css";
import "@mantine/notifications/styles.css";
import "maplibre-gl/dist/maplibre-gl.css";
import "./styles.css";
import "./motion.css";

import { type MantineColorScheme, type MantineColorSchemeManager, MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { StrictMode, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

import { setRequestLanguage } from "./api/client";
import { usePatchSettings, useSettings } from "./api/system";
import { makeReady } from "./app/ahead";
import { App, pagesAhead } from "./app/App";
import { playOpening } from "./app/opening";
import { formatsOf, I18nProvider, type Lang } from "./i18n";
import { withViewTransition } from "./motion";
import { cssVariablesResolver, theme } from "./theme";
import { emblemsAhead } from "./ui/emblem3d";
import { installMenuGlide } from "./ui/menuGlide";
import { rehearse, rehearseOpenings } from "./ui/rehearsal";
import { installSurfaces } from "./ui/surfaces";

// First load: the menu entries arrive one after the other (styles.css "ows-booting")
document.documentElement.classList.add("ows-booting");
window.setTimeout(() => document.documentElement.classList.remove("ows-booting"), 1600);

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } },
});

const STORED_LANG = "ows-lang";
const STORED_SCHEME = "ows-color-scheme";

/** Each launch opens in light; a scheme chosen in the window lasts until the window closes. */
const sessionScheme: MantineColorSchemeManager = {
  get(fallback) {
    try {
      const stored = sessionStorage.getItem(STORED_SCHEME);
      return stored === "light" || stored === "dark" || stored === "auto" ? stored : fallback;
    } catch {
      return fallback;
    }
  },
  set(value: MantineColorScheme) {
    try {
      sessionStorage.setItem(STORED_SCHEME, value);
    } catch {
      // storage unavailable: kept until the page is loaded again
    }
  },
  subscribe: () => undefined,
  unsubscribe: () => undefined,
  clear() {
    try {
      sessionStorage.removeItem(STORED_SCHEME);
    } catch {
      // ignore
    }
  },
};

function initialLang(): Lang {
  // Written in the page by the application server from the settings: right from the first image
  const saved = document.documentElement.dataset.savedLang;
  if (saved === "en" || saved === "fr") return saved;
  try {
    const stored = localStorage.getItem(STORED_LANG);
    if (stored === "en" || stored === "fr") return stored;
  } catch {
    // storage unavailable: use the browser language
  }
  return navigator.language.toLowerCase().startsWith("fr") ? "fr" : "en";
}

/** One element: drawn again when the language changes, not with the state of its saving */
const APP = <App />;

/** The language comes from the settings (shared with the server, written in the page at start);
    once chosen in the window, the window's choice prevails (a late answer never brings back the
    former one). Every request carries it, and texts made by the server are asked again in it. */
function Root() {
  const settings = useSettings();
  const { mutate: patchSettings } = usePatchSettings();
  const [lang, setLangState] = useState<Lang>(initialLang);
  const chosen = useRef(false);
  setRequestLanguage(lang);

  useEffect(() => {
    if (!chosen.current && settings.data?.language) setLangState(settings.data.language);
  }, [settings.data?.language]);

  // Messages, checks and file previews made by the server, in the new language (the project
  // itself holds no text of the application: its draft is left alone)
  const shown = useRef(lang);
  useEffect(() => {
    if (shown.current === lang) return;
    shown.current = lang;
    void queryClient.invalidateQueries({ predicate: (query) => !["case", "cases"].includes(String(query.queryKey[0])) });
  }, [lang]);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(STORED_LANG, lang);
    } catch {
      // ignore
    }
  }, [lang]);

  const setLang = useCallback(
    (next: Lang) => {
      chosen.current = true;
      withViewTransition("words", () => setLangState(next));
      patchSettings({ language: next });
    },
    [patchSettings],
  );

  return (
    <I18nProvider lang={lang} setLang={setLang}>
      {APP}
    </I18nProvider>
  );
}

// The browser takes a while to read the first ones: with the launch, not as a page opens
formatsOf(initialLang());
installMenuGlide();
installSurfaces();
// The opening at launch plays over the first page; what is rehearsed out of sight is done under its
// white page before it starts, or once the page rests when there is no opening
void playOpening(rehearse).then((played) => {
  if (!played) rehearseOpenings();
  makeReady(...pagesAhead, ...emblemsAhead);
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} defaultColorScheme="light" colorSchemeManager={sessionScheme}>
        <Notifications position="top-right" limit={4} transitionDuration={240} />
        <QueryClientProvider client={queryClient}>
          <Root />
        </QueryClientProvider>
      </MantineProvider>
    </MotionConfig>
  </StrictMode>,
);
