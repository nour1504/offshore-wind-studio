import { sectionMessages } from "../../app/sections";
import { useT } from "../../i18n";
import { Page } from "../../ui/Page";
import { FilesSection } from "./run/FilesSection";
import type { PageAbout } from "../../ui/Page";

/** The help of the page, opened from its emblem: plain text, then what it writes. */
const ABOUT: PageAbout = {
  fr: {
    text: "Les fichiers prêts pour WPS et WRF, pour un cluster Slurm ou un ordinateur Linux, à relire, extraire dans un dossier ou télécharger en zip, avec les dossiers et le nombre de processus. L'application ne lance pas le calcul, mais suit son avancement dans le dossier extrait. Les namelists viennent des autres pages : celle-ci n'y règle que geog_data_path, le reste va dans les scripts.",
    writes: [
      { file: "namelist.wps", group: "&geogrid", names: "geog_data_path" },
    ],
  },
  en: {
    text: "The files ready for WPS and WRF, for a Slurm cluster or a Linux computer, to read, extract to a folder or download as a ZIP, with the folders and the number of processes. The application does not launch the run, but follows its progress in the extracted folder. The namelists come from the other pages: this one only sets geog_data_path, the rest goes into the scripts.",
    writes: [
      { file: "namelist.wps", group: "&geogrid", names: "geog_data_path" },
    ],
  },
};

/** The WPS and WRF files, exported to run on a cluster or a Linux computer: the application
 * does not run the simulations itself. Their outputs come back through the import (Results). */
export default function RunPage() {
  const ts = useT(sectionMessages);
  return <Page title={ts("project.run")} about={ABOUT} fluid className="ows-run"><FilesSection /></Page>;
}
