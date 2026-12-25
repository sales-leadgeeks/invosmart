import { move } from "./move";
import { Art } from "./objects";

/** One small drawing per feature on the landing page, in the style of objects.tsx. Each moves the way the feature works. */

const INK = "var(--art-ink)";
const DEEP = "var(--art-deep)";
const PAPER = "var(--art-paper)";
const TINT = "var(--art-tint)";
const PINK = "var(--art-pink)";
const ROSE = "var(--art-rose)";
const YELLOW = "var(--art-yellow)";
const GOLD = "var(--art-gold)";

const TEXT = { fontFamily: "var(--font-narrow), Arial, sans-serif", fontWeight: 700 } as const;

/** A sheet from the set, `x` and `y` at its top left corner. */
const Sheet = ({ x, y, header = INK }: { x: number; y: number; header?: string }) => (
  <g transform={`translate(${x} ${y})`}>
    <rect width="92" height="122" rx="3" fill={PAPER} />
    <path d="M0 3a3 3 0 0 1 3-3h86a3 3 0 0 1 3 3v15H0z" fill={header} />
    <path d="M10 28h34v7H10z" fill={DEEP} />
    <path d="M10 46h44v5H10zM68 46h14v5H68zM10 60h36v5H10zM68 60h14v5H68zM10 74h40v5H10zM68 74h14v5H68z" fill={TINT} />
    <path d="M48 94h34v11H48z" fill={header} />
  </g>
);

/** The same invoice, again and again: sheets come out of a machine one after the other. */
export const Recurring = ({ className }: { className?: string }) => (
  <Art width={480} height={300} className={className}>
    <g {...move("translateY(-54px)")}><Sheet x={58} y={128} /></g>
    <g {...move("translateY(-54px)", { delay: 70 })}><Sheet x={194} y={128} header={ROSE} /></g>
    <g {...move("translateY(-54px)", { delay: 140 })}><Sheet x={330} y={128} header={GOLD} /></g>
    <rect x="28" y="196" width="424" height="78" rx="8" fill={INK} />
    <path d="M28 204a8 8 0 0 1 8-8h408a8 8 0 0 1 8 8v4H28z" fill={DEEP} />
    <circle cx="404" cy="241" r="19" fill={YELLOW} />
    <g {...move("rotate(180deg)")}>
      <path d="M394 241a10 10 0 0 1 17-7M414 241a10 10 0 0 1-17 7" fill="none" stroke="var(--art-deep-line)" strokeWidth="3.5" strokeLinecap="round" />
      <path d="m412 227 1 9-9-1zM396 255l-1-9 9 1z" fill={DEEP} />
    </g>
    <path d="M54 234h70v8H54zM54 248h40v6H54z" fill={PAPER} opacity=".55" />
  </Art>
);

/** An offer, and the invoice it becomes. */
export const Quote = ({ className }: { className?: string }) => (
  <Art width={240} height={150} className={className}>
    <g {...move("translateX(-10px) rotate(-3deg)")}>
      <rect x="42" y="16" width="86" height="116" rx="3" fill={PINK} />
      <rect x="49" y="23" width="72" height="102" rx="2" fill="none" stroke="var(--art-rose-line)" strokeWidth="2.5" strokeDasharray="6 5" />
      <path d="M60 38h32v7H60zM60 56h48v5H60zM60 69h38v5H60z" fill={ROSE} />
    </g>
    <g {...move("translateX(10px) rotate(3deg)", { delay: 40 })}><Sheet x={108} y={14} /></g>
    <g {...move("scale(1.18)", { delay: 100 })}>
      <circle cx="110" cy="106" r="20" fill={YELLOW} />
      <path d="m101 107 6 6 12-13" fill="none" stroke="var(--art-deep-line)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  </Art>
);

const Clock = ({ x, color, hour }: { x: number; color: string; hour: number }) => (
  <g transform={`translate(${x} 75)`}>
    <circle r="32" fill={color} />
    <circle r="25" fill={PAPER} />
    <g transform={`rotate(${hour * 30})`}><path d="M-2 2V-13a2 2 0 0 1 4 0V2z" fill={DEEP} /></g>
    <g {...move("rotate(180deg)", { origin: "50% 90%", delay: (hour - 9) * 50 })}><path d="M-1.5 2V-19a1.5 1.5 0 0 1 3 0V2z" fill={color} /></g>
    <circle r="3" fill={DEEP} />
  </g>
);

