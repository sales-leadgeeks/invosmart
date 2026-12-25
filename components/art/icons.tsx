import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

import { move } from "./move";

/**
 * Icons of the menu: lines in the color of the text, and one part that makes
 * one small move when the entry is hovered or focused. The move is what the
 * page does: a bell rings, a sheet comes off, a key turns.
 */
export type IconProps = { className?: string };

const Icon = ({ className, children }: IconProps & { children: ReactNode }) => (
  <svg
    viewBox="0 0 24 24"
    aria-hidden
    focusable="false"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={cn("size-5 shrink-0 overflow-visible", className)}
  >
    {children}
  </svg>
);

/** A little color of another sheet, so the icons belong to the drawings. */
const SOFT = { fill: "var(--art-accent)", stroke: "none" } as const;

export const DashboardIcon = (props: IconProps) => (
  <Icon {...props}>
    <path {...SOFT} d="M12 14 6.2 8.2A8.2 8.2 0 0 0 3.8 14z" />
    <path d="M4.7 18.5a9 9 0 1 1 14.6 0z" />
    <g {...move("rotate(38deg)", { origin: "100% 100%" })}><path d="m12 14-3.2-4.2" /></g>
  </Icon>
);

export const InvoicesIcon = (props: IconProps) => (
  <Icon {...props}>
    <path {...SOFT} d="M8 6h12v14.5H8z" />
    <g {...move("rotate(-7deg) translate(-1px, -1px)", { origin: "0 100%" })}>
      <path fill="rgb(var(--color-bg))" d="M4.5 3.5h11.5v15.5H4.5z" />
      <path d="M7.5 7.5h5.5M7.5 11h5.5M10 15h3" />
    </g>
  </Icon>
);

export const QuotesIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M13 20.5H5v-17h14V11" strokeDasharray="3 2.6" />
    <path d="M8.5 8h7M8.5 12h4" />
    <g {...move("translateX(-3px)")}><path fill="var(--art-accent)" d="m14 20.5.7-3.2 5.3-5.3 2.5 2.5-5.3 5.3z" /></g>
  </Icon>
);

export const RecurringIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle {...SOFT} cx="12" cy="12" r="4" />
    <g {...move("rotate(90deg)")}><path d="M20.5 12a8.5 8.5 0 0 1-14.7 5.8M3.5 12a8.5 8.5 0 0 1 14.7-5.8M18.5 2.5v4h-4M5.5 21.5v-4h4" /></g>
  </Icon>
);

export const RemindersIcon = (props: IconProps) => (
  <Icon {...props}>
    <g {...move("rotate(14deg)", { origin: "50% 0" })}>
      <path fill="var(--art-accent)" d="M12 3.5c4 0 6 2.8 6 6.5 0 3.6 1 5 2 6.5H4c1-1.5 2-2.9 2-6.5 0-3.7 2-6.5 6-6.5z" />
      <path d="M9.8 19.5a2.3 2.3 0 0 0 4.4 0" />
    </g>
  </Icon>
);

export const ClientsIcon = (props: IconProps) => (
  <Icon {...props}>
    <g {...move("translateX(2px)")}>
      <circle fill="var(--art-accent)" cx="16.5" cy="8.5" r="2.7" />
      <path d="M16.5 14c3 0 5 1.8 5 5h-4" />
    </g>
    <circle fill="rgb(var(--color-bg))" cx="8.5" cy="8" r="3.5" />
    <path fill="rgb(var(--color-bg))" d="M2.5 19.5c0-3.6 2.4-5.5 6-5.5s6 1.9 6 5.5z" />
  </Icon>
);

export const TemplatesIcon = (props: IconProps) => (
  <Icon {...props}>
    <path fill="var(--art-accent)" d="M9 3.5h11.5V16H9z" />
    <g {...move("translate(-1.5px, 1.5px)")}>
      <path fill="rgb(var(--color-bg))" d="M4 8h11.5v12.5H4z" />
      <path d="M7 12h5.5M7 15.5h3" />
    </g>
  </Icon>
);

export const ReceiptsIcon = (props: IconProps) => (
  <Icon {...props}>
    <g {...move("translateY(2.5px)")}>
      <path fill="rgb(var(--color-bg))" d="M6 6h12v14l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 20z" />
      <path d="M9 11h6M9 14.5h3" />
    </g>
    <path fill="var(--art-accent)" d="M3.5 3.5h17V8h-17z" />
  </Icon>
);

export const ExpensesIcon = (props: IconProps) => (
  <Icon {...props}>
    <g {...move("translateY(-2.5px)")}><circle fill="var(--art-accent)" cx="13" cy="6.5" r="3.5" /></g>
    <path fill="rgb(var(--color-bg))" d="M3.5 8.5h17v12h-17z" />
    <path d="M20.5 12.5h-4.5a2 2 0 0 0 0 4h4.5" />
  </Icon>
);

