/**
 * Scrolls `box` until `entry` is in its visible part, and nothing around it.
 * `scrollIntoView` also moves the page, and then a button is not where somebody
 * is just about to press it.
 */
export const showWithin = (box: HTMLElement, entry: HTMLElement): void => {
  const [outer, inner] = [box.getBoundingClientRect(), entry.getBoundingClientRect()];
  if (inner.top < outer.top) box.scrollTop -= outer.top - inner.top;
  else if (inner.bottom > outer.bottom) box.scrollTop += inner.bottom - outer.bottom;
};
