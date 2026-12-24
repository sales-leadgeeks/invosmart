"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoneyTotals } from "@/components/ui/MoneyTotals";
import { formatMoney, type MoneyTotal } from "@/lib/money";
import { csrfFetch } from "@/lib/security/csrf-client";

type InvoiceRow = {
  id: string;
  number: string;
  status: string;
  issuedAt: string | Date;
  createdAt: string | Date;
  total: number;
  currency: string;
};

type ClientData = {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  taxId: string | null;
  currency: string;
  notes: string | null;
  invoices: InvoiceRow[];
};

type ClientStats = {
  invoiceCount: number;
  totalRevenue: MoneyTotal[];
  outstanding: MoneyTotal[];
};

export default function ClientDetailClient({ client, stats }: { client: ClientData, stats: ClientStats }) {
  const router = useRouter();
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    if (stats.invoiceCount > 0) {
      alert("Cannot delete client with existing invoices.");
      return;
    }

    if (!confirm("Are you sure you want to delete this client?")) return;

    setIsDeleting(true);
    try {
      const res = await csrfFetch(`/api/clients/${client.id}`, { method: 'DELETE' });
      if (res.ok) {
        router.push("/app/clients");
        router.refresh();
      } else {
        const err = await res.json();
        alert(err.error || "Failed to delete client");
      }
    } catch {
      alert("An error occurred.");
    }
    setIsDeleting(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-sm text-[rgb(var(--color-muted))]">
        <Link href="/app/clients" className="hover:text-[rgb(var(--color-text))]">Clients</Link>
        <span>/</span>
        <span className="text-[rgb(var(--color-text))] font-medium">{client.name}</span>
      </div>

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[rgb(var(--color-text))]">{client.name}</h1>
          {client.company && <p className="text-[rgb(var(--color-muted))]">{client.company}</p>}
        </div>
        <div className="flex gap-2">
          <Link
            href={`/app/clients/new?edit=${client.id}`}
            className="inline-flex items-center justify-center rounded-md border border-[rgb(var(--color-line))] bg-[rgb(var(--color-bg))] px-4 py-2 text-sm font-medium shadow-sm transition-colors hover:bg-[rgb(var(--color-raised))]"
          >
            Edit
          </Link>
          <button
            onClick={handleDelete}
            disabled={isDeleting || stats.invoiceCount > 0}
            title={stats.invoiceCount > 0 ? "Cannot delete client with existing invoices" : "Delete client"}
            className="inline-flex items-center justify-center rounded-md border border-danger bg-danger text-danger px-4 py-2 text-sm font-medium shadow-sm transition-colors hover:bg-danger disabled:opacity-50 disabled:cursor-not-allowed dark:bg-danger/20 dark:border-danger/50 dark:hover:bg-danger/40"
          >
            {isDeleting ? "Deleting..." : "Delete"}
          </button>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <div className="col-span-1 space-y-6">
          <div className="rounded-lg border border-[rgb(var(--color-line))] bg-[rgb(var(--color-surface))] p-5 shadow-sm">
            <h3 className="font-semibold text-[rgb(var(--color-text))] mb-4">Contact Info</h3>
            <div className="space-y-3 text-sm">
              <div>
                <p className="text-[rgb(var(--color-muted))]">Email</p>
                <p className="font-medium text-[rgb(var(--color-text))]">{client.email || "-"}</p>
              </div>
              <div>
                <p className="text-[rgb(var(--color-muted))]">Phone</p>
                <p className="font-medium text-[rgb(var(--color-text))]">{client.phone || "-"}</p>
              </div>
              <div>
                <p className="text-[rgb(var(--color-muted))]">Address</p>
                <p className="font-medium text-[rgb(var(--color-text))]">{client.address || "-"}</p>
              </div>
              <div>
                <p className="text-[rgb(var(--color-muted))]">Tax ID</p>
                <p className="font-medium text-[rgb(var(--color-text))]">{client.taxId || "-"}</p>
              </div>
              <div>
                <p className="text-[rgb(var(--color-muted))]">Currency</p>
                <p className="font-medium text-[rgb(var(--color-text))]">{client.currency}</p>
              </div>
              {client.notes && (
                <div>
                  <p className="text-[rgb(var(--color-muted))]">Notes</p>
                  <p className="font-medium text-[rgb(var(--color-text))]">{client.notes}</p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="col-span-2 space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-[rgb(var(--color-line))] bg-[rgb(var(--color-surface))] p-5 shadow-sm">
              <p className="text-sm text-[rgb(var(--color-muted))]">Total Revenue</p>
              <MoneyTotals className="text-2xl font-bold mt-1 text-[rgb(var(--color-text))]" totals={stats.totalRevenue} emptyCurrency={client.currency} />
            </div>
            <div className="rounded-lg border border-[rgb(var(--color-line))] bg-[rgb(var(--color-surface))] p-5 shadow-sm">
              <p className="text-sm text-[rgb(var(--color-muted))]">Outstanding</p>
              <MoneyTotals className="text-2xl font-bold mt-1 text-[rgb(var(--color-text))]" totals={stats.outstanding} emptyCurrency={client.currency} />
            </div>
            <div className="rounded-lg border border-[rgb(var(--color-line))] bg-[rgb(var(--color-surface))] p-5 shadow-sm">
              <p className="text-sm text-[rgb(var(--color-muted))]">Invoices</p>
              <p className="text-2xl font-bold mt-1 text-[rgb(var(--color-text))]">{stats.invoiceCount}</p>
            </div>
          </div>

          <div className="rounded-lg border border-[rgb(var(--color-line))] bg-[rgb(var(--color-surface))] overflow-hidden shadow-sm">
            <div className="p-4 border-b border-[rgb(var(--color-line))] flex justify-between items-center bg-[rgb(var(--color-raised))]/30">
              <h3 className="font-semibold text-[rgb(var(--color-text))]">Recent Invoices</h3>
              <Link href={`/app/invoices?client=${client.id}`} className="text-sm text-[rgb(var(--color-primary-fill))] hover:underline">View all</Link>
            </div>
            {client.invoices.length === 0 ? (
              <div className="p-6 text-center text-[rgb(var(--color-muted))] text-sm">
                No invoices found for this client.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-[rgb(var(--color-muted))] bg-[rgb(var(--color-raised))]/50">
                    <tr>
                      <th className="px-4 py-3 font-medium">Number</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Date</th>
                      <th className="px-4 py-3 font-medium text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[rgb(var(--color-line))]">
                    {client.invoices.map((inv: InvoiceRow) => (
                      <tr key={inv.id} className="hover:bg-[rgb(var(--color-raised))]/30">
                        <td className="px-4 py-3">
                          <Link href={`/app/invoices/${inv.id}`} className="font-medium text-[rgb(var(--color-primary-fill))] hover:underline">
                            {inv.number}
                          </Link>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-[rgb(var(--color-primary-fill))]/10 text-[rgb(var(--color-primary-fill))]`}>
                            {inv.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[rgb(var(--color-muted))]">
                          {new Date(inv.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3 text-right font-medium">
                          {formatMoney(inv.total, inv.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
