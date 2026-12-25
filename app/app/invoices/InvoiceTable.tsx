"use client";

import { CircleCheck, Send, Trash2, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";

import { MovingRows } from "@/components/motion/MovingRows";
import { Travel } from "@/components/motion/Travel";
import { StatusBadge } from "@/components/invoices/StatusBadge";
import { ConfirmActionDialog } from "@/components/ui/ConfirmActionDialog";
import { Table, Td, Tr } from "@/components/ui/Table";
import { useToast } from "@/context/ToastContext";
import { apiRequest, describeError } from "@/lib/api/client";
import { useTranslation, type MessageKey } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import type { InvoiceStatusValue } from "@/lib/schemas";

export type InvoiceListRow = {
  id: string;
  number: string;
  client: string;
  issuedAt: string;
  dueAt: string | null;
  status: InvoiceStatusValue;
  total: number;
  paid: number;
  credited: number;
  balance: number;
  currency: string;
};

type BulkAction = "markSent" | "markPaid" | "delete";
type BulkResult = { succeeded: number; results: Array<{ id: string; ok: boolean; code?: string }> };

type InvoiceTableProps = {
  rows: InvoiceListRow[];
  /** Column headers, rendered by the server with their sort links. */
  header: ReactNode;
  canWrite: boolean;
  /** Search and filters. Their place is where the actions for selected invoices appear. */
  toolbar: ReactNode;
};

const ACTIONS: Array<{ value: BulkAction; icon: LucideIcon }> = [
  { value: "markSent", icon: Send },
  { value: "markPaid", icon: CircleCheck },
  { value: "delete", icon: Trash2 },
];

const barButtonClass =
  "inline-flex h-8 min-w-8 items-center justify-center gap-2 rounded-sm px-2 text-sm font-semibold transition-[background-color,transform] duration-press hover:bg-on-primary/15 focus-visible:outline-on-primary active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45";

const APPLIES: Record<BulkAction, (row: InvoiceListRow) => boolean> = {
  markSent: ({ status }) => status === "DRAFT",
  markPaid: ({ status }) => ["SENT", "UNPAID", "OVERDUE"].includes(status),
  delete: ({ status }) => status === "DRAFT",
};

export function InvoiceTable({ rows, header, canWrite, toolbar }: InvoiceTableProps) {
  const { t, format } = useTranslation();
  const { notify } = useToast();
  const router = useRouter();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [action, setAction] = useState<BulkAction | null>(null);
  const [busy, setBusy] = useState(false);
  const all = useRef<HTMLInputElement | null>(null);

  // Rows that left the page (another filter, a refresh) are no longer selected.
  const chosen = rows.filter(({ id }) => selected.has(id));
  const allChosen = rows.length > 0 && chosen.length === rows.length;
  const targets = action ? chosen.filter(APPLIES[action]) : [];

  const toggle = (id: string, checked: boolean) => {
    const next = new Set(chosen.map((row) => row.id));
    if (checked) next.add(id);
    else next.delete(id);
    setSelected(next);
  };

  const apply = async () => {
    if (!action) return;
    setBusy(true);
    try {
      const { succeeded, results } = await apiRequest<BulkResult>("/api/invoices/bulk", {
        method: "POST",
        body: { action, ids: targets.map(({ id }) => id) },
      });
      const failed = results.filter(({ ok }) => !ok);
      notify({
        title: t("invoices.bulk.done", { count: succeeded }),
        description: failed.length > 0 ? t("invoices.bulk.failed", { count: failed.length }) : undefined,
        variant: failed.length > 0 ? "error" : "success",
      });
      setSelected(new Set(failed.map(({ id }) => id)));
      router.refresh();
    } catch (failure) {
      notify({ title: describeError(failure, t), variant: "error" });
    } finally {
      setBusy(false);
      setAction(null);
    }
  };

  const selecting = canWrite && chosen.length > 0;
  const checkboxClass = "size-4 accent-primary-ink align-middle";
  return (
    <>
      {/* Both have the same place, so the rows stay where they are. The filters keep their height while the actions are shown. */}
      <div className="swap" data-swapped={selecting || undefined}>
        <div inert={selecting || undefined}>{toolbar}</div>
        <div role="group" aria-label={t("invoices.bulk.actions")} inert={!selecting || undefined} className="my-4 flex h-10 items-center gap-1 self-start rounded-sm bg-primary-fill pl-4 pr-1 text-on-primary">
          <p className="mr-auto font-semibold tabular-nums" role="status">
            {selecting ? t("invoices.bulk.selected", { count: chosen.length }) : null}
          </p>
          {ACTIONS.map(({ value, icon: Icon }) => (
            <button key={value} type="button" title={t(`invoices.bulk.${value}` as MessageKey)} disabled={!chosen.some(APPLIES[value])} onClick={() => setAction(value)} className={barButtonClass}>
              <Icon className="size-4" aria-hidden />
              <span className="max-lg:sr-only">{t(`invoices.bulk.${value}` as MessageKey)}</span>
            </button>
          ))}
          <span aria-hidden className="mx-1 h-5 w-px bg-on-primary/35" />
          <button
            type="button"
            title={t("common.clear")}
            aria-label={t("common.clear")}
            onClick={() => {
              setSelected(new Set());
              // This button is gone now; the keyboard goes on where a new choice starts.
              all.current?.focus();
            }}
            className={barButtonClass}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      </div>
      <Table label={t("invoices.title")}>
        <thead>
          <tr>
            {canWrite ? (
              // Phones have no room for it; there, invoices are changed one by one.
              <th scope="col" className="w-9 border-b border-edge text-left max-sm:hidden">
                <input
                  type="checkbox"
                  className={checkboxClass}
                  aria-label={t("invoices.bulk.selectAll")}
                  checked={allChosen}
                  ref={(element) => {
                    all.current = element;
                    if (element) element.indeterminate = chosen.length > 0 && !allChosen;
                  }}
                  onChange={(event) => setSelected(new Set(event.target.checked ? rows.map(({ id }) => id) : []))}
                />
              </th>
            ) : null}
            {header}
          </tr>
        </thead>
        <MovingRows>
          {rows.map((row) => (
            <Tr key={row.id} data-row={row.id}>
              {canWrite ? (
                <td className="w-9 max-sm:hidden">
                  <input
                    type="checkbox"
                    className={checkboxClass}
                    aria-label={t("invoices.bulk.select", { number: row.number })}
                    checked={selected.has(row.id)}
                    onChange={(event) => toggle(row.id, event.target.checked)}
                  />
                </td>
              ) : null}
              <Td className="whitespace-nowrap font-medium max-sm:pl-0">
                <Link href={`/app/invoices/${row.id}`}>
                  <Travel oneWay name={`document:${row.id}`} className="ink-link inline-block">
                    {row.number}
                  </Travel>
                </Link>
                <span className="block max-w-32 truncate text-xs font-normal text-muted sm:hidden">{row.client}</span>
                {row.balance > 0 && row.dueAt && !["DRAFT", "VOID"].includes(row.status) ? (
                  <span className="block text-xs font-normal text-muted md:hidden">{t("invoices.dueBy", { date: format.date(row.dueAt) })}</span>
                ) : null}
              </Td>
              <Td className="min-w-36 max-sm:hidden">{row.client}</Td>
              <Td className="whitespace-nowrap tabular-nums max-xl:hidden">{format.date(row.issuedAt)}</Td>
              <Td className="whitespace-nowrap tabular-nums max-md:hidden">{format.date(row.dueAt)}</Td>
              <Td>
                <StatusBadge status={row.status} total={row.total} paid={row.paid} credited={row.credited} />
              </Td>
              <Td numeric className="whitespace-nowrap font-medium">
                {formatMoney(row.total, row.currency)}
                {row.paid + row.credited > 0 && row.balance > 0 ? (
                  <span className="block text-xs font-normal text-muted">{t("invoices.dueAmount", { amount: formatMoney(row.balance, row.currency) })}</span>
                ) : null}
              </Td>
            </Tr>
          ))}
        </MovingRows>
      </Table>
      <ConfirmActionDialog
        open={action !== null}
        title={action ? t(`invoices.bulk.${action}Title` as MessageKey, { count: targets.length }) : ""}
        description={action ? t(`invoices.bulk.${action}Description` as MessageKey) : ""}
        confirmLabel={action ? t(`invoices.bulk.${action}` as MessageKey) : ""}
        confirmTone={action === "delete" ? "destructive" : "default"}
        loading={busy}
        onClose={() => setAction(null)}
        onConfirm={() => void apply()}
      />
    </>
  );
}
