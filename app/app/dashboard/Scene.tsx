"use client";

import { useLayoutEffect, useRef, useSyncExternalStore, type FocusEvent, type PointerEvent, type ReactNode } from "react";

import { formatMoney } from "@/lib/money";
import { DURATION, EASING, mayMove } from "@/lib/motion/tokens";
import { countUp, fill, glide, ring } from "@/src/motion/living-ui";
import "@/src/motion/living-ui.css";

import { readScene, SCENE_COOKIE, SETUP_STEPS, writeScene, type SetupStep } from "./setup";

/** When the first card has landed (dashboard.css). */
const LANDED_MS = 420;
/** A page that was painted longer ago has been read. Its figures are not taken back to count them. */
const READ_AFTER_MS = 400;

const seenSteps = () => readScene(document.cookie.split("; ").find((entry) => entry.startsWith(`${SCENE_COOKIE}=`))?.slice(SCENE_COOKIE.length + 1));
/** For every path: a page that was opened at the sign-in does not see the cookies of another path. Gone with the session. */
const remember = (done: readonly SetupStep[]) => {
  document.cookie = `${SCENE_COOKIE}=${writeScene(done)}; Path=/; SameSite=Lax`;
};

const never = () => () => undefined;
const paintedSince = () => performance.now() - (performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? performance.now());

/** Moves the light of a list to one of its tiles, or home. Only between tiles of the same height. */
const light = (tile: Element | null | undefined, list: Element) => {
  const lit = list.querySelector<HTMLElement>("[data-lit]");
  const home = lit?.parentElement;
  if (!lit || !home) return;
  const target = tile?.querySelector("a") && Math.abs(tile.clientHeight - home.clientHeight) < 3 ? tile : home;
  void glide(lit, target, { ms: 300 });
};

type SceneProps = {
  /** The server already knew that it has played in this session. */
  played: boolean;
  /** Setup steps that are finished. */
  done?: readonly SetupStep[];
  className?: string;
  children: ReactNode;
};

/**
 * Directs the dashboard. Once per session the cards land, the figures count while
 * their tubes fill, a band of light crosses the money card and the nota settles;
 * dashboard.css does what needs no script. Afterwards only what somebody does
 * moves something: the light in the money card follows the pointer, the lit tile
 * goes to the invoice they mean, and the button sends out a ring. A step that was
 * finished in the meantime gets its check, and the light moves on from there.
 */
export function Scene({ played, done = [], className, children }: SceneProps) {
  const root = useRef<HTMLDivElement>(null);
  /** True while React takes over a page that the server sent: the browser has already painted it. */
  const sent = useSyncExternalStore(never, () => false, () => true);
  const wasSent = useRef(sent);
  const finished = done.join();

  useLayoutEffect(() => {
    const page = root.current;
    if (!page) return;
    const now = finished ? (finished.split(",") as SetupStep[]) : [];
    const seen = seenSteps();
    // The page can come from the memory of the router, from before it played.
    if (seen) page.removeAttribute("data-play");
    if (seen && seen.join() === finished) return;
    if (!mayMove()) return remember(now);

    let gone = false;
    const all = <T extends Element>(selector: string) => [...page.querySelectorAll<T>(selector)];
    const read = wasSent.current && paintedSince() > READ_AFTER_MS;
    const figures = seen || read ? [] : all<HTMLElement>("[data-count]").filter((element) => Number(element.dataset.count) > 0);
    const checks = read ? [] : now.filter((step) => !seen?.includes(step)).flatMap((step) => all<SVGElement>(`[data-step="${step}"] .drawn`));
    const lit = all<HTMLElement>("[data-lit]")[0];
    const before = seen && SETUP_STEPS.find(({ step }) => !seen.includes(step))?.step;
    const from = before && now.includes(before) ? all(`[data-step="${before}"]`)[0] : undefined;
    if (lit && from) void glide(lit, from, { ms: 0 });

    void (async () => {
      const wait = seen ? 0 : LANDED_MS;
      await Promise.all([
        ...figures.map((element) => countUp(element, Number(element.dataset.count), { delay: wait, format: (value) => formatMoney(value, element.dataset.currency) })),
        ...(figures.length > 0 ? all<HTMLElement>("[data-fill]").map((bar) => fill(bar, 1, { delay: wait })) : []),
        ...checks.map((check, index) =>
          check.animate({ strokeDashoffset: [1, 0] }, { duration: DURATION.large, delay: wait + index * 60, easing: EASING.out, fill: "backwards" }).finished.catch(() => undefined),
        ),
      ]);
      if (gone) return;
      if (lit?.parentElement && from) await glide(lit, lit.parentElement);
      // What dashboard.css still moves would stop if the page heard that it has played.
      await Promise.all(page.getAnimations({ subtree: true }).map((animation) => animation.finished.catch(() => undefined)));
      if (!gone) remember(now);
    })();
    return () => {
      gone = true;
    };
  }, [finished]);

  const mean = (target: EventTarget, on: boolean) => {
    const list = target instanceof Element ? target.closest("[data-tiles]") : null;
    if (list) light(on ? (target as Element).closest("[data-tile]") : null, list);
  };
  const isMouse = ({ pointerType }: PointerEvent) => pointerType === "mouse";

  return (
    <div
      ref={root}
      data-play={played ? undefined : ""}
      className={className}
      onPointerMove={(event) => {
        const card = event.target instanceof Element ? event.target.closest<HTMLElement>(".ls-color") : null;
        if (!card || !isMouse(event) || !mayMove()) return;
        const box = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${event.clientX - box.left}px`);
        card.style.setProperty("--my", `${event.clientY - box.top}px`);
      }}
      onPointerOver={(event) => isMouse(event) && mean(event.target, true)}
      onPointerOut={(event) => {
        const list = event.target instanceof Element ? event.target.closest("[data-tiles]") : null;
        if (list && isMouse(event) && !list.contains(event.relatedTarget as Node | null)) light(null, list);
      }}
      onFocus={(event: FocusEvent) => event.target.matches(":focus-visible") && mean(event.target, true)}
      onBlur={(event: FocusEvent) => mean(event.target, false)}
      onPointerDown={(event) => {
        const button = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-ring]") : null;
        if (button) void ring(button);
      }}
    >
      {children}
    </div>
  );
}
