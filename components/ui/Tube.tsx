import type { CSSProperties } from "react";

type TubeProps = { /** 0 to 1 */ share: number; /** Something that should not be: the liquid is red. */ tone?: "danger" };

/** A share as a filled glass tube (app/living-surface.css). The words next to it say the same, so it is only a picture. */
export const Tube = ({ share, tone }: TubeProps) => (
  <span className="ls-tube block" style={tone ? ({ "--c1": "#ff9d8a", "--c2": "#f0324f", "--glow": "240 50 79" } as CSSProperties) : undefined}>
    {/* As wide as it is round, or a small share would not look filled. */}
    <i data-fill style={{ width: `${share * 100}%`, minWidth: share > 0 ? "1rem" : 0 }} />
  </span>
);
