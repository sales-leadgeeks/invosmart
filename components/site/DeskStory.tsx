import type { ComponentType, CSSProperties, ReactNode } from "react";

import { Calendar, Coins, Envelope, NotaPad, Pen, Phone, Receipt, Stamp } from "@/components/art/objects";
import type { Translate } from "@/lib/i18n/core";

import "./desk.css";

type Place = {
  art: ComponentType<{ className?: string }>;
  /** Width in the step, and how far from its center. */
  size: string;
  dx?: string;
  dy?: string;
  /** In the hero: percent of the window from the left, share of the hero from the top, how much larger. Wide windows, then phones. */
  wide: [x: number, y: number, grow: number];
  small: [x: number, y: number, grow: number];
  turn: string;
};

/** What happens to an invoice, and the things it takes. */
const STEPS: Array<{ step: "write" | "send" | "remind" | "collect" | "close"; things: Place[] }> = [
  {
    step: "write",
    things: [
      { art: NotaPad, size: "8.5rem", dx: "-0.75rem", wide: [12, 0.6, 1.45], small: [17, 0.87, 0.95], turn: "-9deg" },
      { art: Pen, size: "6rem", dx: "2.75rem", dy: "1.25rem", wide: [28, 0.88, 1.2], small: [42, 0.93, 0.8], turn: "28deg" },
    ],
  },
  { step: "send", things: [{ art: Envelope, size: "10rem", wide: [20, 0.17, 1.25], small: [14, 0.1, 0.72], turn: "-12deg" }] },
  { step: "remind", things: [{ art: Calendar, size: "9rem", wide: [88, 0.33, 1.35], small: [86, 0.11, 0.72], turn: "10deg" }] },
  {
    step: "collect",
    things: [
      { art: Phone, size: "6.5rem", dx: "-1.75rem", wide: [88, 0.78, 1.4], small: [87, 0.87, 1.05], turn: "8deg" },
      { art: Coins, size: "6.5rem", dx: "3rem", dy: "3.5rem", wide: [72, 0.9, 1.15], small: [64, 0.94, 0.75], turn: "-6deg" },
    ],
  },
  {
    step: "close",
    things: [
      { art: Receipt, size: "6.5rem", dx: "-2rem", wide: [69, 0.1, 0.95], small: [36, 0.07, 0.6], turn: "-18deg" },
      { art: Stamp, size: "5.75rem", dx: "2.75rem", dy: "2.25rem", wide: [75.5, 0.14, 1.05], small: [63, 0.08, 0.7], turn: "16deg" },
    ],
  },
];

/**
 * The top of the landing page. The things of the five steps lie around the
 * headline, and come together on the desk below while the page is scrolled
 * (desk.css). They only decorate: every step has its words.
 */
export const DeskStory = ({ t, children }: { t: Translate; children: ReactNode }) => (
  <section aria-label={t("landing.flow.title")} className="desk">
    <div className="desk-hero relative z-10 flex flex-col items-center justify-center px-5 text-center sm:px-8">{children}</div>
    <div className="desk-lead flex items-center justify-center px-5 text-center sm:px-8">
      <h2 className="type-title relative z-10">{t("landing.flow.title")}</h2>
    </div>
    <div className="relative mx-auto w-full px-5 sm:px-8 lg:w-(--width) lg:px-0">
      {/* The tray on which they come together. */}
      <span aria-hidden className="ls-well absolute inset-x-3 -inset-y-4 lg:-inset-x-6 lg:-inset-y-6" />
      <ol className="lg:grid lg:grid-cols-5">
        {STEPS.map(({ step, things }, index) => (
          <li key={step} className="moves grid grid-cols-[8rem_minmax(0,1fr)] items-center gap-x-6 lg:block" style={{ "--i": index } as CSSProperties}>
            <div className="desk-art">
              {things.map(({ art: Thing, size, dx = "0rem", dy = "0rem", wide, small, turn }) => (
                <div
                  key={turn}
                  className="desk-piece"
                  style={{ "--size": size, "--dx": dx, "--dy": dy, "--hx": wide[0], "--hy": wide[1], "--hg": wide[2], "--sx": small[0], "--sy": small[1], "--sg": small[2], "--turn": turn } as CSSProperties}
                >
                  <div className="desk-turn">
                    <Thing />
                  </div>
                </div>
              ))}
            </div>
            <div className="relative z-10 max-lg:pr-2 lg:px-3 lg:pt-2">
              <h3 className="text-lg font-bold">{t(`landing.flow.${step}.title`)}</h3>
              <p className="mt-1">{t(`landing.flow.${step}.body`)}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  </section>
);
