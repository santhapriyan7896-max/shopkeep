// The big moving drawings of shop setup, one per step. Decoration only (hidden from screen readers).
// Every part rests where it belongs, so with "reduce motion" on, the same drawings simply stand still.
import { useId, type CSSProperties, type ReactNode } from "react";
import { BLUE, GREEN, INK, ORANGE, PAPER, PINK, TEAL, YELLOW } from "./art";

const MOTION = `
.sk-scene * { transform-box: fill-box; transform-origin: center; }
.sk-float { animation: sk-float 5s ease-in-out infinite; }
.sk-pop { animation: sk-pop 7s var(--ease-entrance) infinite backwards; }
.sk-scene .sk-sway { transform-origin: top; animation: sk-sway 4s ease-in-out infinite; }
.sk-scene .sk-wave { transform-origin: 0% 100%; animation: sk-wave 2.4s ease-in-out infinite; }
.sk-blink { animation: sk-blink 5s linear infinite; }
.sk-spin { animation: sk-spin 1.6s linear infinite; }
.sk-ride { animation: sk-ride .7s ease-in-out infinite; }
.sk-pass { animation: sk-pass 9s linear infinite; }
.sk-heart { animation: sk-heart 4s ease-out infinite backwards; }
.sk-drop { animation: sk-drop 4.5s cubic-bezier(.5, 0, .7, 1) infinite backwards; }
.sk-fall { animation: sk-fall 4s linear infinite backwards; }
.sk-step { animation: sk-step var(--duration-medium-max) var(--ease-entrance) backwards; }
@keyframes sk-float { 50% { transform: translateY(-9px); } }
@keyframes sk-pop { 0% { opacity: 0; transform: scale(.5); } 7%, 90% { opacity: 1; transform: none; } 100% { opacity: 0; transform: none; } }
@keyframes sk-sway { 0%, 100% { transform: rotate(-4deg); } 50% { transform: rotate(4deg); } }
@keyframes sk-wave { 0%, 100% { transform: rotate(-6deg); } 50% { transform: rotate(16deg); } }
@keyframes sk-blink { 0%, 94%, 100% { transform: none; } 97% { transform: scaleY(.1); } }
@keyframes sk-spin { to { transform: rotate(360deg); } }
@keyframes sk-ride { 50% { transform: translateY(-3px); } }
@keyframes sk-pass { to { transform: translateX(-480px); } }
@keyframes sk-heart { 0% { opacity: 0; transform: translateY(24px) scale(.6); } 25% { opacity: 1; } 100% { opacity: 0; transform: translateY(-70px); } }
@keyframes sk-drop { 0% { opacity: 0; transform: translateY(-150px); } 12% { opacity: 1; } 24%, 92% { opacity: 1; transform: none; } 100% { opacity: 0; transform: none; } }
@keyframes sk-fall { 0% { opacity: 0; transform: translateY(-120px); } 15%, 75% { opacity: 1; } 100% { opacity: 0; transform: translateY(170px) rotate(320deg); } }
@keyframes sk-step { from { opacity: 0; transform: translateY(18px); } }
@keyframes sk-fade { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .sk-scene, .sk-scene * { animation: none; }
  .sk-step { animation: sk-fade 200ms linear; }
}`;

const after = (s: number): CSSProperties => ({ animationDelay: `${s}s` });

function Scene({ children }: { children: ReactNode }) {
  return (
    <>
      <style href="sk-scenes" precedence="default">{MOTION}</style>
      <svg
        className="sk-scene" viewBox="0 0 480 400" aria-hidden="true" focusable="false"
        fill="none" stroke={INK} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"
        style={{ display: "block", width: "100%", height: "100%", pointerEvents: "none" }}
      >
        {children}
      </svg>
    </>
  );
}

const Ground = () => <path d="M24 348h432" />;

const Robot = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M60 22V8" />
    <circle className="sk-float" cx={60} cy={5} r={6} fill={ORANGE} />
    <path d="M24 122c0-20 12-32 36-32s36 12 36 32v26H24z" fill={BLUE} />
    <rect x={12} y={22} width={96} height={72} rx={24} fill={TEAL} />
    <rect x={25} y={37} width={70} height={42} rx={18} fill={PAPER} />
    <g className="sk-blink"><path d="M46 53v5M74 53v5" strokeWidth={6} /></g>
    <path d="M52 67c5 5 11 5 16 0" />
    <path className="sk-wave" d="M94 118c18-4 28-18 32-40" strokeWidth={9} />
    <path d="M26 116c-10 6-14 14-14 26" strokeWidth={9} />
  </g>
);

