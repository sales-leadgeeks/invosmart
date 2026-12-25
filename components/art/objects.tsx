import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

import { move } from "./move";

/**
 * The things on the desk of somebody who sends invoices, in one style: flat
 * shapes, no outlines, the colors of the three sheets (--art-* in
 * app/globals.css). They say nothing that the words next to them do not say.
 */
export const Art = ({ width, height, className, children }: { width: number; height: number; className?: string; children: ReactNode }) => (
  <svg viewBox={`0 0 ${width} ${height}`} aria-hidden focusable="false" className={cn("block h-auto overflow-visible", className)}>
    {children}
  </svg>
);

const INK = "var(--art-ink)";
const DEEP = "var(--art-deep)";
const PAPER = "var(--art-paper)";
const TINT = "var(--art-tint)";
const PINK = "var(--art-pink)";
const ROSE = "var(--art-rose)";
const YELLOW = "var(--art-yellow)";
const GOLD = "var(--art-gold)";

type ArtProps = { className?: string };

/** The set of three sheets. */
export const NotaPad = ({ className }: ArtProps) => (
  <Art width={200} height={220} className={className}>
    <rect x="42" y="30" width="122" height="174" rx="3" fill={YELLOW} transform="rotate(8 100 210)" />
    <rect x="40" y="28" width="122" height="174" rx="3" fill={PINK} transform="rotate(4 100 210)" />
    <rect x="36" y="26" width="124" height="176" rx="3" fill={PAPER} />
    <path d="M36 29a3 3 0 0 1 3-3h118a3 3 0 0 1 3 3v21H36z" fill={INK} />
    {[50, 64, 78, 92, 106, 120, 134, 148].map((x) => (
      <circle key={x} cx={x - 1} cy="38" r="2.4" fill={PAPER} />
    ))}
    <path d="M50 64h54v8H50z" fill={DEEP} />
    <path d="M50 78h34v5H50zM50 102h62v5H50zM126 102h20v5h-20zM50 120h48v5H50zM126 120h20v5h-20zM50 138h56v5H50zM126 138h20v5h-20z" fill={TINT} />
    <path d="M94 164h52v14H94z" fill={INK} />
  </Art>
);

export const Pen = ({ className }: ArtProps) => (
  <Art width={150} height={150} className={className}>
    <g transform="rotate(-45 75 75)">
      <path d="M22 65 0 72.5a2.6 2.6 0 0 0 0 5L22 85z" fill={YELLOW} />
      <path d="M8 70-1.5 73.5a1.6 1.6 0 0 0 0 3L8 80z" fill={DEEP} />
      <rect x="21" y="65" width="80" height="20" fill={INK} />
      <rect x="100" y="65" width="7" height="20" fill={GOLD} />
      <path d="M107 65h38a6 6 0 0 1 6 6v8a6 6 0 0 1-6 6h-38z" fill={DEEP} />
      <rect x="104" y="60" width="40" height="6" rx="3" fill={YELLOW} />
    </g>
  </Art>
);

export const Envelope = ({ className }: ArtProps) => (
  <Art width={220} height={170} className={className}>
    <rect x="20" y="60" width="180" height="100" rx="5" fill={ROSE} />
    <g {...move("translateY(-14px)")}>
      <rect x="40" y="14" width="140" height="120" rx="3" fill={PAPER} />
      <path d="M54 30h46v7H54z" fill={DEEP} />
      <path d="M54 44h30v5H54zM54 62h84v5H54zM54 76h62v5H54z" fill={TINT} />
      <path d="M140 28h26v26h-26z" fill={YELLOW} />
    </g>
    <path d="m20 65 82 54a14 14 0 0 0 16 0l82-54v90a5 5 0 0 1-5 5H25a5 5 0 0 1-5-5z" fill={PINK} />
  </Art>
);

export const Calendar = ({ className }: ArtProps) => (
  <Art width={200} height={190} className={className}>
    <rect x="20" y="28" width="150" height="142" rx="5" fill={PAPER} />
    <path d="M20 33a5 5 0 0 1 5-5h140a5 5 0 0 1 5 5v31H20z" fill={INK} />
    <rect x="54" y="16" width="8" height="26" rx="4" fill={DEEP} />
    <rect x="128" y="16" width="8" height="26" rx="4" fill={DEEP} />
    <path d="M36 80h16v13H36zM62 80h16v13H62zM88 80h16v13H88zM114 80h16v13h-16zM140 80h16v13h-16zM36 106h16v13H36zM62 106h16v13H62zM114 106h16v13h-16zM140 106h16v13h-16zM36 132h16v13H36zM62 132h16v13H62z" fill={TINT} />
    <path d="M88 106h16v13H88z" fill={ROSE} />
    <g {...move("rotate(14deg)", { origin: "50% 0" })}>
      <path d="M150 112c17 0 25 12 25 28 0 12 4 17 8 22h-66c4-5 8-10 8-22 0-16 8-28 25-28z" fill={YELLOW} />
      <path d="M139 162a11 11 0 0 0 22 0z" fill={GOLD} />
      <circle cx="150" cy="110" r="5" fill={GOLD} />
    </g>
  </Art>
);

