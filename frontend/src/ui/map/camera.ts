/**
 * The camera of a map: how it frames places, and how it stands up close to the farms, in step with
 * the zoom, the tilt given by hand on top.
 */
import { LngLatBounds, type Map as MapLibreMap, type MapMouseEvent, type MapWheelEvent, Point } from "maplibre-gl";

import { clamp, easeOutMap, prefersReducedMotion } from "../../motion";
import type { Place } from "./page";
import { STAND, standing } from "./standing";

export const MAX_PITCH = 60;
/** Where every map opens, before it frames anything */
const START = { center: [5, 55] as Place, zoom: 3.5, bearing: 0, pitch: 0 };

/** Camera moves glide with the application's landing curve, or jump when animations are reduced. */
const glideTo = (animate: boolean) => ({ duration: animate && !prefersReducedMotion() ? 850 : 0, easing: easeOutMap });

/** The camera MapLibre proposes to transformCameraUpdate: a copy of its own, which can be moved */
interface Proposed {
  screenPointToLocation?(p: Point): unknown;
  setPitch?(pitch: number): void;
  setLocationAtPoint?(place: unknown, p: Point): void;
}

export class MapCamera {
  /** The tilt given by hand (degrees) on top of the zoom's: a framing lays it down again */
  private lean = 0;
  /** The point a zoom of the wheel or of a double click keeps under the pointer */
  private around: Point | null = null;

  constructor(private readonly map: MapLibreMap) {
    map.setTransformCameraUpdate((next) => {
      if (map.dragRotate.isActive()) {
        this.lean = clamp(next.pitch, 0, MAX_PITCH) - STAND.pitch * standing(next.zoom);
        return {};
      }
      const pitch = clamp(STAND.pitch * standing(next.zoom) + this.lean, 0, MAX_PITCH),
        camera = next as Proposed;
      if (Math.abs(pitch - next.pitch) < 1e-6) return {};
      if (!this.around || !camera.screenPointToLocation || !camera.setPitch || !camera.setLocationAtPoint)
        return { pitch };
      // The place under the pointer stays under it while the map tilts
      const place = camera.screenPointToLocation(this.around);
      camera.setPitch(pitch);
      camera.setLocationAtPoint(place, this.around);
      return { pitch, center: next.center };
    });
    const around = (e: MapMouseEvent | MapWheelEvent) => {
      const box = map.getCanvas().getBoundingClientRect();
      this.around = new Point(e.originalEvent.clientX - box.left, e.originalEvent.clientY - box.top);
    };
    map.on("wheel", around);
    map.on("dblclick", around);
    map.on("moveend", () => {
      this.around = null;
    });
  }

  /** Back to where every map opens */
  reset() {
    this.map.stop();
    this.lean = 0;
    this.around = null;
    this.map.jumpTo(START);
  }

  /** Frames places, `margin` pixels around them, up to a zoom */
  frame(places: Place[], margin: number, animate: boolean, maxZoom?: number) {
    this.lean = 0;
    const bounds = new LngLatBounds();
    places.forEach((place) => bounds.extend(place));
    this.map.fitBounds(bounds, {
      padding: this.padding(margin),
      ...(maxZoom === undefined ? {} : { maxZoom }),
      ...glideTo(animate),
    });
  }

  /** Comes close to a place, no further than where it is already */
  approach(center: Place, animate: boolean) {
    this.lean = 0;
    this.map.easeTo({ center, zoom: Math.max(this.map.getZoom(), 13), ...glideTo(animate) });
  }

  /** The margin around what is framed; below the bar at the top left and above the legend when they
      are shown, so that nothing framed slips under them. */
  private padding(base: number) {
    const box = this.map.getContainer(),
      half = Math.round(base / 2);
    const lead = box.querySelector<HTMLElement>(".ows-map-lead"),
      key = box.querySelector<HTMLElement>(".ows-map-key");
    return {
      top: lead?.offsetHeight ? lead.offsetTop + lead.offsetHeight + half : base,
      bottom: key?.offsetHeight ? key.offsetHeight + 12 + half : base,
      left: base,
      right: base,
    };
  }
}
