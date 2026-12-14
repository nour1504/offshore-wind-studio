import { ActionIcon, Anchor, Group, Stack, Text, Tooltip } from "@mantine/core";
import { IconExternalLink, IconHelpCircle } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { docPage, useDocPage } from "../api/docs";
import { defineMessages, useLang, useT } from "../i18n";
import { whenResting } from "../motion";
import { Link } from "../router";
import { Markdown } from "./Markdown";
import { ErrorState, LoadingState } from "./States";
import { Window } from "./Window";

const messages = defineMessages({
  en: {
    open: "Help on this topic",
    full: "Open in the Help tab",
    related: "Related topics",
    missing: "This help topic is not available yet.",
  },
  fr: {
    open: "Aide sur ce sujet",
    full: "Ouvrir dans l'onglet Aide",
    related: "Sujets liés",
    missing: "Ce sujet d'aide n'est pas encore disponible.",
  },
});

const HelpContext = createContext<(topic: string) => void>(() => undefined);

/** Contextual help: a window showing one documentation topic without leaving the page. */
export function HelpProvider({ children }: { children: ReactNode }) {
  const [topic, setTopic] = useState<string | null>(null);
  const { lang } = useLang();
  const t = useT(messages);
  const page = useDocPage(topic, lang);
  const open = useCallback((id: string) => setTopic(id), []);
  const value = useMemo(() => open, [open]);

  return (
    <HelpContext.Provider value={value}>
      {children}
      <Window
        opened={topic !== null}
        onClose={() => setTopic(null)}
        size="xl"
        title={page.data?.title ?? t("open")}
      >
        {page.isLoading && <LoadingState rows={6} />}
        {page.error ? (
          (page.error as { status?: number }).status === 404 ? (
            <Text c="dimmed">{t("missing")}</Text>
          ) : (
            <ErrorState error={page.error} />
          )
        ) : null}
        {page.data && (
          <Stack gap="md">
            <Markdown text={page.data.markdown} />
            {page.data.related.length > 0 && (
              <Stack gap={4}>
                <Text fw={600} size="sm">
                  {t("related")}
                </Text>
                {page.data.related.map((r) => (
                  <Anchor key={r.id} size="sm" onClick={() => setTopic(r.id)}>
                    {r.title}
                  </Anchor>
                ))}
              </Stack>
            )}
            <Group>
              <Anchor component={Link} to={`help/${topic}`} size="sm" onClick={() => setTopic(null)}>
                <Group gap={4}>
                  {t("full")} <IconExternalLink size={14} />
                </Group>
              </Anchor>
            </Group>
          </Stack>
        )}
      </Window>
    </HelpContext.Provider>
  );
}

function useHelp(): (topic: string) => void {
  return useContext(HelpContext);
}

/** A small "?" next to a title or field that opens the matching help topic. */
export function HelpLink({ topic, size = 18 }: { topic: string; size?: number }) {
  const openHelp = useHelp();
  const client = useQueryClient();
  const { lang } = useLang();
  const t = useT(messages);
  // Read in advance: the window opens with its text, instead of growing again once it arrives
  useEffect(() => whenResting(performance.now(), () => void client.prefetchQuery(docPage(topic, lang))), [client, topic, lang]);
  return (
    <Tooltip label={t("open")}>
      <ActionIcon variant="subtle" color="gray" size="sm" aria-label={t("open")} onClick={() => openHelp(topic)}>
        <IconHelpCircle size={size} stroke={1.6} />
      </ActionIcon>
    </Tooltip>
  );
}