export const AssistantIcon = (props: IconProps) => (
  <Icon {...props}>
    <path fill="var(--art-accent)" d="M3.5 4.5h17v12H12l-4.5 4v-4h-4z" />
    <g {...move("translateY(-1.8px)")}><path d="M8 10.5h.01" strokeWidth="2.2" /></g>
    <g {...move("translateY(-1.8px)", { delay: 50 })}><path d="M12 10.5h.01" strokeWidth="2.2" /></g>
    <g {...move("translateY(-1.8px)", { delay: 100 })}><path d="M16 10.5h.01" strokeWidth="2.2" /></g>
  </Icon>
);

export const GeneratorIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M4 20.5h11" />
    <path d="M4 16.5h5" />
    <g {...move("translate(3px, 0)")}><path fill="var(--art-accent)" d="m9.5 15 .8-3.8 8-8 3 3-8 8z" /></g>
  </Icon>
);

export const ReportsIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M3.5 20.5h17" />
    <path d="M5 13h3.5v7.5H5z" />
    <g {...move("scaleY(1.35)", { origin: "50% 100%" })}><path fill="var(--art-accent)" d="M10.3 9h3.5v11.5h-3.5z" /></g>
    <path d="M15.5 5H19v15.5h-3.5z" />
  </Icon>
);

export const InsightsIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="m3.5 17 4-5 3.5 3 3-4" />
    <path d="M3.5 21h9" />
    <g {...move("translate(-2px, 2px)")}>
      <circle fill="var(--art-accent)" cx="16" cy="8.5" r="4.5" />
      <path d="m19.3 11.8 2.7 2.7" />
    </g>
  </Icon>
);

export const WorkspaceIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M3.5 7h17M3.5 17h17" />
    <g {...move("translateX(5px)")}><circle fill="var(--art-accent)" cx="8.5" cy="7" r="2.5" /></g>
    <g {...move("translateX(-5px)")}><circle fill="rgb(var(--color-bg))" cx="15.5" cy="17" r="2.5" /></g>
  </Icon>
);

export const TeamIcon = (props: IconProps) => (
  <Icon {...props}>
    <circle fill="var(--art-accent)" cx="9.5" cy="8" r="3.5" />
    <path d="M3.5 19.5c0-3.6 2.4-5.5 6-5.5s6 1.9 6 5.5z" />
    <g {...move("rotate(90deg)")}><path d="M19 6.5v6M16 9.5h6" /></g>
  </Icon>
);

export const BrandingIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M4 4.5h13v5H4zM17 7h3.5v5H12v3" />
    <g {...move("translateY(1.8px)")}><path fill="var(--art-accent)" d="M10.3 15h3.4v5.5h-3.4z" /></g>
  </Icon>
);

export const KeysIcon = (props: IconProps) => (
  <Icon {...props}>
    <g {...move("rotate(-28deg)", { origin: "22% 78%" })}>
      <circle fill="var(--art-accent)" cx="7.5" cy="16.5" r="4" />
      <path d="m10.5 13.5 9-9M16 8l3 3M13.5 10.5l1.8 1.8" />
    </g>
  </Icon>
);

export const WebhooksIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M3 12h4M7 8h4v8H7z" />
    <g {...move("translateX(-2.5px)")}>
      <path fill="var(--art-accent)" d="M16 8h1a4 4 0 0 1 0 8h-1z" />
      <path d="M13.5 10.3H16M13.5 13.7H16M21 12h1.5" />
    </g>
  </Icon>
);

export const AccountIcon = (props: IconProps) => (
  <Icon {...props}>
    <g {...move("translateY(-1.6px)")}><circle fill="var(--art-accent)" cx="12" cy="8" r="4" /></g>
    <path d="M4.5 20.5c0-4 3-6 7.5-6s7.5 2 7.5 6z" />
  </Icon>
);

export const ThemeIcon = (props: IconProps) => (
  <Icon {...props}>
    <g {...move("rotate(180deg)")}>
      <circle cx="12" cy="12" r="8.5" />
      <path fill="var(--art-accent)" d="M12 3.5a8.5 8.5 0 0 1 0 17z" />
    </g>
  </Icon>
);

export const LanguageIcon = (props: IconProps) => (
  <Icon {...props}>
    <path fill="var(--art-accent)" d="M3.5 4h11v8.5H9l-3 2.5v-2.5H3.5z" />
    <g {...move("translate(1px, 1.5px)")}><path fill="rgb(var(--color-bg))" d="M9.5 9.5h11V18H18v2.5L15 18H9.5z" /></g>
  </Icon>
);

export const MenuIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M4 6.5h16M4 12h16M4 17.5h10" />
  </Icon>
);
