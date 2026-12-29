/** The choices of a page at its top (ChoiceBar), and those of a chart or a map over it (ToolRow). */
import {
  Group,
  RangeSlider,
  SegmentedControl,
  type SegmentedControlProps,
  Select,
  type SelectProps,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";
import type { ComponentProps, ReactNode } from "react";

import type { Glyph } from "./icons";
import { NumberField } from "./Inputs";

/** What a page shows, chosen once at its top: one rectangle, a cell for each choice, its name over what is chosen. The
    cells are the usual fields (a Select, a NumberField), which the bar draws; a list opens under its cell. */
export function ChoiceBar({
  more,
  className,
  children,
}: {
  /** A second line of cells */
  more?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={["ows-cells", className].filter(Boolean).join(" ")}>
      <div className="ows-cells-row">{children}</div>
      {more && <div className="ows-cells-row">{more}</div>}
    </div>
  );
}

/** A cell that does something: its name, what it does, its icon in the place of the arrow of the lists. */
export function ChoiceAction({
  label,
  icon: Icon,
  className,
  children,
  ...props
}: ComponentProps<"button"> & { label: string; icon: Glyph }) {
  return (
    <UnstyledButton {...props} className={["ows-cell-action", className].filter(Boolean).join(" ")}>
      <span className="ows-cell-label">{label}</span>
      <span>{children}</span>
      <Icon size={18} stroke={1.8} aria-hidden />
    </UnstyledButton>
  );
}

/** What sets a chart or a map, on one line over it: its fields, their names inside them, its choices; at the end what is
    read with it (a scale, an export). */
export function ToolRow({ end, children }: { end?: ReactNode; children?: ReactNode }) {
  return (
    <Group justify="space-between" gap={12} wrap="wrap" className="ows-tools">
      <Group gap={12} wrap="wrap">
        {children}
      </Group>
      {end && (
        <Group gap={12} wrap="nowrap" className="ows-tools-end">
          {end}
        </Group>
      )}
    </Group>
  );
}

/** The name in the field, before its value, with the room its letters take. */
export const toolName = (name: string) => ({
  "aria-label": name,
  leftSection: <span className="ows-tool-name">{name}</span>,
  leftSectionWidth: Math.round(name.length * 7.1) + 28,
  className: "ows-tool-field",
});

export const ToolField = ({ name, ...props }: ComponentProps<typeof NumberField> & { name: string }) => (
  <NumberField {...toolName(name)} {...props} />
);
export const ToolSelect = ({ name, ...props }: SelectProps & { name: string }) => (
  <Select {...toolName(name)} {...props} />
);
/** A choice among a few, its name before it. */
export const ToolSegments = ({ name, ...props }: SegmentedControlProps & { name: string }) => (
  <Group gap={10} wrap="nowrap">
    <span className="ows-tool-name">{name}</span>
    <SegmentedControl aria-label={name} {...props} />
  </Group>
);

/** A range taken on a slider from 0 to `last`, what it goes from and to written over it. */
export function RangeField({
  label,
  last,
  value: [from, to],
  onChange,
  read,
}: {
  label: string;
  last: number;
  value: [number, number];
  onChange: (value: [number, number]) => void;
  /** A position in words */
  read: (position: number) => string;
}) {
  return (
    <Stack gap={10}>
      <Group justify="space-between" gap="xs">
        <Text size="sm" fw={500}>
          {label}
        </Text>
        <Text size="sm" c="dimmed" className="ows-num">{`${read(from)} → ${read(to)}`}</Text>
      </Group>
      <RangeSlider min={0} max={last} step={1} minRange={0} value={[from, to]} onChange={onChange} label={null} />
    </Stack>
  );
}
