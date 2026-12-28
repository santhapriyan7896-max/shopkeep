// Small pieces used by several screens.
import { useLayoutEffect, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Divider } from "@astryxdesign/core/Divider";
import { Heading } from "@astryxdesign/core/Heading";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { HStack } from "@astryxdesign/core/HStack";
import { Layout, LayoutContent, LayoutHeader } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { StackItem } from "@astryxdesign/core/Stack";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { pixel, proportional, Table, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { useUi } from "./app";
import { behind, StreetHeader } from "./art";
import { RowsLoading } from "./loading";

// Phones and small tablets: the menu folds away and screens show one thing at a time.
// Same point as the "lg" breakpoint AppShell uses.
export const COMPACT = "(max-width: 1023.98px)";

// `hasStreet` puts the street of shops beside the heading, where there is room for it.
export function PageHeader({ title, sub, actions, children, hasStreet }: { title: string; sub?: string; actions?: ReactNode; children?: ReactNode; hasStreet?: boolean }) {
  const isCompact = useMediaQuery(COMPACT);
  return (
    <LayoutHeader>
      <VStack gap={3} style={behind}>
        {hasStreet && !isCompact && <StreetHeader />}
        <HStack gap={3} vAlign="center" hAlign="between" wrap="wrap">
          <VStack gap={0.5}>
            <Heading level={1}>{title}</Heading>
            {sub && <Text color="secondary">{sub}</Text>}
          </VStack>
          {actions && <HStack gap={2} wrap="wrap" vAlign="center">{actions}</HStack>}
        </HStack>
        {children}
      </VStack>
    </LayoutHeader>
  );
}

// Every page has the same width, so the edges stay put when you switch. It is in rem to grow with the text,
// and stops lists from stretching across very wide monitors.
export const PAGE_WIDTH = "100rem";
export function Page({ tabs, children, ...header }: { title: string; sub?: string; actions?: ReactNode; tabs?: ReactNode; hasStreet?: boolean; children: ReactNode }) {
  return (
    <Layout contentWidth={PAGE_WIDTH} header={<PageHeader {...header}>{tabs}</PageHeader>} content={<LayoutContent>{children}</LayoutContent>} />
  );
}

// Shows an outline of the content (rows, unless `loading` says otherwise) or an error until the data is there.
export function Loaded<T>({ from, rows = 5, loading, children }: { from: { data?: T; error?: string; reload: () => void }; rows?: number; loading?: ReactNode; children: (data: T) => ReactNode }) {
  if (from.data !== undefined) return children(from.data);
  if (from.error) return <Banner status="error" title={from.error} endContent={<Button label="Try again" size="sm" onClick={from.reload} />} />;
  return loading ?? <RowsLoading rows={rows} />;
}

// A button that shows it's busy until its work is done, and shows any error as a message.
export function ActionButton({ action, ...props }: Omit<ComponentProps<typeof Button>, "onClick"> & { action: () => Promise<unknown> }) {
  const { run } = useUi();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      {...props}
      isLoading={busy}
      onClick={async () => {
        setBusy(true);
        await run(action);
        setBusy(false);
      }}
    />
  );
}

// A titled section in a bordered card. `isPlain` leaves the card out, for sections inside a side panel.
export function Block({ title, sub, end, children, isPlain, height }: { title: string; sub?: ReactNode; end?: ReactNode; children?: ReactNode; isPlain?: boolean; height?: string }) {
  const section = (
    <VStack as="section" gap={4}>
      <HStack gap={3} hAlign="between" vAlign="center" wrap="wrap">
        <VStack gap={0.5}>
          <Heading level={2}>{title}</Heading>
          {sub && <Text color="secondary">{sub}</Text>}
        </VStack>
        {end}
      </HStack>
      {children}
    </VStack>
  );
  return isPlain ? section : <Card height={height}>{section}</Card>;
}

// For a card that fills the height and scrolls by itself: it stops at the ends without bouncing, like the page (theme/shopkeep.ts).
export const scrollPane: CSSProperties = { overscrollBehaviorY: "none" };

// A bordered card for a list of records, with its filters in a bar on top.
export function ListPanel({ toolbar, children }: { toolbar?: ReactNode; children: ReactNode }) {
  const pad = useMediaQuery(COMPACT) ? 4 : 5;
  return (
    <Card padding={0}>
      {toolbar && <VStack paddingInline={pad} paddingBlock={3}>{toolbar}</VStack>}
      {toolbar && <Divider variant="subtle" />}
      <VStack gap={4} paddingInline={pad} paddingBlock={4}>{children}</VStack>
    </Card>
  );
}

