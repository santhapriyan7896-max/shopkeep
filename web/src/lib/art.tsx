// Shopkeep's illustrations: flat drawings in the theme's own colours, so they follow light and dark.
// They are decoration only (hidden from screen readers), and faint on purpose.
import type { CSSProperties, ReactNode } from "react";

// How strong the drawings are, from 0 (gone) to 1 (full colour). Change them here for the whole app.
const STRENGTH = { spot: 0.6, scene: 0.3, corner: 0.28 };

export const INK = "var(--color-icon-secondary)";
export const PAPER = "var(--color-background-card)";
export const ORANGE = "var(--color-border-orange)";
export const TEAL = "var(--color-border-teal)";
export const PINK = "var(--color-border-pink)";
export const YELLOW = "var(--color-border-yellow)";
export const BLUE = "var(--color-border-blue)";
export const GREEN = "var(--color-border-green)";

function Drawing({ box, opacity, style, children, fit }: { box: string; opacity: number; style: CSSProperties; children: ReactNode; fit?: string }) {
  return (
    <svg
      viewBox={box} preserveAspectRatio={fit} aria-hidden="true" focusable="false"
      fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
      style={{ display: "block", pointerEvents: "none", opacity, ...style }}
    >
      {children}
    </svg>
  );
}

// ── Empty screens ─────────────────────────────────────────────
const Ground = () => <path d="M22 124h156" />;
const Glow = ({ color }: { color: string }) => <ellipse cx={100} cy={74} rx={78} ry={54} fill={color} stroke="none" opacity={0.22} />;
const Spark = ({ x, y }: { x: number; y: number }) => <path d={`M${x} ${y - 5}v10M${x - 5} ${y}h10`} />;

