/** Where the light falls on a round or curved thing: bright above, its own color below. */
const Stops = ({ stops }: { stops: Array<[offset: number, color: string, opacity?: number]> }) =>
  stops.map(([offset, color, opacity]) => <stop key={offset} offset={offset} style={{ stopColor: color, stopOpacity: opacity }} />);

/** A color with white or with the shadow in it. */
const light = (color: string, share: number) => `color-mix(in srgb, ${color} ${share}%, #fff)`;
const deep = (color: string, share: number) => `color-mix(in srgb, ${color} ${share}%, #0b1240)`;

/**
 * The thing this is about, to be picked up: a thick nota pad with its two copies,
 * bound by metal rings, and the coin it brings. Drawn by us, in the hues of the
 * page (app/living-surface.css), so it follows the ink a person picked. Its ids
 * are fixed: there is one on a page.
 */
export const GlossyNota = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 220 220" aria-hidden focusable="false" className={className}>
    <defs>
      <radialGradient id="gn-shadow"><Stops stops={[[0, "rgb(var(--tint))", 0.5], [0.55, "rgb(var(--glow))", 0.28], [1, "rgb(var(--glow))", 0]]} /></radialGradient>
      <linearGradient id="gn-copy" x1="0" y1="0" x2="1" y2="1"><Stops stops={[[0, light("var(--c3)", 70)], [0.6, "var(--c3)"], [1, deep("var(--c3)", 70)]]} /></linearGradient>
      <linearGradient id="gn-books" x1="0" y1="0" x2="1" y2="1"><Stops stops={[[0, light("var(--c1)", 60)], [0.6, "var(--c1)"], [1, deep("var(--c1)", 66)]]} /></linearGradient>
      <linearGradient id="gn-side" x1="0" y1="0" x2="0" y2="1"><Stops stops={[[0, light("var(--c3)", 60)], [0.8, "var(--c3)"], [1, deep("var(--c3)", 55)]]} /></linearGradient>
      <linearGradient id="gn-sheet" x1="0.1" y1="0" x2="0.9" y2="1"><Stops stops={[[0, "#fff"], [0.5, light("var(--c3)", 6)], [1, light("var(--c3)", 34)]]} /></linearGradient>
      <linearGradient id="gn-head" x1="0" y1="0" x2="1" y2="0.7"><Stops stops={[[0, "var(--c1)"], [0.5, "var(--c2)"], [1, deep("var(--c2)", 72)]]} /></linearGradient>
      <linearGradient id="gn-gloss" x1="0" y1="0" x2="0" y2="1"><Stops stops={[[0, "#fff", 0.85], [1, "#fff", 0.05]]} /></linearGradient>
      <linearGradient id="gn-metal" x1="0" y1="0" x2="1" y2="0"><Stops stops={[[0, "#8d9ad0"], [0.3, "#fff"], [0.55, "#c3cdf0"], [1, "#59679f"]]} /></linearGradient>
      <linearGradient id="gn-line" x1="0" y1="0" x2="0" y2="1"><Stops stops={[[0, light("var(--c3)", 62)], [1, light("var(--c3)", 36)]]} /></linearGradient>
      <linearGradient id="gn-edge" x1="0" y1="0" x2="1" y2="0"><Stops stops={[[0, deep("var(--c2)", 78)], [0.35, light("var(--c2)", 70)], [1, deep("var(--c2)", 48)]]} /></linearGradient>
      <radialGradient id="gn-coin" cx="0.34" cy="0.24" r="0.9"><Stops stops={[[0, "#fff"], [0.28, light("var(--c1)", 74)], [0.66, "var(--c2)"], [1, deep("var(--c3)", 74)]]} /></radialGradient>
      <linearGradient id="gn-inner" x1="0" y1="0" x2="1" y2="1"><Stops stops={[[0, deep("var(--c2)", 74)], [0.5, "var(--c2)"], [1, light("var(--c1)", 66)]]} /></linearGradient>
      <clipPath id="gn-top"><path d="M40 62V46a18 18 0 0 1 18-18h84a18 18 0 0 1 18 18v16z" /></clipPath>
    </defs>

    <ellipse cx="112" cy="200" rx="92" ry="18" fill="url(#gn-shadow)" />
    <g transform="rotate(-9 100 110)">
      <rect x="44" y="34" width="120" height="146" rx="18" fill="url(#gn-books)" transform="rotate(13 104 180)" />
      <rect x="42" y="32" width="120" height="146" rx="18" fill="url(#gn-copy)" transform="rotate(6.5 104 180)" />
      {/* The pad has a thickness: its underside is dark, its front catches the light. */}
      <rect x="40" y="37" width="120" height="148" rx="18" fill="url(#gn-side)" />
      <rect x="40" y="28" width="120" height="148" rx="18" fill="url(#gn-sheet)" />
      <g clipPath="url(#gn-top)">
        <path d="M40 26h120v36H40z" fill="url(#gn-head)" />
        <ellipse cx="88" cy="26" rx="82" ry="20" fill="url(#gn-gloss)" opacity="0.75" />
        <path d="M40 60.5h120" stroke="rgb(var(--tint))" strokeOpacity="0.35" strokeWidth="3" />
      </g>
      <path d="M41.5 60V46A16.5 16.5 0 0 1 58 29.5h84A16.5 16.5 0 0 1 158.5 46" fill="none" stroke="#fff" strokeOpacity="0.9" strokeWidth="2.2" strokeLinecap="round" />
      {[60, 86, 112, 138].map((x) => (
        <g key={x}>
          <circle cx={x + 1} cy="43" r="5.5" fill="rgb(var(--tint))" fillOpacity="0.55" />
          <rect x={x - 3} y="17" width="8" height="28" rx="4" fill="url(#gn-metal)" />
        </g>
      ))}
      <rect x="54" y="76" width="50" height="11" rx="5.5" fill="url(#gn-head)" />
      {([[54, 98, 44], [54, 113, 56], [54, 128, 38], [122, 98, 24], [118, 113, 28]] as const).map(([x, y, width]) => (
        <rect key={`${x} ${y}`} x={x} y={y} width={width} height="8" rx="4" fill="url(#gn-line)" />
      ))}
      <path d="M54 143.5h92" stroke="var(--c3)" strokeOpacity="0.55" strokeWidth="2" strokeLinecap="round" strokeDasharray="0.1 7" />
    </g>

    <ellipse cx="164" cy="194" rx="40" ry="9" fill="url(#gn-shadow)" />
    <path d="M124 150v9a38 38 0 0 0 76 0v-9z" fill="url(#gn-edge)" />
    <circle cx="162" cy="150" r="38" fill="url(#gn-coin)" />
    <circle cx="162" cy="150" r="27.5" fill="url(#gn-inner)" />
    <circle cx="162" cy="150" r="27.5" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="1.6" />
    <path d="m150 152 9 9 17-20" fill="none" stroke={"rgb(var(--tint))"} strokeOpacity="0.45" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
    <path d="m150 150 9 9 17-20" fill="none" stroke="#fff" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M131.5 141a32.5 32.5 0 0 1 24-22.5" fill="none" stroke="#fff" strokeOpacity="0.95" strokeWidth="5" strokeLinecap="round" />
  </svg>
);
