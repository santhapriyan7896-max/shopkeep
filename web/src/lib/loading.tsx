// What a page shows while its data is on the way: the outline of what's coming, in the same places.
import type { ComponentProps, ReactNode } from "react";
import { Center } from "@astryxdesign/core/Center";
import { Divider } from "@astryxdesign/core/Divider";
import { HStack } from "@astryxdesign/core/HStack";
import { Skeleton as Shape } from "@astryxdesign/core/Skeleton";
import { Spinner } from "@astryxdesign/core/Spinner";
import { StackItem } from "@astryxdesign/core/Stack";
import { VStack } from "@astryxdesign/core/VStack";

// Waits a moment before fading in, so a page that loads at once doesn't flicker. Then a soft pulse
// runs down the page. (Astryx's own waits a second, then brightens in visible steps.)
const APPEAR = `
.sk-loading { animation: sk-appear 250ms ease-out 150ms backwards; }
.sk-loading .sk-shape { opacity: .45; animation: sk-pulse 1.8s ease-in-out infinite; }
@keyframes sk-appear { from { opacity: 0; } }
@keyframes sk-pulse { 50% { opacity: .85; } }
@media (prefers-reduced-motion: reduce) { .sk-loading, .sk-loading .sk-shape { animation: none; } }`;

const Skeleton = ({ index = 0, ...props }: ComponentProps<typeof Shape>) =>
  <Shape {...props} className="sk-shape" style={{ animationDelay: `${index * 120}ms` }} />;

// Different lengths, so the lines look like writing and not like bars.
const LONG = ["62%", "48%", "74%", "55%", "68%"];
const SHORT = ["34%", "42%", "28%", "38%", "24%"];
const pick = (from: string[], i: number) => from[i % from.length];
const times = (n: number, each: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => each(i));

export function Loading({ children }: { children: ReactNode }) {
  return (
    <VStack gap={4} width="100%" className="sk-loading" role="status" aria-busy="true" aria-label="Loading">
      <style href="sk-loading" precedence="default">{APPEAR}</style>
      {children}
    </VStack>
  );
}

// One line of text. `size` is the height of the letters it stands for.
export const Line = ({ width, size = "0.75rem", index = 0 }: { width: string; size?: string; index?: number }) =>
  <Skeleton width={width} height={size} radius="rounded" index={index} />;

const TwoBars = ({ i }: { i: number }) => (
  <VStack gap={2}>
    <Line width={pick(LONG, i)} index={i} />
    <Line width={pick(SHORT, i)} size="0.625rem" index={i} />
  </VStack>
);

// A list or table: a name with a line under it, and something short at the end.
export function Rows({ rows, hasIcon }: { rows: number; hasIcon?: boolean }) {
  return (
    <VStack width="100%">
      {times(rows, (i) => (
        <VStack key={i}>
          {i > 0 && <Divider variant="subtle" />}
          <HStack gap={3} vAlign="center" paddingBlock={3}>
            {hasIcon && <Skeleton width="1.25rem" height="1.25rem" radius="rounded" index={i} />}
            <StackItem size="fill"><TwoBars i={i} /></StackItem>
            <Line width="3.5rem" index={i} />
          </HStack>
        </VStack>
      ))}
    </VStack>
  );
}
export const RowsLoading = ({ rows = 5 }: { rows?: number }) => <Loading><Rows rows={rows} /></Loading>;

// A conversation, with bubbles on both sides.
export function ChatLoading() {
  const bubbles = [["52%", "2.25rem"], ["38%", "2.25rem", "end"], ["64%", "3.75rem"], ["30%", "2.25rem", "end"], ["46%", "2.25rem"]];
  return (
    <VStack padding={4} width="100%">
      <Loading>
        {bubbles.map(([width, height, side], i) => (
          <HStack key={i} hAlign={side ? "end" : "start"}><Skeleton width={width} height={height} radius={4} index={i} /></HStack>
        ))}
      </Loading>
    </VStack>
  );
}

// While the screen itself is still being downloaded.
export const ScreenLoading = () => <Center minHeight="60dvh"><Loading><HStack hAlign="center"><Spinner aria-hidden="true" /></HStack></Loading></Center>;
