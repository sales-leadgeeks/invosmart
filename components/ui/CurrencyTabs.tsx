import Link from "next/link";

type CurrencyTabsProps = { basePath: string; currencies: string[]; current: string };

/** Switches a report between currencies. Hidden while the workspace uses only one. */
export const CurrencyTabs = ({ basePath, currencies, current }: CurrencyTabsProps) => {
  if (currencies.length < 2) return null;
  return (
    <nav aria-label="Currency" className="mb-6 flex flex-wrap gap-2">
      {currencies.map((currency) => (
        <Link
          key={currency}
          href={`${basePath}?currency=${currency}`}
          aria-current={currency === current ? "page" : undefined}
          className={`rounded-full border px-4 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 ${
            currency === current
              ? "border-primary/60 bg-primary/15 text-text"
              : "border-white/15 text-text/70 hover:bg-white/10"
          }`}
        >
          {currency}
        </Link>
      ))}
    </nav>
  );
};
