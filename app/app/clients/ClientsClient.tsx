"use client";

import { useState } from "react";
import Link from "next/link";
import { MoneyTotals } from "@/components/ui/MoneyTotals";
import type { MoneyTotal } from "@/lib/money";

type ClientRow = {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
  currency: string;
  invoiceCount: number;
  revenue: MoneyTotal[];
};

export default function ClientsClient({ initialClients }: { initialClients: ClientRow[] }) {
  const [search, setSearch] = useState("");
  const [clients] = useState(initialClients);

  const filteredClients = clients.filter(c => c.name.toLowerCase().includes(search.toLowerCase()) || (c.company && c.company.toLowerCase().includes(search.toLowerCase())));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[rgb(var(--color-text))]">Clients</h1>
          <p className="text-[rgb(var(--color-muted))]">Manage your customers and track their invoices.</p>
        </div>
        <Link
          href="/app/clients/new"
          className="inline-flex items-center justify-center rounded-md bg-[rgb(var(--color-primary-fill))] text-white px-4 py-2 text-sm font-medium shadow-sm transition-colors hover:opacity-90"
        >
          + New Client
        </Link>
      </div>

      <div className="relative">
        <input
          type="text"
          placeholder="Search clients..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full max-w-sm rounded-md border border-[rgb(var(--color-line))] bg-[rgb(var(--color-bg))] px-3 py-2 text-sm placeholder:text-[rgb(var(--color-muted))] focus:outline-none focus:ring-2 focus:ring-[rgb(var(--color-primary-fill))]"
        />
      </div>

      {filteredClients.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-[rgb(var(--color-line))] border-dashed py-12 text-center bg-[rgb(var(--color-surface))]">
          <h3 className="mt-4 text-lg font-semibold text-[rgb(var(--color-text))]">No clients found</h3>
          <p className="mb-4 mt-2 text-sm text-[rgb(var(--color-muted))]">
            {search ? "No clients match your search criteria." : "Get started by adding your first client."}
          </p>
          {!search && (
            <Link
              href="/app/clients/new"
              className="inline-flex items-center justify-center rounded-md bg-[rgb(var(--color-primary-fill))] text-white px-4 py-2 text-sm font-medium shadow-sm transition-colors hover:opacity-90"
            >
              Add Client
            </Link>
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredClients.map((client) => (
            <Link
              key={client.id}
              href={`/app/clients/${client.id}`}
              className="group rounded-lg border border-[rgb(var(--color-line))] bg-[rgb(var(--color-surface))] p-5 shadow-sm transition-all hover:border-[rgb(var(--color-primary-fill))] hover:shadow-md block"
            >
              <h3 className="font-semibold text-lg text-[rgb(var(--color-text))] group-hover:text-[rgb(var(--color-primary-fill))] transition-colors">{client.name}</h3>
              {client.company && <p className="text-sm text-[rgb(var(--color-muted))] mb-2">{client.company}</p>}
              {client.email && <p className="text-sm text-[rgb(var(--color-muted))]">{client.email}</p>}
              
              <div className="mt-4 pt-4 border-t border-[rgb(var(--color-line))] flex justify-between items-center text-sm">
                <div>
                  <p className="text-[rgb(var(--color-muted))]">Invoices</p>
                  <p className="font-medium text-[rgb(var(--color-text))]">{client.invoiceCount}</p>
                </div>
                <div className="text-right">
                  <p className="text-[rgb(var(--color-muted))]">Total Revenue</p>
                  <MoneyTotals className="font-medium text-[rgb(var(--color-text))]" totals={client.revenue} emptyCurrency={client.currency} />
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