/** Three time zones, one hour apart. */
export const Zones = ({ className }: { className?: string }) => (
  <Art width={240} height={150} className={className}>
    <Clock x={44} color={INK} hour={9} />
    <Clock x={120} color={ROSE} hour={10} />
    <Clock x={196} color={GOLD} hour={11} />
  </Art>
);

const Person = ({ x, y, color, delay }: { x: number; y: number; color: string; delay: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <g {...move("translateY(-5px)", { delay })}>
      <circle cy="-44" r="17" fill={DEEP} />
      <circle cy="-41" r="14" fill={PAPER} />
    </g>
    <path d="M-29 32V8a24 24 0 0 1 24-24H5A24 24 0 0 1 29 8v24z" fill={color} />
  </g>
);

/** Who is in the workspace; one of them holds the key. */
export const Team = ({ className }: { className?: string }) => (
  <Art width={240} height={150} className={className}>
    <Person x={58} y={104} color={PINK} delay={0} />
    <Person x={182} y={104} color={YELLOW} delay={120} />
    <Person x={120} y={108} color={INK} delay={60} />
    <g transform="translate(120 118)">
      <circle cx="-9" r="7" fill="none" stroke="var(--art-yellow-line)" strokeWidth="4" />
      <path d="M-2-2h20v4h-3v5h-4V2h-3v5H4V2h-6z" fill={YELLOW} />
    </g>
  </Art>
);

/** A price tag on its string. */
export const Discount = ({ className }: { className?: string }) => (
  <Art width={240} height={150} className={className}>
    <path d="M84 0c0 18 4 26 12 36" fill="none" stroke="var(--art-tint-line)" strokeWidth="3" />
    <g {...move("rotate(12deg)", { origin: "14% 22%" })}>
      <path d="M78 34a10 10 0 0 1 10-10l38 2a10 10 0 0 1 7 3l52 52a10 10 0 0 1 0 14l-37 37a10 10 0 0 1-14 0L82 80a10 10 0 0 1-3-7z" fill={YELLOW} />
      <circle cx="98" cy="45" r="7" fill={GOLD} />
      <g transform="translate(134 84)">
        <circle cx="-14" cy="-9" r="7" fill="none" stroke="var(--art-deep-line)" strokeWidth="5" />
        <circle cx="14" cy="9" r="7" fill="none" stroke="var(--art-deep-line)" strokeWidth="5" />
        <path d="M-10 17 10-17" stroke="var(--art-deep-line)" strokeWidth="5" strokeLinecap="round" />
      </g>
    </g>
  </Art>
);

const BARS = [
  [62, 74, TINT],
  [122, 112, INK],
  [182, 90, TINT],
  [242, 138, INK],
  [302, 104, TINT],
  [362, 164, INK],
] as const;

/** Received per month, on a sheet with rules. */
export const Report = ({ className }: { className?: string }) => (
  <Art width={480} height={300} className={className}>
    <rect x="26" y="20" width="428" height="258" rx="4" fill={PAPER} />
    <path d="M46 40h110v11H46z" fill={DEEP} />
    <path d="M46 60h70v7H46z" fill={TINT} />
    <path d="M46 116h388M46 164h388M46 212h388" stroke="var(--art-tint-line)" strokeWidth="1.5" opacity=".7" />
    {BARS.map(([x, height, color], index) => (
      <g key={x} {...move("scaleY(1.13)", { origin: "50% 100%", delay: index * 40 })}>
        <rect x={x} y={254 - height} width="40" height={height} rx="2" fill={color} />
      </g>
    ))}
    <path d="M42 254h396v4H42z" fill={DEEP} />
    <path d="M352 42h12v9h-12zM394 42h12v9h-12z" fill={INK} />
    <path d="M370 44h16v5h-16zM412 44h16v5h-16z" fill={TINT} />
  </Art>
);

/** The part of the total that is tax. */
export const Tax = ({ className }: { className?: string }) => (
  <Art width={240} height={150} className={className}>
    <circle cx="120" cy="76" r="54" fill={PAPER} />
    <circle cx="120" cy="76" r="54" fill={TINT} opacity=".75" />
    <circle cx="120" cy="76" r="22" fill={INK} />
    <g {...move("translate(9px, -12px)")}>
      <path d="M120 76V14a62 62 0 0 1 39.5 14.200z" fill={ROSE} />
    </g>
  </Art>
);

/** An amount without the cents nobody writes. */
export const Rupiah = ({ className }: { className?: string }) => (
  <Art width={240} height={150} className={className}>
    <rect x="22" y="38" width="196" height="74" rx="4" fill={PAPER} />
    <path d="M22 42a4 4 0 0 1 4-4h8v74h-8a4 4 0 0 1-4-4z" fill={INK} />
    <text x="50" y="87" fontSize="38" textLength="112" lengthAdjust="spacingAndGlyphs" fill={DEEP} style={TEXT}>150.000</text>
    <g {...move("translateY(46px) rotate(14deg)", { origin: "0 50%" })}>
      <text x="164" y="87" fontSize="38" textLength="42" lengthAdjust="spacingAndGlyphs" fill={ROSE} style={TEXT}>,00</text>
    </g>
  </Art>
);

/** A wallet, and what was spent from it. */
export const Wallet = ({ className }: { className?: string }) => (
  <Art width={240} height={150} className={className}>
    <g {...move("translateY(-14px)")}>
      <path d="M78 18h66v84H78z" fill={PAPER} />
      <path d="M88 29h28v6H88z" fill={DEEP} />
      <path d="M88 42h44v5H88zM88 54h34v5H88z" fill={TINT} />
    </g>
    <path d="M44 62a8 8 0 0 1 8-8h128a8 8 0 0 1 8 8v66a8 8 0 0 1-8 8H52a8 8 0 0 1-8-8z" fill={INK} />
    <path d="M44 66h144v8H44z" fill={DEEP} opacity=".45" />
    <path d="M150 84h46a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4h-46a13 13 0 0 1 0-26z" fill={ROSE} />
    <g {...move("translateX(6px)", { delay: 60 })}><circle cx="154" cy="97" r="6" fill={YELLOW} /></g>
  </Art>
);

/** Rows that go from a spreadsheet into the books and back. */
export const Rows = ({ className }: { className?: string }) => (
  <Art width={240} height={150} className={className}>
    <rect x="22" y="22" width="96" height="106" rx="3" fill={PAPER} />
    <path d="M22 25a3 3 0 0 1 3-3h90a3 3 0 0 1 3 3v15H22z" fill={INK} />
    <path d="M22 62h96M22 84h96M22 106h96M54 40v88M86 40v88" stroke="var(--art-tint-line)" strokeWidth="2" />
    <g transform="translate(142 14)"><Sheet x={0} y={0} header={GOLD} /></g>
    <g {...move("translateX(112px)")}><path d="M26 66h88v14H26z" fill={PINK} /></g>
    <g {...move("translateX(-108px)", { delay: 60 })}><path d="M152 88h72v12h-72z" fill={YELLOW} /></g>
  </Art>
);

/** A private page, one press away. */
export const Portal = ({ className }: { className?: string }) => (
  <Art width={240} height={150} className={className}>
    <rect x="34" y="18" width="172" height="116" rx="5" fill={PAPER} />
    <path d="M34 23a5 5 0 0 1 5-5h162a5 5 0 0 1 5 5v15H34z" fill={INK} />
    <path d="M44 25h86v6H44z" fill={PAPER} opacity=".7" />
    <path d="M50 54h52v8H50z" fill={DEEP} />
    <path d="M50 74h66v6H50zM50 90h50v6H50z" fill={TINT} />
    <rect x="50" y="106" width="58" height="16" rx="3" fill={YELLOW} />
    <g {...move("translate(-58px, 14px)")}>
      <path d="m150 84 4 38 10-9 9 17 9-5-9-16 13-2z" fill={DEEP} stroke="var(--art-paper-line)" strokeWidth="3" strokeLinejoin="round" />
    </g>
  </Art>
);

/** The same greeting in two languages. */
export const Languages = ({ className }: { className?: string }) => (
  <Art width={240} height={150} className={className}>
    <g {...move("translate(-5px, -6px)")}>
      <path d="M26 24a6 6 0 0 1 6-6h92a6 6 0 0 1 6 6v48a6 6 0 0 1-6 6H60L44 94V78H32a6 6 0 0 1-6-6z" fill={INK} />
      <text x="78" y="58" fontSize="28" textAnchor="middle" fill={PAPER} style={TEXT}>Halo</text>
    </g>
    <g {...move("translate(5px, 6px)", { delay: 50 })}>
      <path d="M112 66a6 6 0 0 1 6-6h92a6 6 0 0 1 6 6v46a6 6 0 0 1-6 6h-10v17l-17-17h-65a6 6 0 0 1-6-6z" fill={PINK} />
      <text x="164" y="99" fontSize="28" textAnchor="middle" fill="var(--art-deep)" style={TEXT}>Hello</text>
    </g>
  </Art>
);
