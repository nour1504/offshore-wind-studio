import { Button } from "@mantine/core";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { observationKeys, observationsApi, useObservationDatasets } from "../api/observations";
import { sectionMessages } from "../app/sections";
import { defineMessages, useFormat, useT } from "../i18n";
import { common } from "../i18n/common";
import { DataTable } from "../ui/DataTable";
import { Confirm } from "../ui/Inputs";
import { Page, type PageAbout, Section } from "../ui/Page";
import { ErrorState, QueryView } from "../ui/States";
import { ComparisonSection } from "./observations/ComparisonSection";
import { ImportSection } from "./observations/ImportSection";

/** The help of the page, opened from its emblem: plain text, then what it writes. */
const ABOUT: PageAbout = {
  fr: {
    text: "Les mesures importées, mâts, lidars, bouées ou plateformes, et leur comparaison avec un calcul. Aucune variable de namelist ici.",
  },
  en: {
    text: "The imported measurements, masts, lidars, buoys or platforms, and their comparison with a run. No namelist variable here.",
  },
};

const messages = defineMessages({
  en: {
    datasets: "Imported datasets",
    name: "Name",
    station: "Station",
    series: "Series",
    date: "Imported",
    source: "Source",
    remove: "Delete the imported dataset?",
    removeHint: "The original measurement file stays intact.",
    empty: "No imported measurements",
    refresh: "Refresh datasets",
  },
  fr: {
    datasets: "Jeux de données importés",
    name: "Nom",
    station: "Station",
    series: "Séries",
    date: "Date d'import",
    source: "Source",
    remove: "Supprimer le jeu importé ?",
    removeHint: "Le fichier de mesures d'origine reste intact.",
    empty: "Aucune mesure importée",
    refresh: "Actualiser les jeux de données",
  },
});

export default function ObservationsPage() {
  const t = useT(sectionMessages);
  const m = useT(messages);
  const tc = useT(common);
  const f = useFormat();
  const client = useQueryClient();
  const datasets = useObservationDatasets();
  const remove = useMutation({
    mutationFn: observationsApi.remove,
    onSuccess: () => void client.invalidateQueries({ queryKey: observationKeys.datasets }),
  });
  return (
    <Page title={t("global.observations")} about={ABOUT}>
      <Section
        title={m("datasets")}
        actions={
          <Button variant="default" onClick={() => void datasets.refetch()}>
            {m("refresh")}
          </Button>
        }
      >
        <QueryView query={datasets}>
          {(items) => (
            <DataTable
              rows={items}
              rowKey={(r) => r.id}
              empty={m("empty")}
              columns={[
                { key: "name", header: m("name") },
                { key: "station", header: m("station"), render: (r) => r.station.name || r.station.id },
                { key: "series", header: m("series"), render: (r) => f.number(r.series.length, 0) },
                { key: "imported_at", header: m("date"), render: (r) => f.dateTime(r.imported_at) },
                { key: "source", header: m("source"), render: (r) => r.source.name },
                {
                  key: "remove",
                  header: "",
                  align: "right",
                  render: (r) => (
                    <Confirm
                      title={m("remove")}
                      text={m("removeHint")}
                      color="red"
                      onConfirm={() => remove.mutate(r.id)}
                    >
                      {(open) => (
                        <Button color="red" variant="subtle" size="xs" onClick={open}>
                          {tc("delete")}
                        </Button>
                      )}
                    </Confirm>
                  ),
                },
              ]}
            />
          )}
        </QueryView>
        {remove.error && <ErrorState error={remove.error} />}
      </Section>
      <ImportSection />
      <ComparisonSection />
    </Page>
  );
}