const SPOTS = {
  // Shopping bags and a parcel
  orders: (
    <>
      <Glow color={ORANGE} />
      <Ground />
      <path d="M58 54h54l7 70H51z" fill={ORANGE} />
      <path d="M72 64V48a13 13 0 0 1 26 0v16" />
      <path d="M85 98c-9-6-12-10-12-14a6 6 0 0 1 12-2 6 6 0 0 1 12 2c0 4-3 8-12 14z" fill={PAPER} />
      <path d="M118 88h42v36h-42z" fill={TEAL} />
      <path d="M133 88h12v14l-6-4-6 4z" fill={PAPER} />
      <Spark x={136} y={50} />
      <Spark x={36} y={76} />
      <circle cx={156} cy={66} r={3} />
    </>
  ),
  // A phone with messages coming in
  chats: (
    <>
      <Glow color={BLUE} />
      <Ground />
      <rect x={72} y={22} width={56} height={102} rx={10} fill={PAPER} />
      <path d="M93 31h14" />
      <rect x={80} y={42} width={28} height={12} rx={6} fill={BLUE} stroke="none" />
      <rect x={92} y={60} width={28} height={12} rx={6} fill={GREEN} stroke="none" />
      <rect x={80} y={78} width={34} height={12} rx={6} fill={BLUE} stroke="none" />
      <path d="M86 108h28" />
      <path d="M34 40h32a8 8 0 0 1 8 8v14a8 8 0 0 1-8 8H48l-10 9v-9h-4a8 8 0 0 1-8-8V48a8 8 0 0 1 8-8z" fill={PINK} />
      <path d="M38 52h24M38 59h15" />
      <path d="M134 60h32a8 8 0 0 1 8 8v14a8 8 0 0 1-8 8h-4v9l-10-9h-18a8 8 0 0 1-8-8V68a8 8 0 0 1 8-8z" fill={YELLOW} />
      <path d="M141 75h.1M150 75h.1M159 75h.1" strokeWidth={5} />
    </>
  ),
  // A clothes rail
  products: (
    <>
      <Glow color={TEAL} />
      <Ground />
      <path d="M40 124V28h120v96" />
      <path d="M67 28v8M103 28v8M137 28v8" />
      <path d="M58 38l-14 10 6 13 6-4v35h24V57l6 4 6-13-14-10c-3 6-17 6-20 0z" fill={ORANGE} />
      <path d="M64 70h8" />
      <path d="M96 38l-3 22 5 8-9 32h30l-9-32 5-8-3-22c-3 7-13 7-16 0z" fill={PINK} />
      <path d="M98 68h12" />
      <path d="M124 40h26l3 58h-13l-3-38-3 38h-13z" fill={BLUE} />
      <path d="M124 48h27" />
      <path d="M52 112h30v12H52z" fill={YELLOW} />
      <path d="M100 124c0-6 4-12 8-12l6 5 16 3v4z" fill={GREEN} />
    </>
  ),
  // A list being filled in
  enquiries: (
    <>
      <Glow color={PINK} />
      <Ground />
      <rect x={62} y={26} width={70} height={98} rx={7} fill={ORANGE} />
      <rect x={70} y={38} width={54} height={78} rx={3} fill={PAPER} />
      <rect x={82} y={20} width={30} height={13} rx={5} fill={YELLOW} />
      <path d="M78 54l4 4 6-8M78 74l4 4 6-8" />
      <path d="M96 55h20M96 75h20M96 95h12" />
      <circle cx={83} cy={95} r={4} />
      <path d="M156 48l10 6-28 46-12 7 2-13z" fill={TEAL} />
      <path d="M150 58l10 6" />
      <path d="M32 106h22v18H32zM36 90h18v16H36z" fill={BLUE} />
    </>
  ),
  // A glass of chai while it's quiet
  quiet: (
    <>
      <Glow color={YELLOW} />
      <Ground />
      <path d="M74 60h44l-6 58H80z" fill={PAPER} />
      <path d="M75.5 74h41l-4.5 44H80z" fill={ORANGE} />
      <path d="M88 84l2 24M104 84l-2 24" />
      <path d="M86 48c-6-7 6-11 0-19M98 48c-6-7 6-11 0-19M110 48c-6-7 6-11 0-19" />
      <ellipse cx={96} cy={121} rx={30} ry={4} fill={TEAL} />
      <circle cx={146} cy={112} r={11} fill={YELLOW} />
      <path d="M142 109h.1M149 107h.1M146 115h.1" strokeWidth={3} />
      <Spark x={46} y={58} />
      <Spark x={146} y={62} />
    </>
  ),
  // Looking for something that isn't there
  search: (
    <>
      <Glow color={BLUE} />
      <Ground />
      <path d="M36 92h34v32H36zM132 100h30v24h-30z" fill={YELLOW} />
      <path d="M48 92v10h10V92M142 100v8h9v-8" />
      <path d="M116 88l24 26" strokeWidth={9} />
      <circle cx={96} cy={66} r={32} fill={PAPER} />
      <circle cx={96} cy={66} r={24} fill={TEAL} />
      <path d="M82 62a15 15 0 0 1 12-11" />
      <Spark x={146} y={48} />
    </>
  ),
  // The assistant waving from behind the counter
  hello: (
    <>
      <Glow color={GREEN} />
      <Ground />
      <path d="M100 30V20" />
      <circle cx={100} cy={17} r={4} fill={ORANGE} />
      <rect x={72} y={30} width={56} height={42} rx={14} fill={TEAL} />
      <rect x={80} y={39} width={40} height={24} rx={10} fill={PAPER} />
      <path d="M91 49v3M109 49v3" strokeWidth={4} />
      <path d="M95 57c3 3 7 3 10 0" />
      <path d="M78 94c0-10 8-16 22-16s22 6 22 16z" fill={BLUE} />
      <path d="M122 88c10-2 16-10 18-22" strokeWidth={6} />
      <path d="M148 58l5-5M151 67h7M141 52v-7" />
      <path d="M44 94h112v30H44z" fill={ORANGE} />
      <path d="M44 104h112" />
      <path d="M56 78h16v16H56z" fill={YELLOW} />
    </>
  ),
};
export type Spot = keyof typeof SPOTS;

// For the `icon` of an EmptyState. `isSmall` is for lists and side panels.
export function SpotArt({ name, isSmall }: { name: Spot; isSmall?: boolean }) {
  const width = isSmall ? "9rem" : "13rem";
  return <Drawing box="16 8 168 122" opacity={STRENGTH.spot} style={{ width, maxWidth: "100%", height: "auto" }}>{SPOTS[name]}</Drawing>;
}

