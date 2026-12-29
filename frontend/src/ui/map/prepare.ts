/**
 * A map made ready out of sight: with the project's geometry, framed as its pages do, its tiles read
 * and its programs made. The first page that shows a map then has it at once.
 */
import type { FeatureCollection } from "../../api/types";
import { openScene, type ScenePage } from "./scene";
import { mapHolds, setPreparing, takeMap } from "./stage";

/** The longest a map is made ready, ms (a slow network): it goes on being read once shown */
const PATIENCE = 15000;
/** It is first drawn through a narrow window, px: its layers and its programs, then the tiles around */
const NARROW = 64;

export function prepareMap(content: {
  geometry: FeatureCollection;
  farmOrder: string[];
  standard: ScenePage["standard"];
  lang: string;
}): Promise<void> {
  if (mapHolds(content.geometry)) return Promise.resolve();
  const page: ScenePage = { ...content, words: { hub: "", rotor: "" }, measuring: false, centred: "" };
  // As wide as the window: the pages with a map take its width, the one shown now may be narrower
  const host = document.createElement("div"),
    room = window.innerWidth;
  const size = (width: number) => {
    host.style.width = `${width}px`;
  };
  host.className = "ows-map-wings";
  size(room);
  document.body.append(host);
  const stage = takeMap(content.lang);
  const scene = openScene(stage, () => page);
  return new Promise((done) => {
    const end = () => {
      window.clearTimeout(late);
      setPreparing(null);
      stage.leave();
      host.remove();
      done();
    };
    const late = window.setTimeout(end, PATIENCE);
    setPreparing(end);
    stage.on("render", () => window.setTimeout(size, 0, room));
    stage.on("idle", () => {
      if (stage.whole()) end();
    });
    stage.enter(host, content.lang, () => {
      if (!stage.ready) return;
      // In a task of its own: the page has just waited for the style to be read
      const opening = window.setTimeout(() => {
        scene.open();
        size(NARROW);
      });
      stage.atEnd(() => window.clearTimeout(opening));
    });
  });
}
