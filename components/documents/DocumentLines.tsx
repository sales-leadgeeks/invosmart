"use client";

import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { useTranslation } from "@/lib/i18n";
import { calculateInvoice, formatRate, type LineInput } from "@/lib/invoices/calculate";
import { formatMoney } from "@/lib/money";

/** Read-only item table of a priced document. */
export function DocumentLines({ items, currency }: { items: LineInput[]; currency: string }) {
  const { t } = useTranslation();
  const { lines } = calculateInvoice({ items, taxes: [] });
  const discounted = items.some((item) => item.discount);
  const taxed = items.some((item) => item.taxes);
  return (
    <Table label={t("documents.items")}>
      <thead>
        <tr>
          <Th>{t("documents.itemName")}</Th>
          <Th numeric className="max-sm:hidden">{t("documents.quantity")}</Th>
          <Th numeric className="max-sm:hidden">{t("documents.price")}</Th>
          {discounted ? <Th numeric className="max-sm:hidden">{t("documents.discount")}</Th> : null}
          {taxed ? <Th className="max-sm:hidden">{t("documents.tax")}</Th> : null}
          <Th numeric>{t("documents.amount")}</Th>
        </tr>
      </thead>
      <tbody>
        {items.map((item, index) => {
          const price = formatMoney(item.price, currency);
          const discount = item.discount ? (item.discount.type === "PERCENT" ? formatRate(item.discount.value) : formatMoney(item.discount.value, currency)) : null;
          const taxes = item.taxes?.map((tax) => `${tax.name} ${formatRate(tax.rateBps)}`).join(", ");
          return (
            <Tr key={index}>
              <Td className="whitespace-pre-line">
                <span className="block">{item.name}</span>
                {/* On phones the columns that are hidden below fold into one line. */}
                <span className="block text-xs text-muted sm:hidden">
                  {[`${item.qty} × ${price}`, discount && `${t("documents.discount")} ${discount}`, taxes].filter(Boolean).join(" · ")}
                </span>
              </Td>
              <Td numeric className="max-sm:hidden">{item.qty}</Td>
              <Td numeric className="max-sm:hidden">{price}</Td>
              {discounted ? <Td numeric className="max-sm:hidden">{discount ?? "–"}</Td> : null}
              {taxed ? <Td className="max-sm:hidden">{taxes || "–"}</Td> : null}
              <Td numeric className="whitespace-nowrap">{formatMoney(lines[index], currency)}</Td>
            </Tr>
          );
        })}
      </tbody>
    </Table>
  );
}
