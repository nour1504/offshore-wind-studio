import { Button, Center, Modal, Stack, Text, Title, Tooltip } from "@mantine/core";
import { useEffect, useState } from "react";

import { post } from "../api/client";
import { useHealth } from "../api/system";
import { defineMessages, useT } from "../i18n";
import { DURATION } from "../motion";
import { GlyphQuit } from "./icons";
import { Letters } from "./Page";
import { Window, WindowActions } from "./Window";

const messages = defineMessages({
  en: {
    quit: "Quit Offshore Wind Studio",
    confirm: "Quit Offshore Wind Studio?",
    confirmText: "Your projects are kept.",
    busy: "A task is running. Wait for it to finish.",
    yes: "Quit",
    closed: "Offshore Wind Studio is closed",
    closedText: "You can close this tab.",
  },
  fr: {
    quit: "Quitter Offshore Wind Studio",
    confirm: "Quitter Offshore Wind Studio ?",
    confirmText: "Les projets sont gardés.",
    busy: "Une tâche est en cours. Attendre la fin.",
    yes: "Quitter",
    closed: "Offshore Wind Studio est fermé",
    closedText: "Cet onglet peut être fermé.",
  },
});

/**
 * Linux without a window toolkit shows the application in the browser. The page tells the
 * local server it is still open (the server stops some time after the last page closes), and
 * offers a Quit button, since closing a browser tab does not stop a program.
 */
/** `onOpen`: told as the question opens (the menu that holds the button closes). */
export function BrowserSession({ onOpen }: { onOpen?: () => void }) {
  const t = useT(messages);
  const health = useHealth();
  const browser = health.data?.mode === "browser";
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    if (!browser || closed) return;
    const beat = () => void post("/api/system/heartbeat").catch(() => undefined);
    beat();
    const timer = window.setInterval(beat, 15_000);
    return () => window.clearInterval(timer);
  }, [browser, closed]);
  if (!browser) return null;
  const quit = async () => {
    try {
      await post("/api/system/quit");
      setAsking(false);
      setClosed(true);
    } catch {
      setBusy(true);
    }
  };
  return (
    <>
      <Tooltip label={t("quit")} position="top">
        <button
          type="button"
          className="ows-menu-round"
          aria-label={t("quit")}
          onClick={() => {
            onOpen?.();
            setBusy(false);
            setAsking(true);
          }}
        >
          <GlyphQuit size={23} />
        </button>
      </Tooltip>
      <Window opened={asking} onClose={() => setAsking(false)} title={t("confirm")} size="sm">
        <Stack gap="lg">
          <Text size="sm">{busy ? t("busy") : t("confirmText")}</Text>
          <WindowActions onCancel={() => setAsking(false)}>
            <Button disabled={busy} onClick={() => void quit()} data-autofocus>
              {t("yes")}
            </Button>
          </WindowActions>
        </Stack>
      </Window>
      <Modal
        opened={closed}
        onClose={() => undefined}
        withCloseButton={false}
        fullScreen
        transitionProps={{ transition: "fade", duration: DURATION.dialog }}
      >
        <Center h="80vh">
          <Stack align="center" gap="xs">
            <Title order={2}>
              <Letters text={t("closed")} />
            </Title>
            <Text c="dimmed">{t("closedText")}</Text>
          </Stack>
        </Center>
      </Modal>
    </>
  );
}
