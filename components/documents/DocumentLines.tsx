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
          <Th numeric>{t("documents.quantity")}</Th>
          <Th numeric>{t("documents.price")}</Th>
          {discounted ? <Th numeric>{t("documents.discount")}</Th> : null}
          {taxed ? <Th>{t("documents.tax")}</Th> : null}
          <Th numeric>{t("documents.amount")}</Th>
        </tr>
      </thead>
      <tbody>
        {items.map((item, index) => (
          <Tr key={index}>
            <Td className="min-w-40 whitespace-pre-line">{item.name}</Td>
            <Td numeric>{item.qty}</Td>
            <Td numeric>{formatMoney(item.price, currency)}</Td>
            {discounted ? (
              <Td numeric>
                {item.discount ? (item.discount.type === "PERCENT" ? formatRate(item.discount.value) : formatMoney(item.discount.value, currency)) : "–"}
              </Td>
            ) : null}
            {taxed ? <Td>{item.taxes?.map((tax) => `${tax.name} ${formatRate(tax.rateBps)}`).join(", ") || "–"}</Td> : null}
            <Td numeric>{formatMoney(lines[index], currency)}</Td>
          </Tr>
        ))}
      </tbody>
    </Table>
  );
}
