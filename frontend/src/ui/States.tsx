import { Alert, Button, Center, Group, Skeleton, Stack, Text, ThemeIcon, Title } from "@mantine/core";
import { IconAlertTriangle, IconInbox } from "@tabler/icons-react";
import { type ReactNode, useContext, useLayoutEffect, useRef } from "react";

import { ApiError } from "../api/client";
import { useT } from "../i18n";
import { common } from "../i18n/common";
import { BigEmblem } from "./Emblem";
import { GlyphError, GlyphInfo } from "./icons";
import { PageModelContext } from "./Page";

/** The sign of how serious a line to check is, before it. */
export const SEVERITY_ICONS = {
  error: <GlyphError size={16} color="var(--mantine-color-red-6)" />,
  warning: <IconAlertTriangle size={16} color="var(--mantine-color-orange-6)" />,
  info: <GlyphInfo size={16} color="var(--mantine-color-blue-6)" />,
};

interface EmptyProps {
  icon?: ReactNode;
  /** The page's emblem, larger, in place of the icon */
  emblem?: boolean;
  /** The whole page is empty: in the middle of the screen */
  screen?: boolean;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}

/** A block in the middle of the screen: as high as the window less twice what is above it in the
    page (measured without the moves of its entrance), its content centred. */
function useScreenMiddle(on: boolean) {
  const block = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = block.current;
    if (!on || !node) return;
    const place = () => {
      let top = 0;
      for (let at: HTMLElement | null = node; at; at = at.offsetParent as HTMLElement | null) top += at.offsetTop;
      node.style.minHeight = `${Math.max(0, window.innerHeight - 2 * top)}px`;
    };
    place();
    const size = new ResizeObserver(place);
    size.observe(document.body);
    window.addEventListener("resize", place);
    return () => {
      size.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [on]);
  return block;
}

/** Nothing to show yet: says why and what to do next. */
export function EmptyState({ icon, emblem, screen, title, children, action }: EmptyProps) {
  const model = useContext(PageModelContext);
  const block = useScreenMiddle(!!screen);
  return (
    <Center ref={block} py={screen ? 0 : "xl"} px="md" className={screen ? "ows-empty-screen" : undefined}>
      <Stack align="center" gap="sm" maw={460} ta="center">
        {emblem && model ? (
          <BigEmblem model={model} />
        ) : (
          <ThemeIcon size={52} radius="xl" variant="light" color="gray" className="ows-empty-icon">
            {icon ?? <IconInbox size={26} stroke={1.5} />}
          </ThemeIcon>
        )}
        <Title order={3}>{title}</Title>
        {children && (
          <Text c="dimmed" size="sm">
            {children}
          </Text>
        )}
        {action && <Group mt="xs">{action}</Group>}
      </Stack>
    </Center>
  );
}

/** Placeholder with the rough shape of the content being loaded. */
export function LoadingState({ rows = 3, height = 18 }: { rows?: number; height?: number }) {
  const t = useT(common);
  return (
    <Stack gap="sm" aria-busy="true" aria-label={t("loading")}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={height} width={`${100 - i * 12}%`} radius="sm" />
      ))}
    </Stack>
  );
}

/** A failed request: the server's explanation and a way to try again. */
export function ErrorState({ error, onRetry, title }: { error: unknown; onRetry?: () => void; title?: ReactNode }) {
  const t = useT(common);
  const messages =
    error instanceof ApiError ? error.messages : [error instanceof Error ? error.message : String(error)];
  return (
    <Alert color="red" icon={<IconAlertTriangle size={18} />} title={title ?? t("error")}>
      <Stack gap={4}>
        {messages.map((m, i) => (
          <Text key={i} size="sm" style={{ whiteSpace: "pre-wrap" }}>
            {m}
          </Text>
        ))}
        {onRetry && (
          <Group mt={4}>
            <Button size="xs" variant="default" onClick={onRetry}>
              {t("retry")}
            </Button>
          </Group>
        )}
      </Stack>
    </Alert>
  );
}

/** Renders loading, error or the content of a query. */
export function QueryView<T>({
  query,
  children,
  loading,
  empty,
}: {
  query: { data: T | undefined; isLoading: boolean; error: unknown; refetch: () => unknown };
  children: (data: T) => ReactNode;
  loading?: ReactNode;
  /** Shown instead of children when it returns something for the data */
  empty?: (data: T) => ReactNode | null;
}) {
  if (query.isLoading) return loading ?? <LoadingState />;
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.data === undefined) return null;
  return empty?.(query.data) ?? children(query.data);
}
