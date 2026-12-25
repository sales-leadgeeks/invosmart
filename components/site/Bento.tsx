import type { ComponentType } from "react";

import { PlayInView } from "@/components/art/PlayInView";
import { cn } from "@/lib/cn";
import type { MessageKey } from "@/lib/i18n";
import type { Translate } from "@/lib/i18n/core";

type Feature = { text: string; art: ComponentType<{ className?: string }>; large?: boolean };

/** Features as quiet cards, each with a drawing that shows what it does while somebody looks at it. */
export const Bento = ({ t, features, material, className }: { t: Translate; features: readonly Feature[]; /** Glass lies on a card, a card on the ground. */ material: "ls-glass" | "ls-card"; className?: string }) => (
  <PlayInView className={cn("bento grid gap-4 sm:grid-cols-2", className)}>
    {features.map(({ text, art: Drawing, large }) => (
      <li key={text} className={cn(material, "moves ls-lift flex flex-col p-5 sm:p-6", large && "sm:col-span-2 sm:row-span-2")}>
        <div className={cn("flex flex-1 items-center justify-center", large ? "py-6" : "pb-5 pt-1")}>
          <Drawing className={cn("w-full", large ? "max-w-md" : "max-w-52")} />
        </div>
        <h3 className="text-xl">{t(`landing.${text}.title` as MessageKey)}</h3>
        <p className="mt-1 max-w-[52ch]">{t(`landing.${text}.body` as MessageKey)}</p>
      </li>
    ))}
  </PlayInView>
);
