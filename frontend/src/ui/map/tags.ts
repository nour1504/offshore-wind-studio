/** The dot of each farm seen from afar, or its name above its turbines. */
import { Marker } from "maplibre-gl";

import { ADDED, type FarmTag, SYMBOL_PATHS } from "./farms";
import type { MapPoint } from "./page";
import type { MapStage } from "./stage";
import { marksSeen } from "./standing";

/** The place a name or a label takes on the screen */
interface Taken {
  x: number;
  y: number;
  width: number;
}

const SVG = "http://www.w3.org/2000/svg";
/** The mark of a farm in its colour, and its name */
function content(farm: FarmTag): Element[] {
  const svg = document.createElementNS(SVG, "svg"),
    path = document.createElementNS(SVG, "path"),
    label = document.createElement("span");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", SYMBOL_PATHS[farm.symbol]);
  path.setAttribute("fill", "currentColor");
  svg.append(path);
  label.textContent = farm.name;
  return [svg, label];
}

export function createTags(stage: MapStage, choose: (farm: FarmTag) => void) {
  const { map } = stage;
  const markers = new Map<string, { marker: Marker; content: string; farm: FarmTag }>();
  const remove = (id: string) => {
    markers.get(id)?.marker.remove();
    markers.delete(id);
  };
  stage.atEnd(() => [...markers.keys()].forEach(remove));

  const make = (farm: FarmTag) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ows-map-farm-summary";
    const tag = {
      marker: new Marker({ element: button, anchor: "center" }).setLngLat(farm.center).addTo(map),
      content: "",
      farm,
    };
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      choose(tag.farm);
    });
    markers.set(farm.id, tag);
    return tag;
  };

  /** Shows these farms, their names clear of one another and of the labels of the `points`. `quiet`:
      in grey, but for the turbines being added. */
  return function showTags(farms: FarmTag[], far: boolean, quiet: boolean, points: MapPoint[]) {
    // Close up, the names step aside for the turbines standing in 3D
    const seen = marksSeen(map.getZoom());
    const kept = new Set(farms.map((farm) => farm.id));
    for (const id of markers.keys()) if (!kept.has(id)) remove(id);
    const taken: Taken[] = points
      .filter((point) => point.label)
      .map((point) => {
        const p = map.project([point.lon, point.lat]),
          width = point.label!.length * 7 + 14;
        return { x: p.x + 10 + width / 2, y: p.y, width };
      });
    for (const farm of farms) {
      const tag = markers.get(farm.id) ?? make(farm),
        button = tag.marker.getElement();
      tag.farm = farm;
      button.style.opacity = seen < 1 ? String(seen) : "";
      button.style.visibility = seen < 0.01 ? "hidden" : "";
      const color = quiet && farm.id !== ADDED ? "var(--ows-map-quiet)" : farm.color;
      const drawn = `${far}:${farm.symbol}:${color}:${farm.name}:${farm.count}:${farm.enabled}`;
      if (tag.content !== drawn) {
        tag.content = drawn;
        button.replaceChildren(...(far ? [] : content(farm)));
        button.dataset.far = String(far);
        button.dataset.disabled = String(!farm.enabled);
        button.style.setProperty("--farm-color", color);
        button.title = `${farm.name} · ${farm.count}`;
        button.setAttribute("aria-label", button.title);
      }
      // From afar the dot sits exactly on its farm
      if (far) {
        tag.marker.setLngLat(farm.center).setOffset([0, 0]);
        continue;
      }
      // The name sits just above the farm, and steps aside from the other names
      const lift = -22,
        p = map.project(farm.top),
        width = farm.name.length * 7 + 36;
      let offset = 0;
      while (
        taken.some(
          (other) =>
            Math.abs(p.x - other.x) < (width + other.width) / 2 + 6 && Math.abs(p.y + lift - offset - other.y) < 30,
        )
      )
        offset += 32;
      taken.push({ x: p.x, y: p.y + lift - offset, width });
      tag.marker.setLngLat(farm.top).setOffset([0, lift - offset]);
    }
  };
}