// ── Corners of the number cards ───────────────────────────────
const CORNERS = {
  bag: (
    <>
      <path d="M14 24h36l5 34H9z" fill={ORANGE} />
      <path d="M23 32V19a9 9 0 0 1 18 0v13" />
    </>
  ),
  money: (
    <>
      <path d="M6 24h44v28H6z" fill={GREEN} />
      <circle cx={28} cy={38} r={8} fill={PAPER} />
      <path d="M24.5 34.5h7M24.5 38h7M28.5 38h-3l5 5" />
      <circle cx={49} cy={51} r={9} fill={YELLOW} />
      <path d="M13 17h40v24" />
    </>
  ),
  parcel: (
    <>
      <path d="M8 24l24-11 24 11v25L32 60 8 49z" fill={YELLOW} />
      <path d="M8 24l24 11 24-11M32 35v25M20 18.5l24 11v9" />
    </>
  ),
  bubble: (
    <>
      <path d="M12 12h34a7 7 0 0 1 7 7v17a7 7 0 0 1-7 7H28L16 54V43h-4a7 7 0 0 1-7-7V19a7 7 0 0 1 7-7z" fill={PINK} />
      <path d="M17 28h.1M29 28h.1M41 28h.1" strokeWidth={5} />
    </>
  ),
};
export type Corner = keyof typeof CORNERS;

// What a drawing sits behind: its parent needs `behind` so the drawing stays under the text.
export const behind: CSSProperties = { position: "relative", isolation: "isolate" };
const under: CSSProperties = { position: "absolute", zIndex: -1 };

export function CornerArt({ name }: { name: Corner }) {
  return <Drawing box="4 8 56 54" fit="xMaxYMax meet" opacity={STRENGTH.corner} style={{ ...under, insetInlineEnd: 0, insetBlockEnd: 0, height: "72%", maxWidth: "50%" }}>{CORNERS[name]}</Drawing>;
}

// ── The street of shops ───────────────────────────────────────
const FLOOR = 212;

function Shop({ x, width, height, wall, awning, children }: { x: number; width: number; height: number; wall: string; awning: string; children?: ReactNode }) {
  const top = FLOOR - height;
  const count = 6;
  const stripe = (width + 12) / count;
  return (
    <g transform={`translate(${x} ${top})`}>
      <rect width={width} height={height} rx={3} fill={wall} />
      <path d={`M-5 0h${width + 10}`} strokeWidth={5} />
      <rect x={width * 0.18} y={12} width={width * 0.64} height={20} rx={4} fill={PAPER} />
      <path d={`M${width * 0.3} 22h${width * 0.4}`} />
      {/* window and door */}
      <rect x={12} y={height - 62} width={width * 0.52} height={42} rx={2} fill={PAPER} />
      <path d={`M${width - 44} ${height}v-64h32v64`} fill={PAPER} />
      <path d={`M${width - 19} ${height - 30}v5`} />
      <g transform={`translate(12 ${height - 20})`}>{children}</g>
      {/* awning */}
      {Array.from({ length: count }, (_, i) => (
        <path key={i} d={`M${-6 + i * stripe} 42h${stripe}v20a${stripe / 2} ${stripe / 2} 0 0 1 ${-stripe} 0z`} fill={i % 2 ? PAPER : awning} />
      ))}
    </g>
  );
}

const Tree = ({ x, size = 1 }: { x: number; size?: number }) => (
  <g transform={`translate(${x} ${FLOOR}) scale(${size})`}>
    <path d="M0 0v-52M0-24l12-12" strokeWidth={4} />
    <path d="M-28-58a20 20 0 0 1 10-32 22 22 0 0 1 40 2 19 19 0 0 1 6 32 20 20 0 0 1-28 8 20 20 0 0 1-28-10z" fill={GREEN} />
  </g>
);

