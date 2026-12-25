/** The two ends of each paint, light above and deep below. They follow the hues of the page (app/living-surface.css). */
const PAINTS = {
  ink: ["color-mix(in srgb, var(--c1) 55%, var(--c2))", "color-mix(in srgb, var(--c2) 78%, var(--on))"],
  deep: ["color-mix(in srgb, var(--c2) 42%, var(--on))", "color-mix(in srgb, var(--c3) 18%, var(--on))"],
  paper: ["#fff", "color-mix(in srgb, var(--c3) 26%, #fff)"],
  tint: ["color-mix(in srgb, var(--c3) 40%, #fff)", "color-mix(in srgb, var(--c3) 66%, #fff)"],
  pink: ["color-mix(in srgb, var(--c3) 52%, #fff)", "var(--c3)"],
  rose: ["var(--c3)", "color-mix(in srgb, var(--c3) 72%, var(--on))"],
  yellow: ["color-mix(in srgb, var(--c1) 48%, #fff)", "var(--c1)"],
  gold: ["var(--c1)", "color-mix(in srgb, var(--c1) 62%, var(--c2))"],
} as const;

/**
 * The paints of the drawings, once per page: `fill="var(--art-ink)"` is one of
 * these (app/globals.css). So a flat shape gets its light from above without
 * being drawn again. It has no size, but it is there: a hidden one paints nothing.
 */
export const ArtPaints = () => (
  <svg aria-hidden focusable="false" className="pointer-events-none absolute size-0">
    <defs>
      {Object.entries(PAINTS).map(([name, [above, below]]) => (
        <linearGradient key={name} id={`art-${name}`} x1="0.2" y1="0" x2="0.5" y2="1">
          <stop offset="0" style={{ stopColor: above }} />
          <stop offset="1" style={{ stopColor: below }} />
        </linearGradient>
      ))}
    </defs>
  </svg>
);
