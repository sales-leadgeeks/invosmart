/** How much of the largest or total amount a row is; the number stands next to it. */
export const ShareBar = ({ share }: { share: number }) => (
  <span className="block h-2 w-full border-b border-line" aria-hidden>
    <span className="block h-full bg-primary-ink" style={{ width: `${Math.min(100, Math.max(0, share * 100))}%` }} />
  </span>
);
