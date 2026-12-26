import { useProfiles } from "../api/system";
import { sectionMessages } from "../app/sections";
import { useT } from "../i18n";
import { Page } from "../ui/Page";
import type { PageAbout } from "../ui/Page";
import { QueryView } from "../ui/States";
import { EngineHome } from "./compute/EngineHome";
import { localProfile } from "./compute/profile";

/** The help of the page, opened from its emblem. */
const ABOUT: PageAbout = {
  fr: { text: "Le moteur de calcul (WRF et WPS), sur un PC Linux ou, sous Windows, dans une WSL : son installation, son état et ses dossiers." },
  en: { text: "The calculation engine (WRF and WPS), on a Linux PC or, on Windows, in a WSL: its installation, its state and its folders." },
};

/** The Compute page: the engine of the default profile, its folders and advanced settings. */
export default function ComputePage() {
  const ts = useT(sectionMessages);
  const profiles = useProfiles();
  return (
    <Page title={ts("global.compute")} about={ABOUT} fluid>
      <QueryView query={profiles}>{(data) => <EngineHome profiles={data.profiles.filter(localProfile)} taken={data.profiles.map((p) => p.id)} />}</QueryView>
    </Page>
  );
}