function Bubble({ x, y, width, color, delay, isRight }: { x: number; y: number; width: number; color: string; delay: number; isRight?: boolean }) {
  return (
    <g className="sk-pop" style={after(delay)}>
      <path d={isRight ? `M${x + width - 22} ${y + 38}l14 14v-16` : `M${x + 22} ${y + 38}l-14 14v-16`} fill={color} />
      <rect x={x} y={y} width={width} height={40} rx={14} fill={color} />
      <path d={`M${x + 16} ${y + 15}h${width - 32}M${x + 16} ${y + 26}h${(width - 32) * 0.6}`} />
    </g>
  );
}

const Awning = ({ x, y, width, count, color }: { x: number; y: number; width: number; count: number; color: string }) => {
  const w = width / count;
  return Array.from({ length: count }, (_, i) => (
    <path key={i} d={`M${x + i * w} ${y}h${w}v30a${w / 2} ${w / 2} 0 0 1 ${-w} 0z`} fill={i % 2 ? PAPER : color} />
  ));
};

export function WelcomeScene() {
  return (
    <Scene>
      <Ground />
      <path d="M96 172h288v176H96z" fill={YELLOW} />
      <path d="M120 212h240v76H120z" fill={PAPER} />
      <Robot x={176} y={146} />
      <path d="M84 288h312v60H84z" fill={ORANGE} />
      <path d="M84 302h312" />
      <Awning x={78} y={120} width={324} count={9} color={PINK} />
      <Bubble x={26} y={36} width={132} color={BLUE} delay={0.3} />
      <Bubble x={312} y={60} width={138} color={GREEN} delay={1.4} isRight />
      <g className="sk-float"><path d="M232 48v20M222 58h20" /></g>
      <path d="M44 348c-10-32 0-48 8-58 8 12 18 28 8 58zM436 348c-10-32 0-48 8-58 8 12 18 28 8 58z" fill={GREEN} />
    </Scene>
  );
}

