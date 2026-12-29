/** The symbol and colour of a farm on the maps, and the window that creates a farm. */
import { Button, Input, Stack, TextInput } from "@mantine/core";
import { useState } from "react";

import type { FarmAppearance } from "../../../api/types";
import { defineMessages, useT } from "../../../i18n";
import { FARM_COLORS, FARM_SYMBOLS, farmAppearance } from "../../../ui/map/farms";
import { FarmSymbolMark } from "../../../ui/map/FarmSymbolMark";
import { Window, WindowActions } from "../../../ui/Window";

const messages = defineMessages({
  en: {
    look: "Symbol",
    color: "Color",
    colorN: "Color {n}",
    circle: "Dot",
    cross: "Cross",
    plus: "Plus",
    square: "Square",
    diamond: "Diamond",
    triangle: "Triangle",
    create: "Create farm",
    newFarm: "New wind farm",
    name: "Name",
    example: "For example CM3",
  },
  fr: {
    look: "Symbole",
    color: "Couleur",
    colorN: "Couleur {n}",
    circle: "Point",
    cross: "Croix",
    plus: "Plus",
    square: "Carré",
    diamond: "Losange",
    triangle: "Triangle",
    create: "Créer le parc",
    newFarm: "Nouveau parc éolien",
    name: "Nom",
    example: "Par exemple CM3",
  },
});

/** In one box, the six symbols on a line, the eight colours on the next. */
export function FarmLook({
  value,
  index,
  onChange,
}: {
  value: FarmAppearance | undefined;
  index: number;
  onChange: (appearance: FarmAppearance) => void;
}) {
  const t = useT(messages);
  const look = farmAppearance({ appearance: value }, index);
  const set = (change: Partial<FarmAppearance>) =>
    onChange({ color: value?.color ?? null, symbol: value?.symbol ?? "auto", ...change });
  return (
    <Input.Wrapper label={t("look")} labelElement="div">
      <div className="ows-look">
        <div className="ows-look-row" role="radiogroup" aria-label={t("look")}>
          {FARM_SYMBOLS.map((shape) => (
            <button
              key={shape}
              type="button"
              role="radio"
              aria-checked={shape === look.symbol}
              aria-label={t(shape)}
              title={t(shape)}
              className="ows-look-choice"
              onClick={() => set({ symbol: shape })}
            >
              <FarmSymbolMark symbol={shape} color={look.color} size={18} />
            </button>
          ))}
        </div>
        <div className="ows-look-row" role="radiogroup" aria-label={t("color")}>
          {FARM_COLORS.map((color, n) => (
            <button
              key={color}
              type="button"
              role="radio"
              aria-checked={color === look.color.toLowerCase()}
              aria-label={t("colorN", { n: n + 1 })}
              className="ows-look-choice"
              onClick={() => set({ color })}
            >
              <span className="ows-look-dot" style={{ background: color }} />
            </button>
          ))}
        </div>
      </div>
    </Input.Wrapper>
  );
}

export function FarmCreate({
  opened,
  index,
  defaultName,
  onClose,
  onCreate,
}: {
  opened: boolean;
  index: number;
  defaultName: string;
  onClose: () => void;
  onCreate: (name: string, appearance: FarmAppearance) => void;
}) {
  const t = useT(messages);
  const [name, setName] = useState(defaultName);
  const [appearance, setAppearance] = useState<FarmAppearance>({ color: null, symbol: "auto" });
  return (
    <Window opened={opened} onClose={onClose} title={t("newFarm")} size="md" className="ows-farm-fields">
      <Stack gap="lg">
        <TextInput
          label={t("name")}
          placeholder={t("example")}
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
          data-autofocus
        />
        <FarmLook value={appearance} index={index} onChange={setAppearance} />
        <WindowActions onCancel={onClose}>
          <Button disabled={!name.trim()} onClick={() => onCreate(name.trim(), appearance)}>
            {t("create")}
          </Button>
        </WindowActions>
      </Stack>
    </Window>
  );
}
