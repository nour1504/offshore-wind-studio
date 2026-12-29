import type { ReactNode } from "react";

import { Glide, useGlide } from "../Glide";
import { type Glyph, GlyphFocus } from "../icons";

/** A choice in a map's top left corner: an icon and a label, then a row of pills where one is chosen, as the segmented
    selectors: the white glides to the one clicked. Clicking the chosen pill again still calls onChange (the map frames
    it again). */
export function MapChoice({
  label,
  value,
  options,
  onChange,
  icon: Icon = GlyphFocus,
}: {
  label: string;
  value: string;
  options: { value: string; label: ReactNode; disabled?: boolean }[];
  onChange: (value: string) => void;
  icon?: Glyph;
}) {
  const glide = useGlide();
  return (
    <div className="ows-map-choice">
      <span className="ows-map-choice-label" aria-hidden="true">
        <Icon size={14} />
        {label}
      </span>
      <div ref={glide.parent} className="ows-pills" role="group" aria-label={label}>
        <Glide
          glide={glide}
          active={options.some((option) => option.value === value && !option.disabled) ? value : null}
          className="ows-pill-glide"
          pill
        />
        {options.map((option) => (
          <button
            key={option.value}
            ref={glide.item(option.value)}
            type="button"
            className="ows-pill"
            data-active={option.value === value || undefined}
            aria-pressed={option.value === value}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
