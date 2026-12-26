import { sectionMessages } from "../app/sections";
import { useT } from "../i18n";
import { Page } from "../ui/Page";
import { DisplaySection } from "./settings/DisplaySection";
import { StorageSection } from "./settings/StorageSection";
import { CleanupSection } from "./settings/CleanupSection";
import { AccessSection, AboutSection } from "./settings/AccessSection";
import type { PageAbout } from "../ui/Page";

/** The help of the page, opened from its emblem: plain text, then what it writes. */
const ABOUT: PageAbout = {
  fr: {
    text: "Les réglages de l'application : affichage, stockage, accès à ERA5 et nettoyage des anciens fichiers. Aucune variable de namelist ici.",
  },
  en: {
    text: "The settings of the application: display, storage, ERA5 access and clean-up of old files. No namelist variable here.",
  },
};

export default function SettingsPage() {
  const t = useT(sectionMessages);
  return <Page title={t("global.settings")} about={ABOUT} fluid>
    <DisplaySection />
    <StorageSection />
    <AccessSection />
    <CleanupSection />
    <AboutSection />
  </Page>;
}
