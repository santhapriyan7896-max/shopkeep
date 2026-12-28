// The sales section on Home: a few totals, sales for each day, and what sold most.
import type { CSSProperties } from "react";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { List, ListItem } from "@astryxdesign/core/List";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { VStack } from "@astryxdesign/core/VStack";
import type { Analytics } from "./api";
import { num, rupees } from "./format";
import { Line, Loading } from "./loading";
import { Block, Loaded } from "./parts";

export function AnalyticsBlock({ from, days, onDays }: { from: { data?: Analytics; error?: string; reload: () => void }; days: string; onDays: (days: string) => void }) {
  return (
    <Block
      title="Sales"
      sub="Paid and confirmed orders, by the day they were placed."
      end={
        <SegmentedControl label="Show sales for" size="sm" value={days} onChange={onDays}>
          <SegmentedControlItem value="7" label="7 days" />
          <SegmentedControlItem value="30" label="30 days" />
        </SegmentedControl>
      }
    >
      <Loaded from={from} loading={<Loading><AnalyticsLoading /></Loading>}>{(a) => <Numbers a={a} />}</Loaded>
    </Block>
  );
}

function Numbers({ a }: { a: Analytics }) {
  return (
    <VStack gap={5}>
      <Grid columns={{ minWidth: 140, max: 4 }} gap={4}>
        <Total label="Sales" value={rupees(a.sales)} note={change(a.sales, a.before.sales, a.days)} />
        <Total label="Orders" value={num(a.orders)} note={change(a.orders, a.before.orders, a.days)} />
        <Total label="Average order" value={a.orders ? rupees(Math.round(a.sales / a.orders)) : "–"} />
        <Total label="Customers who messaged" value={num(a.customers)} />
      </Grid>
      {a.orders ? (
        <Grid columns={{ minWidth: 280, max: 2 }} gap={6}>
          <VStack gap={3}>
            <Heading level={3}>Sales by day</Heading>
            <DayBars daily={a.daily} />
          </VStack>
          <VStack gap={3}>
            <Heading level={3}>Top products</Heading>
            <List hasDividers edge="flush">
              {a.products.map((p) => (
                <ListItem key={p.name} label={p.name} description={`${num(p.sold)} sold`} endContent={<Text hasTabularNumbers>{rupees(p.sales)}</Text>} />
              ))}
            </List>
          </VStack>
        </Grid>
      ) : (
        <EmptyState isCompact title={`No sales in the last ${a.days} days`} description="Your daily sales and top products will show up here." />
      )}
    </VStack>
  );
}

function Total({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <VStack gap={0.5}>
      <Text color="secondary">{label}</Text>
      <Text type="display-3" hasTabularNumbers>{value}</Text>
      {note && <Text type="supporting" color="secondary">{note}</Text>}
    </VStack>
  );
}

// Nothing to compare with when nothing sold before.
function change(now: number, before: number, days: number) {
  if (!before) return undefined;
  const pct = Math.round(((now - before) / before) * 100);
  return pct ? `${num(Math.abs(pct))}% ${pct > 0 ? "more" : "less"} than the ${days} days before` : `Same as the ${days} days before`;
}

// The top of the scale: the next round number that also halves to a whole one.
function roundUp(n: number) {
  const unit = 10 ** Math.floor(Math.log10(Math.max(n, 10)));
  return [1, 2, 4, 6, 8, 10].map((m) => m * unit).find((m) => m >= n)!;
}

const HEIGHT = "10rem";
const line: CSSProperties = { position: "absolute", insetInline: 0, borderTop: "var(--border-width) solid var(--color-border)" };
// The day is a plain date, so it's read and written as UTC to stay the same day everywhere.
const dayName = (day: string, options: Intl.DateTimeFormatOptions) => new Date(day).toLocaleDateString("en-IN", { timeZone: "UTC", ...options });

function DayBars({ daily }: { daily: Analytics["daily"] }) {
  const top = roundUp(Math.max(...daily.map((d) => d.sales)));
  const isWeek = daily.length <= 7;
  const marks = [top, top / 2, 0];
  return (
    <HStack gap={2}>
      <VStack hAlign="end" vAlign="between" height={HEIGHT} aria-hidden="true">
        {marks.map((m) => <Text key={m} type="supporting" color="secondary" hasTabularNumbers style={{ lineHeight: 0 }}>{rupees(m)}</Text>)}
      </VStack>
      <StackItem size="fill" style={{ minWidth: 0 }}>
        <VStack gap={2}>
          <HStack role="list" aria-label="Sales by day" height={HEIGHT} style={{ position: "relative" }}>
            {marks.map((m) => <StackItem key={m} aria-hidden="true" style={{ ...line, insetBlockEnd: `${(m / top) * 100}%` }} />)}
            {daily.map((d) => {
              const about = `${dayName(d.day, { weekday: "short", day: "numeric", month: "short" })}: ${rupees(d.sales)}, ${num(d.orders)} ${d.orders === 1 ? "order" : "orders"}`;
              return (
                <Tooltip key={d.day} content={about} delay={0}>
                  {/* The whole column answers to the pointer, not only the bar. */}
                  <VStack role="listitem" aria-label={about} hAlign="center" vAlign="end" height="100%" style={{ flex: "1 1 0", minWidth: 0, position: "relative" }}>
                    <StackItem style={bar(d.sales / top)} />
                  </VStack>
                </Tooltip>
              );
            })}
          </HStack>
          <HStack aria-hidden="true">
            {daily.map((d, i) => (
              <HStack key={d.day} hAlign="center" style={{ flex: "1 1 0", minWidth: 0 }}>
                {/* A month has room for one date a week, counted back from today. */}
                {(isWeek || (daily.length - 1 - i) % 7 === 3) && (
                  <Text type="supporting" color="secondary" style={{ whiteSpace: "nowrap" }}>{dayName(d.day, isWeek ? { weekday: "short" } : { day: "numeric", month: "short" })}</Text>
                )}
              </HStack>
            ))}
          </HStack>
        </VStack>
      </StackItem>
    </HStack>
  );
}

const bar = (share: number): CSSProperties => ({
  width: "70%",
  maxWidth: "1.5rem",
  height: `${share * 100}%`,
  background: "var(--color-data-categorical-blue)",
  borderRadius: "var(--radius-inner) var(--radius-inner) 0 0",
});

export function AnalyticsLoading() {
  return (
    <VStack gap={5}>
      <Grid columns={{ minWidth: 140, max: 4 }} gap={4}>
        {["Sales", "Orders", "Average order", "Customers who messaged"].map((label, i) => (
          <VStack key={label} gap={0.5}>
            <Text color="secondary">{label}</Text>
            <HStack vAlign="center" height="2rem"><Line width="4rem" size="1.25rem" index={i} /></HStack>
          </VStack>
        ))}
      </Grid>
    </VStack>
  );
}
