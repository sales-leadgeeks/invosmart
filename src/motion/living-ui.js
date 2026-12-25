// @ts-check
/**
 * Motion for one scene: small functions on the Web Animations API, without
 * dependencies and without a framework.
 *
 * Each one returns a promise that resolves when it is over. With reduced motion,
 * or where nothing can be animated, it goes to its last state at once. Calling
 * one again for the same element replaces the run that is still going on.
 */

/** Travelling and counting: slow, fast, slow. */
const TRAVEL = "cubic-bezier(.65,0,.35,1)";
/** Arriving: fast first, then settling. */
const ARRIVE = "cubic-bezier(.22,1,.36,1)";

const still = () => typeof Element.prototype.animate !== "function" || !window.matchMedia("(prefers-reduced-motion: no-preference)").matches;

/** @type {WeakMap<Element, Animation>} The run that has the say over an element. */
const running = new WeakMap();

/**
 * Resolves true when the run came to its end, false when another one replaced it.
 * @param {Element} element
 * @param {Animation} animation
 */
const run = async (element, animation) => {
  running.set(element, animation);
  await animation.finished.catch(() => undefined);
  if (running.get(element) !== animation) return false;
  running.delete(element);
  return true;
};

/** @param {Element} element */
const replace = (element) => {
  running.get(element)?.cancel();
  running.delete(element);
};

/**
 * Counts to `to`. The element keeps the width of the last figure, so nothing
 * around it moves; give it tabular figures. While it waits for `delay` it shows 0.
 * @param {HTMLElement} element
 * @param {number} to
 * @param {{ ms?: number, delay?: number, format?: (value: number) => string }} [options]
 */
export async function countUp(element, to, { ms = 800, delay = 0, format = String } = {}) {
  replace(element);
  element.style.minWidth = "";
  element.textContent = format(to);
  if (still()) return;
  element.style.minWidth = `${element.getBoundingClientRect().width}px`;
  const clock = element.animate(null, { duration: ms, delay, easing: TRAVEL });
  const show = () => {
    if (running.get(element) !== clock || clock.playState !== "running") return;
    element.textContent = format(Math.round(to * (clock.effect?.getComputedTiming().progress ?? 0)));
    requestAnimationFrame(show);
  };
  const over = run(element, clock);
  show();
  if (!(await over)) return;
  element.textContent = format(to);
  element.style.minWidth = "";
}

/**
 * Fills a bar from the left to `to`, a share of its own width.
 * @param {HTMLElement} bar
 * @param {number} to 0 to 1
 * @param {{ ms?: number, delay?: number }} [options]
 */
export async function fill(bar, to, { ms = 800, delay = 0 } = {}) {
  replace(bar);
  bar.style.transformOrigin = "left";
  bar.style.transform = `scaleX(${to})`;
  if (still()) return;
  await run(bar, bar.animate({ transform: ["scaleX(0)", `scaleX(${to})`] }, { duration: ms, delay, easing: TRAVEL, fill: "backwards" }));
}

/**
 * Moves the guide until its middle is on the middle of the target, and leaves it
 * there. Only its transform changes, so it is at home without one. `ms: 0` puts
 * it there at once.
 * @param {HTMLElement | SVGElement} guide
 * @param {Element} target
 * @param {{ ms?: number }} [options]
 */
export async function glide(guide, target, { ms = 600 } = {}) {
  // Where it is now, also in the middle of a flight. An SVG has no offsetLeft.
  const now = new DOMMatrixReadOnly(getComputedStyle(guide).transform);
  replace(guide);
  guide.style.transform = "";
  const home = guide.getBoundingClientRect();
  const goal = target.getBoundingClientRect();
  const x = goal.left + goal.width / 2 - (home.left + home.width / 2);
  const y = goal.top + goal.height / 2 - (home.top + home.height / 2);
  if (Math.hypot(x, y) >= 1) guide.style.transform = `translate(${x}px, ${y}px)`;
  if (ms === 0 || Math.hypot(x - now.e, y - now.f) < 1 || still()) return;
  await run(guide, guide.animate({ transform: [`translate(${now.e}px, ${now.f}px)`, `translate(${x}px, ${y}px)`] }, { duration: ms, easing: TRAVEL }));
}

/**
 * Sends out one ring from an element that was pressed. The ring is a
 * pseudo-element of living-ui.css, so nothing is added to the page.
 * @param {HTMLElement} element
 */
export async function ring(element) {
  replace(element);
  if (still()) return;
  const { width, height } = element.getBoundingClientRect();
  element.classList.add("living-ring");
  const wave = element.animate(
    { transform: ["none", `scale(${(width + 32) / width}, ${(height + 32) / height})`], opacity: [0.9, 0] },
    { duration: 560, easing: ARRIVE, pseudoElement: "::after" },
  );
  if (await run(element, wave)) element.classList.remove("living-ring");
}
