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
 * around it moves; give it tabular figures.
 * @param {HTMLElement} element
 * @param {number} to
 * @param {{ ms?: number, format?: (value: number) => string }} [options]
 */
export async function countUp(element, to, { ms = 800, format = String } = {}) {
  replace(element);
  element.style.minWidth = "";
  element.textContent = format(to);
  if (still()) return;
  element.style.minWidth = `${element.getBoundingClientRect().width}px`;
  const clock = element.animate(null, { duration: ms, easing: TRAVEL });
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
 * @param {{ ms?: number }} [options]
 */
export async function fill(bar, to, { ms = 800 } = {}) {
  replace(bar);
  bar.style.transformOrigin = "left";
  bar.style.transform = `scaleX(${to})`;
  if (still()) return;
  await run(bar, bar.animate({ transform: ["scaleX(0)", `scaleX(${to})`] }, { duration: ms, easing: TRAVEL }));
}

/**
 * Flies the guide along a gentle curve until its middle is `dx`, `dy` from the
 * middle of the target, and leaves it there. Only its transform changes, so it
 * is at home without one. `ms: 0` puts it there at once.
 * @param {HTMLElement | SVGElement} guide
 * @param {Element} target
 * @param {{ dx?: number, dy?: number, ms?: number }} [options]
 */
export async function glide(guide, target, { dx = 0, dy = 0, ms = 600 } = {}) {
  // Where it is now, also in the middle of a flight. An SVG has no offsetLeft.
  const now = new DOMMatrixReadOnly(getComputedStyle(guide).transform);
  replace(guide);
  guide.style.transform = "";
  const home = guide.getBoundingClientRect();
  const goal = target.getBoundingClientRect();
  const x = goal.left + goal.width / 2 + dx - (home.left + home.width / 2);
  const y = goal.top + goal.height / 2 + dy - (home.top + home.height / 2);
  if (Math.hypot(x, y) >= 1) guide.style.transform = `translate(${x}px, ${y}px)`;
  const [right, down] = [x - now.e, y - now.f];
  const distance = Math.hypot(right, down);
  if (ms === 0 || distance < 1 || still()) return;

  // The curve bends upwards on a flight to the side, and outwards on one up or down.
  const bend = Math.min(64, distance * 0.25) * ((Math.abs(right) > Math.abs(down) ? right < 0 : down < 0) ? -1 : 1);
  const lean = Math.max(-10, Math.min(10, right / 12));
  const path = Array.from({ length: 13 }, (_, index) => {
    const at = index / 12;
    const arc = Math.sin(Math.PI * at);
    return { transform: `translate(${now.e + right * at + (down / distance) * bend * arc}px, ${now.f + down * at - (right / distance) * bend * arc}px) rotate(${lean * arc}deg)` };
  });
  await run(guide, guide.animate(path, { duration: ms, easing: TRAVEL }));
}

/**
 * A button dips as if somebody pressed it, and sends out one ring. It does not
 * click. The ring is a pseudo-element of living-ui.css.
 * @param {HTMLElement} button
 */
export async function press(button) {
  replace(button);
  if (still()) return;
  const { width, height } = button.getBoundingClientRect();
  button.classList.add("living-ring");
  const over = run(button, button.animate({ transform: ["none", "scale(.95)", "none"], offset: [0, 0.35, 1] }, { duration: 420, easing: ARRIVE }));
  const ring = button.animate(
    { transform: ["none", `scale(${(width + 28) / width}, ${(height + 28) / height})`], opacity: [0.7, 0] },
    { duration: 560, delay: 120, easing: ARRIVE, pseudoElement: "::after" },
  );
  const [last] = await Promise.all([over, ring.finished.catch(() => undefined)]);
  if (last) button.classList.remove("living-ring");
}
