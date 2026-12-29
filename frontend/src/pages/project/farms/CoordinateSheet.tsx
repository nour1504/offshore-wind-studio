/**
 * Turbine positions as a spreadsheet, one numbered row per turbine: its name and its two numbers in
 * the system chosen above, then its type when the rows pasted carry one. A last empty row takes
 * typing; only the rows in view are drawn.
 */
import type { ClipboardEvent, KeyboardEvent } from "react";

import { useT } from "../../../i18n";
import { useRowsInView } from "../../../ui/rows";
import { farmMessages } from "./messages";

/** Name, first and second number (in the order of the system), type */
export type SheetRow = [string, string, string, string];
const EMPTY_ROW: SheetRow = ["", "", "", ""];

const ROW = 36;
const VIEW = 252;
const MARGIN = 8;

/** A number typed with a point or a comma */
const read = (text: string) => {
  const value = Number(text.trim().replace(/\s/g, "").replace(",", "."));
  return text.trim() && Number.isFinite(value) ? value : null;
};

/** What a row holds: its two numbers, its type and its name, nothing, or something else */
export function readRow(
  row: SheetRow,
  model: number,
): { a: number; b: number; type: number; name: string | null } | "empty" | "invalid" {
  if (row.every((cell) => !cell.trim())) return "empty";
  const a = read(row[1]),
    b = read(row[2]);
  const type = row[3].trim() ? read(row[3]) : model;
  if (a === null || b === null || type === null || !Number.isInteger(type) || type < 1) return "invalid";
  return { a, b, type, name: row[0].trim().slice(0, 32) || null };
}

export function CoordinateSheet({
  rows,
  heads,
  empty,
  wrong,
  onChange,
  onPasteBlock,
}: {
  rows: SheetRow[];
  /** The titles of the two numbers */
  heads: [string, string];
  /** Said under the first row while there is nothing */
  empty: string;
  /** Whether a row holds something that is not a position */
  wrong: (index: number) => boolean;
  onChange: (rows: SheetRow[]) => void;
  /** A block of several cells pasted at a row: the text to read, from that row on */
  onPasteBlock: (text: string, row: number) => void;
}) {
  const t = useT(farmMessages);
  // Always one empty row at the end to type into
  const shown = [...rows, EMPTY_ROW];
  const count = shown.length;
  const typed = rows.some((row) => row[3]);
  const { first, last, before, after, onScroll } = useRowsInView(count, ROW, VIEW, MARGIN);

  const set = (r: number, c: number, value: string) => {
    const next = shown.map((row) => [...row] as SheetRow);
    next[r][c] = value;
    while (next.length && next[next.length - 1].every((cell) => !cell)) next.pop();
    onChange(next);
  };
  const onKey = (event: KeyboardEvent<HTMLInputElement>, r: number, c: number) => {
    const sheet = event.currentTarget.closest<HTMLElement>(".ows-coords-scroll");
    const move = event.key === "Enter" || event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!move) return;
    event.preventDefault();
    const target = Math.min(count - 1, Math.max(0, r + move));
    // A row out of view is drawn once scrolled to
    if (sheet && (target * ROW < sheet.scrollTop || (target + 1) * ROW > sheet.scrollTop + sheet.clientHeight - ROW))
      sheet.scrollTop = Math.max(0, (target - 3) * ROW);
    requestAnimationFrame(() => sheet?.querySelector<HTMLInputElement>(`input[data-cell="${target}:${c}"]`)?.focus());
  };
  const onPaste = (event: ClipboardEvent<HTMLInputElement>, r: number) => {
    const text = event.clipboardData.getData("text/plain");
    if (!/[\t\n;]/.test(text.trim())) return;
    event.preventDefault();
    onPasteBlock(text, r);
  };

  const titles = [t("turbines.name"), heads[0], heads[1], t("turbines.setType")].slice(0, typed ? 4 : 3);
  return (
    <div className="ows-coords" data-typed={typed || undefined}>
      <div className="ows-coords-row ows-coords-head" role="row">
        <span className="ows-coords-number">#</span>
        {titles.map((title) => (
          <span key={title} role="columnheader">
            {title}
          </span>
        ))}
      </div>
      <div
        className="ows-coords-scroll"
        style={{ maxHeight: VIEW }}
        onScroll={onScroll}
        role="grid"
        aria-rowcount={count}
        aria-colcount={titles.length + 1}
      >
        {before > 0 && <div aria-hidden="true" style={{ height: before }} />}
        {shown.slice(first, last).map((row, k) => {
          const r = first + k;
          return (
            <div
              key={r}
              className="ows-coords-row"
              role="row"
              aria-rowindex={r + 1}
              data-invalid={(r < rows.length && wrong(r)) || undefined}
            >
              <span className="ows-coords-number">{r + 1}</span>
              {titles.map((title, c) => (
                <input
                  key={c}
                  data-cell={`${r}:${c}`}
                  className="ows-coords-cell"
                  value={row[c]}
                  inputMode={c === 0 ? "text" : c === 3 ? "numeric" : "decimal"}
                  aria-label={`${title} ${r + 1}`}
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(event) => set(r, c, event.currentTarget.value)}
                  onKeyDown={(event) => onKey(event, r, c)}
                  onPaste={(event) => onPaste(event, r)}
                />
              ))}
            </div>
          );
        })}
        {after > 0 && <div aria-hidden="true" style={{ height: after }} />}
        {!rows.length && <p className="ows-coords-empty">{empty}</p>}
      </div>
    </div>
  );
}
