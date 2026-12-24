/** How much of the largest or total amount a row is; the number stands next to it. */
export const ShareBar = ({ share }: { share: number }) => (
  <span className="block h-1.5 w-full overflow-hidden rounded-full bg-series-1/15" aria-hidden>
    <span className="block h-full rounded-full bg-series-1" style={{ width: `${Math.min(100, Math.max(0, share * 100))}%` }} />
  </span>
);