// The shop's own front: the sign shows its name and logo as they're filled in.
export function ShopScene({ name, logo }: { name: string; logo: string | null }) {
  const id = useId();
  const label = name.trim() || "Your shop";
  const shown = [...label].length > 16 ? [...label].slice(0, 15).join("") + "…" : label;
  return (
    <Scene>
      <Ground />
      <path d="M76 148h328v200H76z" fill={YELLOW} />
      <rect x={96} y={226} width={164} height={94} rx={4} fill={PAPER} />
      <g className="sk-sway"><path d="M140 226v14l-18 10 7 14 8-4v38h32v-38l8 4 7-14-18-10h-26" fill={PINK} /></g>
      <g className="sk-sway" style={after(-1.5)}><path d="M218 226v14l-18 10 7 14 8-4v38h30v-38l8 4 5-14-16-10h-24" fill={BLUE} /></g>
      <path d="M292 348V228h82v120" fill={TEAL} />
      <rect x={304} y={242} width={58} height={48} rx={3} fill={PAPER} />
      <path d="M304 312h.1" strokeWidth={8} />
      <Awning x={64} y={160} width={352} count={9} color={ORANGE} />
      <rect x={64} y={52} width={352} height={104} rx={14} fill={PAPER} />
      <defs><clipPath id={id}><rect x={82} y={68} width={72} height={72} rx={14} /></clipPath></defs>
      {logo ? (
        <g key={logo} className="sk-step">
          <image href={logo} x={82} y={68} width={72} height={72} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id})`} />
          <rect x={82} y={68} width={72} height={72} rx={14} />
        </g>
      ) : (
        <g>
          <rect x={82} y={68} width={72} height={72} rx={14} strokeDasharray="7 7" />
          <path d="M118 92v24M106 104h24" />
        </g>
      )}
      <text
        x={172} y={114} stroke="none" fill="var(--color-text-primary)" fontSize={28} fontWeight={700}
        {...([...shown].length > 12 ? { textLength: 226, lengthAdjust: "spacingAndGlyphs" as const } : {})}
      >
        {shown}
      </text>
      <path d="M40 348c-10-32 0-48 8-58 8 12 18 28 8 58z" fill={GREEN} />
    </Scene>
  );
}

const Wheel = ({ x }: { x: number }) => (
  <g className="sk-spin">
    <circle cx={x} cy={322} r={26} fill={PAPER} />
    <path d={`M${x - 14} 322h28M${x} 308v28`} />
  </g>
);

const houses = (x: number) => (
  <g key={x} transform={`translate(${x} 0)`}>
    <path d="M20 348V228l46-34 46 34v120z" fill={PINK} />
    <path d="M52 348v-52h28v52M52 244h28v24H52z" fill={PAPER} />
    <path d="M190 348v-60M190 306l14-14" />
    <circle cx={190} cy={250} r={40} fill={GREEN} />
    <path d="M262 348V170h84v178z" fill={BLUE} />
    <path d="M280 192h18v22h-18zM312 192h18v22h-18zM280 236h18v22h-18zM312 236h18v22h-18z" fill={PAPER} />
    <path d="M424 348v-40M424 322l-10-10" />
    <circle cx={424} cy={284} r={28} fill={GREEN} />
  </g>
);

export function DeliveryScene() {
  return (
    <Scene>
      <g opacity={0.45}><g className="sk-pass">{houses(0)}{houses(480)}</g></g>
      <path d="M0 348h480" />
      <path className="sk-float" d="M330 76a20 20 0 0 1 38-8 18 18 0 0 1 28 14 14 14 0 0 1-4 28h-60a17 17 0 0 1-2-34z" fill={PAPER} />
      <g className="sk-ride">
        <rect x={112} y={166} width={94} height={84} rx={8} fill={ORANGE} />
        <path d="M148 166h22v32l-11-8-11 8z" fill={PAPER} />
        <path d="M112 312c0-38 22-56 56-56h52l16 46h32l22-100h-24" fill={YELLOW} />
        <path d="M112 312h152l6-14" />
        <path d="M206 250h42" strokeWidth={9} />
        <path d="M226 246l4-60c2-16 30-16 34 2l-4 38 24 14" fill={BLUE} />
        <path d="M254 194l34 14" strokeWidth={8} />
        <path d="M232 248l28 4 2 42" strokeWidth={10} />
        <circle cx={248} cy={146} r={24} fill={PAPER} />
        <path d="M223 148a25 25 0 0 1 50-4l-22 2z" fill={PINK} />
      </g>
      <Wheel x={138} />
      <Wheel x={294} />
      <path className="sk-float" d="M32 214h48M50 242h36M24 270h52" />
    </Scene>
  );
}

export function ProductsScene() {
  return (
    <Scene>
      <Ground />
      <path d="M70 348V84h340v264M52 348h36M392 348h36" />
      <g className="sk-sway">
        <path d="M130 84v18l-44 24 15 32 18-8v96h72v-96l18 8 15-32-44-24c-8 14-42 14-50 0" fill={ORANGE} />
        <path d="M140 176h30" />
      </g>
      <g className="sk-sway" style={after(-1.3)}>
        <path d="M252 84v18l-8 52 12 20-24 90h86l-24-90 12-20-8-52c-8 16-38 16-46 0" fill={TEAL} />
        <path d="M256 174h38" />
      </g>
      <g className="sk-sway" style={after(-2.6)}>
        <path d="M338 84v18h54l8 142h-32l-8-92-8 92h-30l8-142" fill={BLUE} />
        <path d="M330 122h63" />
      </g>
      <path d="M106 316h84v32h-84z" fill={YELLOW} />
      <path d="M96 304h104v14H96z" fill={PAPER} />
      <path d="M250 348c0-20 10-34 22-34l16 14 46 8v12z" fill={GREEN} />
      <g className="sk-pop" style={after(0.6)}>
        <path d="M196 214h62l18 20-18 20h-62z" fill={YELLOW} />
        <path d="M208 224h20M208 232h20M220 224c12 0 12 14-6 14l12 12" />
      </g>
      <g className="sk-float"><path d="M44 120v20M34 130h20M440 150v20M430 160h20" /></g>
    </Scene>
  );
}

export function InstagramScene() {
  const heart = "c-16-10-22-18-22-26a11 11 0 0 1 22-4 11 11 0 0 1 22 4c0 8-6 16-22 26z";
  return (
    <Scene>
      <Ground />
      <rect x={152} y={36} width={176} height={312} rx={26} fill={PAPER} />
      <path d="M220 54h40" />
      <circle cx={184} cy={84} r={14} fill={PINK} />
      <path d="M208 80h56M208 91h32M152 110h176" />
      <g className="sk-pop" style={after(0.3)}><rect x={168} y={126} width={96} height={34} rx={15} fill={BLUE} /><path d="M184 143h62" /></g>
      <g className="sk-pop" style={after(1.2)}><rect x={206} y={172} width={106} height={34} rx={15} fill={GREEN} /><path d="M222 189h72" /></g>
      <g className="sk-pop" style={after(2.3)}><rect x={168} y={218} width={74} height={34} rx={15} fill={BLUE} /><path d="M184 235h42" /></g>
      <g className="sk-pop" style={after(3.1)}><rect x={190} y={264} width={122} height={46} rx={15} fill={GREEN} /><path d="M206 281h88M206 294h52" /></g>
      <path d="M212 330h56" />
      <g className="sk-heart" style={after(0.5)}><path d={`M92 190${heart}`} fill={PINK} /></g>
      <g className="sk-heart" style={after(2)}><path d={`M394 236${heart}`} fill={PINK} /></g>
      <g className="sk-heart" style={after(3)}><path d={`M408 142${heart}`} fill={ORANGE} /></g>
      <path d="M52 348c-10-32 0-48 8-58 8 12 18 28 8 58z" fill={GREEN} />
      <path d="M390 302h52v46h-52zM382 288h68v16h-68zM416 288v60" fill={YELLOW} />
    </Scene>
  );
}

const Coin = ({ x, y, delay }: { x: number; y: number; delay: number }) => (
  <g className="sk-drop" style={after(delay)}>
    <circle cx={x} cy={y} r={24} fill={YELLOW} />
    <path d={`M${x - 9} ${y - 11}h18M${x - 9} ${y - 3}h18M${x - 2} ${y - 11}c12 0 12 15-7 15l12 11`} />
  </g>
);

export function PaymentsScene() {
  return (
    <Scene>
      <Ground />
      <rect x={70} y={60} width={160} height={288} rx={24} fill={PAPER} />
      <path d="M132 78h36" />
      <path d="M100 118h34v34h-34zM166 118h34v34h-34zM100 184h34v34h-34z" fill={BLUE} />
      <path d="M146 118v20M146 152h12M146 168h54M166 184h12v14h22M146 184v34h34M192 210v8" />
      <rect x={96} y={242} width={108} height={34} rx={17} fill={TEAL} />
      <path d="M120 259h60M122 304h56" />
      <g className="sk-pop" style={after(1)}>
        <circle cx={226} cy={92} r={32} fill={GREEN} />
        <path d="M211 93l11 11 19-22" strokeWidth={6} />
      </g>
      <Coin x={302} y={196} delay={0.4} />
      <Coin x={346} y={180} delay={1.1} />
      <Coin x={386} y={198} delay={1.8} />
      <path d="M262 214h168l-14 134H276z" fill={ORANGE} />
      <path d="M254 206h184v24H254z" fill={PINK} />
      <path d="M316 280h60" />
    </Scene>
  );
}

const CONFETTI: [number, number, string][] = [
  [48, 120, PINK], [96, 60, YELLOW], [140, 150, BLUE], [176, 44, GREEN], [226, 84, ORANGE], [282, 40, TEAL], [322, 128, PINK], [364, 62, BLUE], [410, 134, YELLOW], [440, 74, GREEN],
];

export function LiveScene({ isLive }: { isLive: boolean }) {
  return (
    <Scene>
      <Ground />
      <Robot x={176} y={146} />
      <path d="M84 288h312v60H84z" fill={ORANGE} />
      <path d="M84 302h312" />
      <path d="M116 246h52v42h-52z" fill={YELLOW} />
      <path d="M142 246v42" />
      <g>
        <rect x={318} y={218} width={84} height={42} rx={21} fill={isLive ? GREEN : PAPER} />
        <circle cx={isLive ? 381 : 339} cy={239} r={14} fill={PAPER} />
        <path d="M360 260v28" />
      </g>
      {isLive
        ? CONFETTI.map(([x, y, color], i) => <rect key={x} className="sk-fall" style={after((i * 7 % 10) * 0.35)} x={x} y={y} width={12} height={18} rx={3} fill={color} />)
        : <Bubble x={60} y={70} width={150} color={BLUE} delay={0.3} />}
    </Scene>
  );
}
