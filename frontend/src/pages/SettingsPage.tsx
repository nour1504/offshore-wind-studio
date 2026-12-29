import {
  Anchor,
  Button,
  Center,
  Group,
  type MantineColorScheme,
  PasswordInput,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  useMantineColorScheme,
} from "@mantine/core";
import { useId, useState } from "react";

import { useHealth, useSetCdsKey, useSettings, useStorage } from "../api/system";
import { sectionMessages } from "../app/sections";
import { defineMessages, type Lang, useLang, useT } from "../i18n";
import { Fold } from "../ui/Fold";
import { type Glyph, GlyphDesktop, GlyphMoon, GlyphSun } from "../ui/icons";
import { Page, type PageAbout, Section } from "../ui/Page";
import { ErrorState, QueryView } from "../ui/States";
import { CleanupSection } from "./settings/CleanupSection";
import { PathLine } from "./settings/CopyPath";
import { StorageSection } from "./settings/StorageSection";

/** The help of the page, opened from its emblem: plain text, then what it writes. */
const ABOUT: PageAbout = {
  fr: {
    text: "Les réglages de l'application : affichage, stockage, accès à ERA5 et nettoyage des anciens fichiers. Aucune variable de namelist ici.",
  },
  en: {
    text: "The settings of the application: display, storage, ERA5 access and clean-up of old files. No namelist variable here.",
  },
};

const messages = defineMessages({
  en: {
    display: "Display",
    language: "Language",
    scheme: "Color scheme",
    light: "Light",
    dark: "Dark",
    auto: "System",
    era5: "ERA5 access",
    configured: "Configured",
    missing: "None",
    key: "Personal access token",
    showKey: "Show the token",
    save: "Save the token",
    saved: "Token saved",
    account: "Open the Climate Data Store",
    about: "About",
    settingsFile: "Settings file",
  },
  fr: {
    display: "Affichage",
    language: "Langue",
    scheme: "Thème de couleurs",
    light: "Clair",
    dark: "Sombre",
    auto: "Système",
    era5: "Accès à ERA5",
    configured: "Configuré",
    missing: "Aucun",
    key: "Jeton d'accès personnel",
    showKey: "Afficher le jeton",
    save: "Enregistrer le jeton",
    saved: "Jeton enregistré",
    account: "Ouvrir le Climate Data Store",
    about: "À propos",
    settingsFile: "Fichier de paramètres",
  },
});

const SCHEMES: [MantineColorScheme, Glyph][] = [
  ["light", GlyphSun],
  ["dark", GlyphMoon],
  ["auto", GlyphDesktop],
];

/** Language and colour scheme. */
function DisplaySection() {
  const t = useT(messages);
  const { lang, setLang } = useLang();
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const languageId = useId();
  const schemeId = useId();
  return (
    <Section title={t("display")}>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="xl">
        <Stack gap={6}>
          <Text size="sm" fw={500} id={languageId}>
            {t("language")}
          </Text>
          <SegmentedControl<Lang>
            aria-labelledby={languageId}
            value={lang}
            onChange={setLang}
            data={[
              { value: "en", label: <span lang="en">English</span> },
              { value: "fr", label: <span lang="fr">Français</span> },
            ]}
            fullWidth
            maw={360}
          />
        </Stack>
        <Stack gap={6}>
          <Text size="sm" fw={500} id={schemeId}>
            {t("scheme")}
          </Text>
          <SegmentedControl<MantineColorScheme>
            aria-labelledby={schemeId}
            value={colorScheme}
            onChange={setColorScheme}
            data={SCHEMES.map(([value, Icon]) => ({
              value,
              label: (
                <Center style={{ gap: 6 }}>
                  <Icon size={16} aria-hidden />
                  <span>{t(value)}</span>
                </Center>
              ),
            }))}
            fullWidth
            maw={420}
          />
        </Stack>
      </SimpleGrid>
    </Section>
  );
}

/** The token of the Climate Data Store, which ERA5 comes from. */
function AccessSection() {
  const t = useT(messages);
  const settings = useSettings();
  const save = useSetCdsKey();
  const [token, setToken] = useState("");
  return (
    <Fold
      title={t("era5")}
      value={settings.data ? t(settings.data.cds_key_configured ? "configured" : "missing") : "–"}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (token.trim()) save.mutate(token, { onSuccess: () => setToken("") });
        }}
      >
        <Stack gap="sm">
          <PasswordInput
            label={t("key")}
            value={token}
            onChange={(e) => {
              setToken(e.currentTarget.value);
              save.reset();
            }}
            autoComplete="off"
            maw={580}
            visibilityToggleButtonProps={{ "aria-label": t("showKey") }}
          />
          <Group justify="space-between" maw={580}>
            <Group gap="sm">
              <Button type="submit" disabled={!token.trim()} loading={save.isPending}>
                {t("save")}
              </Button>
              {save.isSuccess && (
                <Text size="sm" c="dimmed" role="status">
                  {t("saved")}
                </Text>
              )}
            </Group>
            <Anchor size="sm" href="https://cds.climate.copernicus.eu/how-to-api" target="_blank" rel="noreferrer">
              {t("account")}
            </Anchor>
          </Group>
        </Stack>
      </form>
      {settings.error && <ErrorState error={settings.error} />}
      {save.error && <ErrorState error={save.error} />}
    </Fold>
  );
}

function AboutSection() {
  const t = useT(messages);
  const health = useHealth();
  const storage = useStorage();
  return (
    <Fold title={t("about")} value={health.data?.version ?? "–"}>
      <QueryView query={storage}>
        {(data) => (
          <Stack gap={4}>
            <Text size="sm" c="dimmed">
              {t("settingsFile")}
            </Text>
            <PathLine path={data.settings_file} name={t("settingsFile")} />
          </Stack>
        )}
      </QueryView>
      {health.error && <ErrorState error={health.error} />}
    </Fold>
  );
}

export default function SettingsPage() {
  const ts = useT(sectionMessages);
  return (
    <Page title={ts("global.settings")} about={ABOUT}>
      <DisplaySection />
      <StorageSection />
      <AccessSection />
      <CleanupSection />
      <AboutSection />
    </Page>
  );
}
