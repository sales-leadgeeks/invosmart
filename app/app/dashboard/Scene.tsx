"use client";

import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

import { Slip } from "@/components/art/objects";
import { formatMoney } from "@/lib/money";
import { DURATION, EASING, mayMove } from "@/lib/motion/tokens";
import { countUp, fill, glide, press } from "@/src/motion/living-ui";
import "@/src/motion/living-ui.css";

const KEY = "invosmart.dashboard";
/** A page that was painted longer ago has been read. Its figures are not taken back to count them again. */
const READ_AFTER_MS = 400;

type Seen = { next: string; done: string[] };

const lastSeen = (): Seen | null => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Seen | null;
  } catch {
    return null;
  }
};

const remember = (seen: Seen) => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(seen));
  } catch {
    // Without storage it plays again next time.
  }
};

const never = () => () => undefined;
const paintedSince = () => performance.now() - (performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? performance.now());

/** Where Slip stands: to the left of the button that it means. */
export const Guide = () => (
  <span aria-hidden className="block w-11 shrink-0">
    <span data-guide className="living-guide block">
      <Slip />
    </span>
  </span>
);

type SceneProps = {
  /** What there is to do next, for example "setup:client". The element of the same name in `data-next` has the button and the guide. */
  next: string | null;
  /** Setup steps that are finished. */
  done?: string[];
  className?: string;
  children: ReactNode;
};

/**
 * The dashboard in one move: this is what you are owed, and this is the one
 * thing to do next. Once per session the figures count up while their bars fill;
 * then the guide flies from the edge of the card to the button and presses it.
 * After that everything is calm. Only when there is something else to do next does
 * it fly again, from the step that has just been finished.
 */
export function Scene({ next, done = [], className, children }: SceneProps) {
  const root = useRef<HTMLDivElement>(null);
  /** True while React takes over a page that the server sent: the browser has already painted it. */
  const sent = useSyncExternalStore(never, () => false, () => true);
  const wasSent = useRef(sent);
  const finished = done.join();

  useLayoutEffect(() => {
    const page = root.current;
    const seen = lastSeen();
    const now: Seen = { next: next ?? "", done: finished ? finished.split(",") : [] };
    if (!page || (seen && seen.next === now.next && seen.done.join() === finished)) return;
    if (!mayMove()) return remember(now);

    let gone = false;
    const all = <T extends HTMLElement>(selector: string) => [...page.querySelectorAll<T>(selector)];
    const place = all(`[data-next="${now.next}"]`)[0];
    const [guide, button] = [place?.querySelector<HTMLElement>("[data-guide]"), place?.querySelector<HTMLElement>("[data-press]")];
    const home = guide?.parentElement;
    const start = (seen && all(`[data-step="${seen.next.replace("setup:", "")}"]`)[0]) ?? all("[data-seat]")[0];
    const inView = button && button.getBoundingClientRect().top < window.innerHeight;
    const flies = guide && home && start && inView && seen?.next !== now.next;
    if (flies) void glide(guide, start, { ms: 0 });

    const read = wasSent.current && paintedSince() > READ_AFTER_MS;
    const figures = seen || read ? [] : all("[data-count]").filter((element) => Number(element.dataset.count) > 0);
    const checks = read ? [] : now.done.filter((step) => !seen?.done.includes(step)).flatMap((step) => all(`[data-step="${step}"] .drawn`));

    void (async () => {
      const ms = figures.length > 0 ? 800 : 0;
      const drawn = checks.map((check, index) => check.animate({ strokeDashoffset: [1, 0] }, { duration: DURATION.large, delay: ms + index * 60, easing: EASING.out, fill: "backwards" }));
      await Promise.all([
        ...figures.map((element) => countUp(element, Number(element.dataset.count), { ms, format: (value) => formatMoney(value, element.dataset.currency) })),
        ...(ms ? all("[data-fill]").map((bar) => fill(bar, 1, { ms })) : []),
        ...drawn.map(({ finished: over }) => over.catch(() => undefined)),
      ]);
      if (gone) return;
      if (flies) {
        await glide(guide, home);
        if (gone) return;
        place.dataset.play = "";
        if (button) await press(button);
        delete place.dataset.play;
      }
      if (!gone) remember(now);
    })();
    return () => {
      gone = true;
    };
  }, [next, finished]);

  return (
    <div ref={root} className={className}>
      {children}
    </div>
  );
}
