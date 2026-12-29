import { Accordion, type AccordionProps, Group, useAccordionContext, useAccordionItemContext } from "@mantine/core";
import { Activity, Component, type ReactNode, type Ref, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { whenResting } from "../motion";
import { foldsMove, shareAgain } from "./foldMotion";
import { GlyphFold } from "./icons";

/**
 * Folds that open on their own, every fold of the software alike: each one a card of its own,
 * a round toggle on the right whose chevron turns over, the header of an open one staying at the
 * top of the window. It holds FoldItems.
 */
export function FoldGroup<Multiple extends boolean = false>({
  className,
  children,
  ...props
}: AccordionProps<Multiple>) {
  return (
    <Accordion<Multiple>
      chevron={<GlyphFold size={16} stroke={1.8} />}
      disableChevronRotation
      {...props}
      className={["ows-disclosure", className].filter(Boolean).join(" ")}
    >
      {children}
    </Accordion>
  );
}

interface ItemProps {
  title: ReactNode;
  /** On the right of the title; `away`: what is open shows it itself */
  summary?: ReactNode;
  away?: boolean;
  /** Its content is made when first opened, never before */
  lazy?: boolean;
  /** Its content stays at its real size and as it is while closed (a map) */
  early?: boolean;
  children: ReactNode;
}

/** One of them: its title and its summary, always in sight, then what it holds. */
export function FoldItem({ value, title, summary, away, ...panel }: ItemProps & { value: string }) {
  return (
    <Accordion.Item value={value}>
      <Accordion.Control>
        <span className="ows-disclosure-heading">
          <span className="ows-disclosure-title">{title}</span>
          {summary !== undefined && (
            <span className="ows-disclosure-summary" data-away={away || undefined}>
              {summary}
            </span>
          )}
        </span>
      </Accordion.Control>
      <FoldPanel {...panel} />
    </Accordion.Item>
  );
}

/** Tells, just before the page changes, that a fold opens or closes: only a class can. */
class Watch extends Component<{ open: boolean; move: () => void; children: ReactNode }> {
  getSnapshotBeforeUpdate(before: { open: boolean }) {
    if (before.open !== this.props.open) this.props.move();
    return null;
  }
  componentDidUpdate() {}
  render() {
    return this.props.children;
  }
}

/**
 * The content of a fold. It is laid out in one go, and what follows its card makes room for it (foldMotion.ts);
 * closing, it stays until its card is closed. Made as the fold opens, or before, once the page has arrived and rests.
 */
function FoldPanel({ lazy = false, early = false, children }: Pick<ItemProps, "lazy" | "early" | "children">) {
  const { value } = useAccordionItemContext(),
    fold = useAccordionContext();
  const open = fold.isItemActive(value);
  const [made, setMade] = useState(open);
  if (open && !made) setMade(true);
  // Still there while its card closes
  const [there, setThere] = useState(open);
  if (open && !there) setThere(true);
  const wanted = useRef(open);
  useLayoutEffect(() => {
    wanted.current = open;
  }, [open]);
  const born = useRef(performance.now());
  useEffect(() => (lazy || made ? undefined : whenResting(born.current, () => setMade(true))), [lazy, made]);
  // Open as the page comes: the others have their share of its height
  const first = useRef(open);
  useLayoutEffect(() => {
    if (first.current) shareAgain();
  }, []);
  const panel = useRef<HTMLDivElement>(null);
  const move = () => {
    if (panel.current)
      foldsMove(panel.current, open, () => {
        if (!wanted.current) flushSync(() => setThere(false));
      });
  };
  const content = <div {...fold.getStyles("content")}>{made && children}</div>;
  return (
    <Watch open={open} move={move}>
      <div
        {...fold.getStyles("panel")}
        data-early={early || undefined}
        ref={panel}
        role="region"
        id={fold.getRegionId(value)}
        aria-labelledby={fold.getControlId(value)}
        data-state={open ? "open" : there ? "closing" : "closed"}
        inert={!open}
      >
        {/* What it shows stops at the edge of its card, on the way */}
        <div className="ows-fold-cut">
          {early ? content : <Activity mode={there ? "visible" : "hidden"}>{content}</Activity>}
        </div>
      </div>
    </Watch>
  );
}

/**
 * A section that opens and closes; its title and summary stay visible. Closed at first unless
 * `defaultOpen`; `open` and `onOpenChange` let a page drive it. With `value`, the open section shows
 * that value under its title (a `Spec`), or, with `ownValue`, its content shows it itself.
 */
export function Fold({
  title,
  aside,
  value,
  unit,
  detail,
  ownValue = false,
  defaultOpen = false,
  open,
  onOpenChange,
  actions,
  children,
  className,
  ref,
  ...item
}: {
  title: ReactNode;
  aside?: ReactNode;
  /** The section's value, large on the left once open (the summary while closed) */
  value?: ReactNode;
  unit?: ReactNode;
  /** A second figure under the value */
  detail?: ReactNode;
  ownValue?: boolean;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  actions?: ReactNode;
  className?: string;
  ref?: Ref<HTMLDivElement>;
} & Pick<ItemProps, "lazy" | "early" | "children">) {
  const [own, setOwn] = useState(defaultOpen);
  const opened = open ?? own;
  const spec = value !== undefined && !ownValue;
  return (
    <FoldGroup
      ref={ref}
      className={className}
      value={opened ? "content" : null}
      onChange={(next) => {
        setOwn(next === "content");
        onOpenChange?.(next === "content");
      }}
    >
      <FoldItem
        {...item}
        value="content"
        title={title}
        summary={
          aside ??
          (value === undefined ? undefined : (
            <>
              {value}
              {unit && <> {unit}</>}
            </>
          ))
        }
        away={opened && (spec || ownValue)}
      >
        {spec ? (
          <Spec value={value} unit={unit} detail={detail}>
            {actions && <Group justify="flex-end">{actions}</Group>}
            {children}
          </Spec>
        ) : (
          <>
            {actions && (
              <Group justify="flex-end" mb="lg">
                {actions}
              </Group>
            )}
            {children}
          </>
        )}
      </FoldItem>
    </FoldGroup>
  );
}

/**
 * One row of an open section in two columns: on the left what it is (a small label, the value in
 * large type, a second figure, its own tools), on the right what sets it. Rows follow one another
 * with a rule between them.
 */
export function Spec({
  label,
  value,
  unit,
  detail,
  tools,
  children,
}: {
  label?: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  detail?: ReactNode;
  tools?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="ows-spec">
      <div className="ows-spec-side">
        {label && <div className="ows-spec-label">{label}</div>}
        <div className="ows-spec-value ows-num">
          {value}
          {unit && <small>{unit}</small>}
        </div>
        {detail && <div className="ows-spec-detail">{detail}</div>}
        {tools && <div className="ows-spec-tools">{tools}</div>}
      </div>
      <div className="ows-spec-body">{children}</div>
    </div>
  );
}
