/**
 * The app's dialog window: Mantine's Modal growing out of the control focused when it opens (see
 * Morph); without one (a click on a map), the short entrance. Every window has the look of an open
 * fold (styles.css, "windows"): a header of 64 px with its title and a round cross, the same margins.
 * Its buttons go in WindowActions: on the right, the main one last.
 */
import { Button, Group, Modal, type ModalProps } from "@mantine/core";
import { type ReactNode, useEffect, useLayoutEffect, useState } from "react";

import { useT } from "../i18n";
import { common } from "../i18n/common";
import { useMorph } from "./Morph";

const OPENERS =
  "button, a[href], [role=button], [role=menuitem], [role=option], [role=tab], [role=switch], [role=checkbox]";

export function Window({ opened, title, ...props }: ModalProps) {
  // Mantine plays no entrance for a window created open: it opens one image later
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const shown = opened && ready;
  const morph = useMorph(shown);
  const { trigger } = morph;
  useLayoutEffect(() => {
    if (!shown) return;
    const focused = document.activeElement;
    trigger(focused instanceof HTMLElement && focused.matches(OPENERS) ? focused : null);
  }, [shown, trigger]);
  // The question mark stays on the line of the last word
  const asked = typeof title === "string" ? title.replace(/ \?$/, "\u00a0?") : title;
  return <Modal opened={shown} title={asked} {...props} {...morph.dialog} />;
}

/** The buttons at the foot of a window: on the right, Cancel then the main action. */
export function WindowActions({ onCancel, children }: { onCancel?: () => void; children: ReactNode }) {
  const t = useT(common);
  return (
    <Group className="ows-window-actions" justify="flex-end" gap="sm" wrap="nowrap">
      {onCancel && (
        <Button variant="default" onClick={onCancel}>
          {t("cancel")}
        </Button>
      )}
      {children}
    </Group>
  );
}