const Rickshaw = ({ x }: { x: number }) => (
  <g transform={`translate(${x} ${FLOOR})`}>
    <path d="M4-14v-24h70l16 14v10z" fill={GREEN} />
    <path d="M2-38c0-24 6-32 20-32h26c14 0 20 10 26 32z" fill={YELLOW} />
    <path d="M34-70v32M52-38l-2-22h6c6 4 10 12 13 22z" fill={PAPER} />
    <circle cx={22} cy={-10} r={10} fill={PAPER} />
    <circle cx={78} cy={-10} r={10} fill={PAPER} />
    <path d="M22-10h.1M78-10h.1" strokeWidth={5} />
  </g>
);

const Scooter = ({ x }: { x: number }) => (
  <g transform={`translate(${x} ${FLOOR})`}>
    <rect x={-6} y={-62} width={32} height={28} rx={3} fill={ORANGE} />
    <path d="M10-62v10" />
    <path d="M-4-14c0-14 8-20 20-20h18l6 16h12l8-34h-9" />
    <path d="M-4-14c0-14 8-20 20-20h18l6 16h12v6H-4z" fill={TEAL} />
    <circle cx={6} cy={-9} r={9} fill={PAPER} />
    <circle cx={64} cy={-9} r={9} fill={PAPER} />
    <path d="M60-52l4 43" />
  </g>
);

const shirt = (x: number, color: string) => <path key={x} d={`M${x} -30l-6 5 3 6 3-2v17h12v-17l3 2 3-6-6-5c-2 3-10 3-12 0z`} fill={color} />;
const jar = (x: number, color: string) => <path key={x} d={`M${x} 0v-14h10V0zM${x + 1} -18h8`} fill={color} />;

function Street() {
  return (
    <>
      <path d={`M-1000 ${FLOOR}h3200`} />
      <Tree x={40} />
      <Shop x={92} width={150} height={142} wall={BLUE} awning={ORANGE}>{shirt(14, PINK)}{shirt(42, YELLOW)}</Shop>
      <Scooter x={266} />
      <Shop x={356} width={166} height={160} wall={YELLOW} awning={TEAL}>{jar(8, ORANGE)}{jar(26, GREEN)}{jar(44, PINK)}{jar(62, BLUE)}</Shop>
      <Tree x={564} size={1.15} />
      <Shop x={612} width={150} height={134} wall={PINK} awning={BLUE}>{shirt(14, TEAL)}{shirt(42, ORANGE)}</Shop>
      <Rickshaw x={786} />
      <Shop x={904} width={160} height={152} wall={TEAL} awning={PINK}>{jar(8, YELLOW)}{jar(26, PINK)}{jar(44, ORANGE)}{jar(62, GREEN)}</Shop>
      <Tree x={1112} size={0.95} />
      {/* string lights from roof to roof */}
      <path d="M242 74q57 40 114-18M522 56q45 42 90 26M762 82q71 44 142-18" />
      {[[270, 87], [300, 88], [330, 76], [546, 73], [570, 82], [594, 84], [796, 95], [833, 95], [870, 82]].map(([x, y]) => <circle key={x} cx={x} cy={y + 4} r={4} fill={YELLOW} />)}
    </>
  );
}

// Along the bottom of a screen, behind everything. On narrow screens the ends are cut off.
export function StreetBackdrop() {
  return <Drawing box="0 36 1160 180" fit="xMidYMax slice" opacity={STRENGTH.scene} style={{ ...under, insetInline: 0, insetBlockEnd: 0, width: "100%", height: "min(16vw + 6rem, 34dvh)" }}><Street /></Drawing>;
}

// Three shops standing on the first card under a page's heading.
export function StreetHeader() {
  return <Drawing box="0 44 780 169" fit="xMaxYMax meet" opacity={STRENGTH.scene} style={{ ...under, insetInlineEnd: 0, insetBlockEnd: "calc(-1 * var(--spacing-4))", height: "calc(100% + var(--spacing-6))" }}><Street /></Drawing>;
}

// The end of a short page. The shops are the same size on every page; on a wider one only the road gets longer.
export function StreetFooter() {
  return <Drawing box="0 36 1160 178" fit="xMidYMax meet" opacity={STRENGTH.scene} style={{ width: "100%", height: "auto", maxHeight: "7rem" }}><Street /></Drawing>;
}