export const Phone = ({ className }: ArtProps) => (
  <Art width={130} height={220} className={className}>
    <rect x="12" y="6" width="106" height="208" rx="15" fill={DEEP} />
    <rect x="21" y="22" width="88" height="176" rx="5" fill={PAPER} />
    <path d="M52 11h26v4H52z" fill={TINT} opacity=".5" />
    <circle cx="65" cy="78" r="26" fill={INK} />
    <path d="m53 79 9 9 16-18" fill="none" stroke={PAPER} strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M40 120h50v8H40z" fill={DEEP} />
    <path d="M48 135h34v5H48z" fill={TINT} />
    <rect x="35" y="162" width="60" height="20" rx="3" fill={YELLOW} />
  </Art>
);

const Pile = ({ x, y, count }: { x: number; y: number; count: number }) => (
  <>
    {Array.from({ length: count }, (_, index) => (
      <g key={index}>
        <path d={`M${x - 32} ${y - index * 13}v9a32 10 0 0 0 64 0v-9z`} fill={GOLD} />
        <ellipse cx={x} cy={y - index * 13} rx="32" ry="10" fill={YELLOW} />
      </g>
    ))}
  </>
);

export const Coins = ({ className }: ArtProps) => (
  <Art width={170} height={130} className={className}>
    <Pile x={48} y={108} count={5} />
    <Pile x={122} y={108} count={2} />
    <g {...move("translateY(-12px)")}>
      <ellipse cx="122" cy="62" rx="26" ry="27" fill={GOLD} />
      <ellipse cx="118" cy="61" rx="25" ry="27" fill={YELLOW} />
      <path d="M106 53h16v5h-16zM106 63h24v5h-24z" fill={GOLD} />
    </g>
  </Art>
);

export const Stamp = ({ className }: ArtProps) => (
  <Art width={130} height={150} className={className}>
    <path d="M54 44h22l8 46H46z" fill={GOLD} />
    <circle cx="65" cy="30" r="24" fill={YELLOW} />
    <rect x="14" y="88" width="102" height="28" rx="6" fill={INK} />
    <path d="M23 116h84v14H23z" fill={DEEP} />
  </Art>
);

export const Receipt = ({ className }: ArtProps) => (
  <Art width={130} height={200} className={className}>
    <path d="M18 14a4 4 0 0 1 4-4h86a4 4 0 0 1 4 4v172l-11.75-9-11.75 9-11.75-9-11.75 9-11.75-9-11.75 9-11.75-9L18 186z" fill={PAPER} />
    <path d="M32 28h38v8H32z" fill={DEEP} />
    <path d="M32 46h42v5H32zM86 46h12v5H86zM32 60h34v5H32zM86 60h12v5H86z" fill={TINT} />
    <path d="M32 80h66v4H32z" fill={INK} />
    <circle cx="65" cy="124" r="23" fill="none" stroke={INK} strokeWidth="5" />
    <path d="m55 125 7.5 7.5L76 118" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
  </Art>
);

/** Lies on the sheet itself, so it has the ink that can be read there. */
const LIMB = "rgb(var(--color-primary-ink))";

/**
 * Slip, who shows what to do next: a page from the set that got up. It stands
 * to the left of what it means, and points at it.
 */
export const Slip = ({ className }: ArtProps) => (
  <Art width={64} height={76} className={className}>
    <path d="M24 58v12M36 58v12" fill="none" stroke={LIMB} strokeWidth="4" strokeLinecap="round" />
    <path d="M23 71h-5M35 71h-5" transform="translate(6 0)" fill="none" stroke={LIMB} strokeWidth="4" strokeLinecap="round" />
    <path d="M10 13h38v47l-6.3-4-6.4 4-6.3-4-6.3 4-6.4-4-6.3 4z" fill={ROSE} transform="rotate(-5 29 36)" />
    <path d="M10 10a3 3 0 0 1 3-3h32a3 3 0 0 1 3 3v51l-6.3-4-6.4 4-6.3-4-6.3 4-6.4-4-6.3 4z" fill={YELLOW} />
    <path d="M10 10a3 3 0 0 1 3-3h32a3 3 0 0 1 3 3v7H10z" fill={INK} />
    {[17, 25, 33, 41].map((x) => (
      <circle key={x} cx={x} cy="12" r="1.7" fill={PAPER} />
    ))}
    <ellipse cx="24" cy="31" rx="2.7" ry="3.6" fill={DEEP} />
    <ellipse cx="38" cy="31" rx="2.7" ry="3.6" fill={DEEP} />
    <path d="M27 39c2 3.2 6 3.2 8 0" fill="none" stroke={DEEP} strokeWidth="2.6" strokeLinecap="round" />
    <path d="M15.5 37.5h4M42 37.5h4" stroke={ROSE} strokeWidth="3" strokeLinecap="round" />
    <path d="M10 42c-4 1-6 4-5 8" fill="none" stroke={LIMB} strokeWidth="3.6" strokeLinecap="round" />
    <g {...move("rotate(-24deg)", { origin: "0 100%" })}>
      <path d="M48 44c5 1 8-1 11-5" fill="none" stroke={LIMB} strokeWidth="3.6" strokeLinecap="round" />
    </g>
  </Art>
);
