import { DURATION, EASING, mayMove } from "./tokens";

/** The part of the window that is paper, without the stub (components/layout/AppShell.tsx). */
export const SHEET_ID = "sheet";

/** The page underneath usually needs less than a second. After this the sheet leaves anyway. */
const GIVE_UP_MS = 5_000;

/** What the person does next is more important than the movement. */
export const INTERRUPTIONS = ["pointerdown", "keydown", "wheel"] as const;

let held: { play: () => void } | null = null;

const INPUTS = "input, select, textarea";

/** A picture of the sheet as it looks now. It is not part of the page: nobody can reach it. */
export const photograph = (sheet: HTMLElement | null = document.getElementById(SHEET_ID)): HTMLElement | null => {
  if (!sheet || !mayMove()) return null;
  const { left, top, width } = sheet.getBoundingClientRect();
  const visibleTop = Math.max(top, 0);
  const copy = sheet.cloneNode(true) as HTMLElement;
  const fields = sheet.querySelectorAll<HTMLInputElement>(INPUTS);
  copy.querySelectorAll<HTMLInputElement>(INPUTS).forEach((field, index) => {
    // Cloning takes the attributes, not what was typed.
    if (field.type !== "file") field.value = fields[index].value;
    field.checked = fields[index].checked;
  });
  // The dialog that asked for it is a slip on the sheet, not part of it.
  copy.querySelectorAll("dialog").forEach((dialog) => dialog.remove());
  copy.removeAttribute("id");
  copy.querySelectorAll("[id], [name]").forEach((element) => ["id", "name"].forEach((attribute) => element.removeAttribute(attribute)));
  // Otherwise the page would still count as the original (app/globals.css).
  copy.querySelectorAll("[data-paper]").forEach((element) => element.removeAttribute("data-paper"));
  copy.style.marginTop = `${top - visibleTop}px`;

  const frame = document.createElement("div");
  frame.className = "torn-sheet";
  frame.inert = true;
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, { left: `${left}px`, top: `${visibleTop}px`, width: `${width}px` });
  frame.append(copy);
  return frame;
};

/** The movement itself, for a sheet that lies on its copy. */
export const leaveAsOriginal = (sheet: HTMLElement): Animation => {
  sheet.classList.add("lifted");
  return sheet.animate(
    [
      { transform: "none", easing: EASING.settle },
      // The perforation gives way at the top first.
      { transform: "translate(10px, 3px) rotate(0.7deg)", offset: 0.24, easing: EASING.leave },
      { transform: "translate(calc(104% + 4rem), -22%) rotate(9deg)" },
    ],
    { duration: DURATION.signature, fill: "forwards" },
  );
};

/**
 * The signature of the interface: the original leaves, the copy stays. Call it
 * when the server has confirmed, before the page changes. The picture covers the
 * page until `showCopy` is called from the page underneath. Any click or key
 * ends it, and it never catches one itself. A form takes the picture before it
 * is sent, because then it still looks as it was written.
 */
export const tearOff = (frame: HTMLElement | null = photograph()): void => {
  if (!frame) return;
  held?.play();
  document.body.append(frame);

  const end = () => {
    held = held?.play === play ? null : held;
    window.clearTimeout(timer);
    for (const type of INTERRUPTIONS) window.removeEventListener(type, end, true);
    frame.remove();
  };
  const play = () => {
    if (held?.play === play) held = null;
    window.clearTimeout(timer);
    const animation = leaveAsOriginal(frame);
    animation.finished.then(end, end);
  };
  const timer = window.setTimeout(play, GIVE_UP_MS);
  for (const type of INTERRUPTIONS) window.addEventListener(type, end, { capture: true, passive: true });
  held = { play };
};

/** The copy is on the page: let the original go. Does nothing when none is held. */
export const showCopy = (): void => held?.play();
