/**
 * What every page lies on (app/living-surface.css). It is as large as the
 * window and stays while the page scrolls: painted over the whole length of a
 * page, its five gradients took most of a second on a slow phone.
 */
export const Ground = () => <div aria-hidden className="ls-ground fixed inset-x-0 top-0 -z-10 h-lvh print:hidden" />;
