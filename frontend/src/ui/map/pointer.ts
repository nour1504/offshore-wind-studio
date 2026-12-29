/** The turbines and the cells under the pointer: their cards, and what a click does. */
import { type MapGeoJSONFeature, type MapMouseEvent, Popup } from "maplibre-gl";

import type { GeoFeature } from "../../api/types";
import { placeOf } from "./geometry";
import type { MapActions, Place } from "./page";
import type { MapStage } from "./stage";

/** What the pointer asks of the page */
interface PointerPage extends MapActions {
  lang: string;
  words: { hub: string; rotor: string };
}
interface Pointing {
  page: () => PointerPage;
  measuring: () => boolean;
  /** Shows a cursor, or that of the page ("") */
  cursor: (shape: string) => void;
  /** A click that places something, or on a turbine */
  placed: (at: Place) => void;
  chosen: (at: Place) => void;
  measured: (at: Place) => void;
}

/** The turbines listed on the card of a cell */
const LISTED = 24;

export function followPointer(stage: MapStage, { page, measuring, cursor, placed, chosen, measured }: Pointing) {
  const { map } = stage;
  const under = (e: MapMouseEvent) => {
    const found = stage.ready ? map.queryRenderedFeatures(e.point, { layers: ["turbines", "cell-fill"] }) : [];
    return {
      turbine: found.find((f) => f.layer.id === "turbines"),
      cell: found.find((f) => f.layer.id === "cell-fill"),
    };
  };
  const adding = ({ originalEvent: e }: MapMouseEvent) => e.ctrlKey || e.shiftKey || e.metaKey;

  const card = (name: string, more: object) =>
    new Popup({ closeButton: false, closeOnClick: false, className: name, ...more });
  // Hovering a cell lists its turbines
  const cellCard = card("ows-cell-tip", { offset: 10, maxWidth: "280px" });
  const showCell = (e: MapMouseEvent, cell: MapGeoJSONFeature | undefined) => {
    const names = String(cell?.properties.turbines ?? "")
      .split(", ")
      .filter(Boolean);
    if (!names.length || page().picking) return void cellCard.remove();
    cellCard
      .setLngLat(e.lngLat)
      .setText(names.length > LISTED ? `${names.slice(0, LISTED).join(", ")}, …` : names.join(", "))
      .addTo(map);
  };
  // Resting on a turbine: its card (name, farm, model, hub height, rotor, power)
  const turbineCard = card("ows-turbine-tip", { offset: 12, maxWidth: "260px" });
  const { lang } = page(),
    number = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const showTurbine = (e: MapMouseEvent, turbine: MapGeoJSONFeature | undefined) => {
    const p = turbine?.properties,
      { picking, words } = page();
    if (!p || picking || measuring()) return void turbineCard.remove();
    const body = document.createElement("div"),
      title = document.createElement("strong"),
      line = document.createElement("div");
    title.textContent = `${p.label} · ${p.farm_name}`;
    line.textContent = [
      p.model ? String(p.model) : null,
      typeof p.hub_m === "number" ? `${words.hub} ${number.format(p.hub_m)} m` : null,
      typeof p.rotor_m === "number" ? `${words.rotor} ${number.format(p.rotor_m)} m` : null,
      typeof p.power_mw === "number" ? `${number.format(p.power_mw)} MW` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    body.append(title, line);
    turbineCard.setLngLat(e.lngLat).setDOMContent(body).addTo(map);
  };

  let onTurbine = false,
    onCell = false;
  const leave = () => {
    if (onTurbine || onCell) cursor("");
    cellCard.remove();
    turbineCard.remove();
    onTurbine = onCell = false;
  };
  stage.on("mousemove", (e) => {
    const { turbine, cell } = under(e),
      p = page();
    showCell(e, cell);
    showTurbine(e, turbine);
    // A cell or a turbine that a click chooses: a hand, from when the pointer comes in until it leaves
    if (Boolean(cell) !== onCell && (!cell || (p.onCellClick && !p.picking))) cursor(cell ? "pointer" : "");
    if (Boolean(turbine) !== onTurbine && (!turbine || p.onTurbineClick)) cursor(turbine ? "pointer" : "");
    onCell = Boolean(cell);
    onTurbine = Boolean(turbine);
  });
  stage.on("mouseout", leave);
  stage.on("click", (e) => {
    const { turbine, cell } = under(e),
      p = page(),
      at: Place = [e.lngLat.lng, e.lngLat.lat];
    if (measuring()) measured(at);
    else if (p.picking) {
      p.onPick?.(e.lngLat.lat, e.lngLat.lng);
      return placed(at);
    }
    // A click on a turbine is its own, not a click on the map
    else if (!(p.onTurbineClick && turbine)) p.onMapClick?.(e.lngLat.lat, e.lngLat.lng);
    if (p.picking) return;
    if (turbine) {
      p.onTurbineClick?.(turbine.properties as GeoFeature["properties"], adding(e));
      chosen(placeOf(turbine as unknown as GeoFeature));
    }
    if (cell) p.onCellClick?.(cell.properties);
  });
  stage.atEnd(leave);
}