export function Status({ variant, label, sub }: { variant: ComponentProps<typeof StatusDot>["variant"]; label: string; sub?: ReactNode }) {
  return (
    <VStack gap={0.5}>
      <HStack gap={1.5} vAlign="center">
        <StatusDot variant={variant} label={label} aria-hidden="true" />
        <Text>{label}</Text>
      </HStack>
      {sub && <Text type="supporting" color="secondary">{sub}</Text>}
    </VStack>
  );
}

// The name of a record in a list, which opens it.
export function RecordName({ name, label, sub, onClick }: { name: string; label: string; sub?: ReactNode; onClick: () => void }) {
  return (
    <VStack gap={0.5} hAlign="start">
      <Link label={label} color="primary" weight="bold" onClick={onClick}>{name}</Link>
      {sub && <Text type="supporting" color="secondary" maxLines={2}>{sub}</Text>}
    </VStack>
  );
}

export function TwoLines({ top, sub }: { top: ReactNode; sub?: ReactNode }) {
  return (
    <VStack gap={0.5}>
      <Text>{top}</Text>
      {sub && <Text type="supporting" color="secondary">{sub}</Text>}
    </VStack>
  );
}

export function CopyField({ label, value, done = "Copied" }: { label: string; value: string; done?: string }) {
  const { notify } = useUi();
  return (
    <HStack gap={2} vAlign="end">
      <StackItem size="fill"><TextInput label={label} value={value} isReadOnly width="100%" /></StackItem>
      <ActionButton label="Copy" action={async () => (await navigator.clipboard.writeText(value), notify(done))} />
    </HStack>
  );
}

// A column that shares the spare room, but is never narrower than this (in px, at 16px text).
export const atLeast = (px: number) => proportional(px, { minWidth: px });

// Records as a table. Where the table wouldn't fit (phones, small tablets), one record under the other
// with every value labelled, so nothing is off-screen. Column widths are written for 16px text, and
// scaled here to the real text size because Table only takes px.
export function Records<T extends Record<string, unknown>>({ empty, data = [], columns = [] }: { empty: ReactNode; data?: T[]; columns?: TableColumn<T>[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<{ width: number; scale: number }>();
  const hasData = data.length > 0;
  useLayoutEffect(() => {
    if (!box.current) return;
    const measure = () => {
      const width = box.current?.clientWidth ?? 0;
      const scale = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
      setRoom((r) => (r?.width === width && r.scale === scale ? r : { width, scale }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [hasData]);
  if (!hasData) return empty;

  const min = (c: TableColumn<T>) => (c.width ? (c.width.type === "pixel" ? c.width.value : c.width.minWidth ?? 0) : 0);
  const needed = columns.reduce((sum, c) => sum + min(c), 0) * (room?.scale ?? 1);
  return (
    <VStack ref={box} width="100%">
      {room && (needed <= room.width
        ? <Table<T> idKey="id" density="spacious" hasHover data={data} columns={columns.map((c) => ({ ...c, width: c.width?.type === "pixel" ? pixel(min(c) * room.scale) : proportional(min(c) || 1, { minWidth: min(c) * room.scale }) }))} />
        : <Stacked data={data} columns={columns} isRoomy={room.width > 560 * room.scale} />)}
    </VStack>
  );
}

function Stacked<T extends Record<string, unknown>>({ data, columns: [main, ...rest], isRoomy }: { data: T[]; columns: TableColumn<T>[]; isRoomy: boolean }) {
  const fields = rest.filter((c) => c.header);
  const actions = rest.filter((c) => !c.header);
  return (
    <VStack gap={4}>
      {data.map((item, i) => (
        <VStack key={String(item.id)} gap={3}>
          {i > 0 && <Divider />}
          <HStack gap={3} hAlign="between" vAlign="center">
            {main.renderCell?.(item)}
            {actions.map((c) => <HStack key={c.key}>{c.renderCell?.(item)}</HStack>)}
          </HStack>
          <MetadataList columns={isRoomy ? 2 : "single"} label={isRoomy ? { position: "top" } : { position: "start", width: "35%" }}>
            {fields.map((c) => <MetadataListItem key={c.key} label={c.header as string}>{c.renderCell?.(item)}</MetadataListItem>)}
          </MetadataList>
        </VStack>
      ))}
    </VStack>
  );
}
