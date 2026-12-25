"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/Button";
import { Mark } from "@/components/ui/Mark";
import { Badge } from "@/components/ui/Section";
import { cn } from "@/lib/cn";
import { useTranslation } from "@/lib/i18n";
import { calculateInvoice, formatRate, type LineInput } from "@/lib/invoices/calculate";
import { formatMoney } from "@/lib/money";
import { leaveAsOriginal } from "@/lib/motion/tear";
import { mayMove } from "@/lib/motion/tokens";
import { PPN_DEFAULT } from "@/lib/tax-defaults";

import { EXAMPLE } from "./example";

const MAX_DIGITS = 9;
const digits = (value: string, max = MAX_DIGITS) => value.replace(/\D/g, "").slice(0, max);

type Row = { key: (typeof EXAMPLE)[number]["key"]; qty: string; price: string; discountBps: number | null };

const written = (): Row[] => EXAMPLE.map(({ qty, price, ...row }) => ({ ...row, qty: String(qty), price: String(price) }));

/**
 * The set of three sheets on the landing page. The visitor writes on the white
 * one, and tears it off. The copy below has the same words in the same place,
 * because it is the same invoice, calculated by the same code as a real one.
 */
export function NotaSet() {
  const { t } = useTranslation();
  const [rows, setRows] = useState(written);
  const [sent, setSent] = useState(false);
  const original = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);

  // The button that was pressed left with the sheet, or came back with it.
  useEffect(() => {
    if (pressed.current) button.current?.focus({ preventScroll: true });
  }, [sent]);

  const items: LineInput[] = rows.map(({ key, qty, price, discountBps }) => ({
    name: t(`landing.example.${key}`),
    qty: Number(qty) || 0,
    price: Number(price) || 0,
    discount: discountBps ? { type: "PERCENT", value: discountBps } : null,
  }));
  const amounts = calculateInvoice({ items, taxes: [PPN_DEFAULT] });
  const money = (amount: number) => formatMoney(amount, "IDR");
  const grouped = (value: string) => (value ? Number(value).toLocaleString("id-ID") : "");
  const write = (index: number, change: Partial<Row>) => setRows(rows.map((row, position) => (position === index ? { ...row, ...change } : row)));

  const send = () => {
    const sheet = original.current;
    pressed.current = true;
    if (!sheet || !mayMove()) return setSent(true);
    const movement = leaveAsOriginal(sheet);
    const done = () => setSent(true);
    // A second press does not have to wait for the first.
    window.addEventListener("pointerdown", () => movement.finish(), { once: true, capture: true });
    movement.finished.then(done, done);
  };

  /** The same words on every sheet. Only the white one can be written on. */
  const content = (writable: boolean) => (
    <>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-bold">{t("landing.example.issuer")}</p>
          <p className="text-2xl font-bold tabular-nums [font-stretch:86%]">INV-202612-001</p>
          <p>{t("landing.example.client")}</p>
          <p className="type-label">{t("landing.example.due")}</p>
        </div>
        <Badge>{t("landing.example.badge")}</Badge>
      </div>
      <table className="mt-4 w-full border-collapse border border-edge">
        <thead>
          <tr>
            {[t("documents.quantity"), t("documents.itemName"), t("documents.price"), t("documents.amount")].map((label, index) => (
              <th key={label} scope="col" className={cn("type-label border border-edge px-2 py-1.5", index > 1 ? "text-right" : "text-left", index === 2 && "max-sm:hidden")}>
                {index === 0 ? <abbr title={label} className="no-underline">{t("landing.example.qty")}</abbr> : label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const name = items[index].name;
            const cell = "border border-edge px-2";
            const input = "h-10 w-full bg-transparent font-medium tabular-nums text-text outline-none";
            return (
              <tr key={row.key}>
                <td className={cn(cell, "w-14 has-focus-visible:outline-2 has-focus-visible:-outline-offset-1 has-focus-visible:outline-primary-ink")}>
                  {writable ? (
                    <input inputMode="numeric" aria-label={`${t("documents.quantity")}: ${name}`} value={row.qty} onChange={(event) => write(index, { qty: digits(event.target.value, 3) })} className={input} />
                  ) : (
                    <span className="flex h-10 items-center font-medium tabular-nums">{row.qty}</span>
                  )}
                </td>
                <td className={cn(cell, "font-medium")}>
                  {name}
                  {row.discountBps ? <span className="type-label ml-1.5">−{formatRate(row.discountBps)}</span> : null}
                </td>
                <td className={cn(cell, "w-28 max-sm:hidden has-focus-visible:outline-2 has-focus-visible:-outline-offset-1 has-focus-visible:outline-primary-ink")}>
                  {writable ? (
                    <input inputMode="numeric" aria-label={`${t("documents.price")}: ${name}`} value={grouped(row.price)} onChange={(event) => write(index, { price: digits(event.target.value) })} className={cn(input, "text-right")} />
                  ) : (
                    <span className="flex h-10 items-center justify-end font-medium tabular-nums">{grouped(row.price)}</span>
                  )}
                </td>
                <td className={cn(cell, "w-32 whitespace-nowrap text-right font-medium tabular-nums")}>{money(amounts.lines[index])}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <dl className="ml-auto mt-3 w-60 max-w-full tabular-nums">
        {[[t("invoices.subtotal"), amounts.subtotal] as const, ...amounts.taxes.map((tax) => [t("documents.taxLine", { name: tax.name, rate: formatRate(tax.rateBps) }), tax.amount] as const)].map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-muted">{label}</dt>
            <dd>{money(value)}</dd>
          </div>
        ))}
        <div className="mt-1.5 flex items-baseline justify-between gap-4 border-t border-edge pt-1.5 text-xl font-bold [font-stretch:84%]">
          <dt>{t("invoices.total")}</dt>
          <dd>{money(amounts.total)}</dd>
        </div>
      </dl>
    </>
  );

  const sheet = "border border-edge px-5 pt-5 sm:px-6";
  return (
    <section aria-label={t("landing.example.label")} className="grid grid-cols-[minmax(0,1fr)]">
      {/* The copies are longer, so what is printed at the end of each can be read below the one on top. */}
      <div className="col-start-1 row-start-1 grid content-end border border-edge bg-[rgb(var(--paper-books))]">
        <p className="type-label px-5 py-2.5 sm:px-6">{t("landing.copies.books.name")}</p>
      </div>
      <div className={cn(sheet, "col-start-1 row-start-1 mb-10 grid grid-rows-[1fr_auto] bg-[rgb(var(--paper-copy))]")}>
        <div inert={!sent}>
          {content(false)}
          <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 py-3">
            <p className="inline-flex items-center gap-1.5 font-semibold text-primary-ink">
              <Mark />
              {t("invoices.status.sent")}
            </p>
            <Button ref={sent ? button : undefined} variant="secondary" onClick={() => setSent(false)}>
              {t("landing.example.again")}
            </Button>
          </div>
        </div>
        <p className="type-label border-t border-line py-2.5">{t("landing.copies.you.name")}</p>
      </div>
      {sent ? null : (
        <div ref={original} className={cn(sheet, "relative z-10 col-start-1 row-start-1 mb-20 grid origin-bottom-left grid-rows-[1fr_auto] bg-[rgb(var(--paper-original))]")}>
          <div>
            {content(true)}
            <div className="flex min-h-14 flex-wrap items-center justify-end gap-3 py-3">
              <Button ref={button} onClick={send}>{t("landing.example.send")}</Button>
            </div>
          </div>
          <p className="type-label border-t border-line py-2.5">{t("landing.copies.client.name")}</p>
        </div>
      )}
    </section>
  );
}
