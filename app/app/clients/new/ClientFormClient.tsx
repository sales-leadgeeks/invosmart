"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { SUPPORTED_CURRENCIES } from "@/lib/money";
import { csrfFetch } from "@/lib/security/csrf-client";

type InitialClientData = {
  id?: string;
  name?: string;
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  address?: string | null;
  taxId?: string | null;
  currency?: string;
  notes?: string | null;
};

export default function ClientFormClient({ initialData }: { initialData?: InitialClientData }) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [formData, setFormData] = useState({
    name: initialData?.name || "",
    email: initialData?.email || "",
    phone: initialData?.phone || "",
    company: initialData?.company || "",
    address: initialData?.address || "",
    taxId: initialData?.taxId || "",
    currency: initialData?.currency || "IDR",
    notes: initialData?.notes || "",
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError("");

    try {
      const url = initialData ? `/api/clients/${initialData.id}` : "/api/clients";
      const method = initialData ? "PUT" : "POST";
      
      const res = await csrfFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData)
      });

      if (res.ok) {
        router.push("/app/clients");
        router.refresh();
      } else {
        const err = await res.json();
        setError(err.error?.message || err.error || "Something went wrong");
      }
    } catch {
      setError("Network error occurred.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center gap-2 text-sm text-[rgb(var(--color-muted))]">
        <Link href="/app/clients" className="hover:text-[rgb(var(--color-text))]">Clients</Link>
        <span>/</span>
        <span className="text-[rgb(var(--color-text))] font-medium">{initialData ? "Edit Client" : "New Client"}</span>
      </div>

      <h1 className="text-2xl font-bold tracking-tight text-[rgb(var(--color-text))]">
        {initialData ? "Edit Client" : "Create New Client"}
      </h1>

      {error && (
        <div className="p-3 text-sm text-danger bg-danger rounded-md border border-danger">
          {typeof error === "object" ? JSON.stringify(error) : error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 rounded-lg border border-[rgb(var(--color-line))] bg-[rgb(var(--color-surface))] p-6 shadow-sm">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <label className="text-sm font-medium text-[rgb(var(--color-text))]">Client Name *</label>
            <input
              required
              name="name"
              value={formData.name}
              onChange={handleChange}
              className="w-full rounded-md border border-[rgb(var(--color-line))] bg-[rgb(var(--color-bg))] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[rgb(var(--color-primary-fill))]"
              placeholder="e.g. Acme Corp or John Doe"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-[rgb(var(--color-text))]">Company</label>
            <input
              name="company"
              value={formData.company}
              onChange={handleChange}
              className="w-full rounded-md border border-[rgb(var(--color-line))] bg-[rgb(var(--color-bg))] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[rgb(var(--color-primary-fill))]"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-[rgb(var(--color-text))]">Email</label>
            <input
              type="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              className="w-full rounded-md border border-[rgb(var(--color-line))] bg-[rgb(var(--color-bg))] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[rgb(var(--color-primary-fill))]"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-[rgb(var(--color-text))]">Phone</label>
            <input
              name="phone"
              value={formData.phone}
              onChange={handleChange}
              className="w-full rounded-md border border-[rgb(var(--color-line))] bg-[rgb(var(--color-bg))] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[rgb(var(--color-primary-fill))]"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-[rgb(var(--color-text))]">Tax ID</label>
            <input
              name="taxId"
              value={formData.taxId}
              onChange={handleChange}
              className="w-full rounded-md border border-[rgb(var(--color-line))] bg-[rgb(var(--color-bg))] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[rgb(var(--color-primary-fill))]"
            />
          </div>

          <div className="space-y-2 sm:col-span-2">
            <label className="text-sm font-medium text-[rgb(var(--color-text))]">Address</label>
            <textarea
              name="address"
              value={formData.address}
              onChange={handleChange}
              rows={3}
              className="w-full rounded-md border border-[rgb(var(--color-line))] bg-[rgb(var(--color-bg))] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[rgb(var(--color-primary-fill))]"
            />
          </div>

          <div className="space-y-2 sm:col-span-2">
            <label className="text-sm font-medium text-[rgb(var(--color-text))]">Preferred Currency</label>
            <select
              name="currency"
              value={formData.currency}
              onChange={handleChange}
              className="w-full rounded-md border border-[rgb(var(--color-line))] bg-[rgb(var(--color-bg))] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[rgb(var(--color-primary-fill))]"
            >
              {SUPPORTED_CURRENCIES.map(c => (
                <option key={c.code} value={c.code}>{c.code} - {c.name}</option>
              ))}
            </select>
          </div>

          <div className="space-y-2 sm:col-span-2">
            <label className="text-sm font-medium text-[rgb(var(--color-text))]">Notes</label>
            <textarea
              name="notes"
              value={formData.notes}
              onChange={handleChange}
              rows={2}
              className="w-full rounded-md border border-[rgb(var(--color-line))] bg-[rgb(var(--color-bg))] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[rgb(var(--color-primary-fill))]"
            />
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-4 border-t border-[rgb(var(--color-line))]">
          <Link
            href="/app/clients"
            className="px-4 py-2 text-sm font-medium text-[rgb(var(--color-text))] hover:bg-[rgb(var(--color-raised))] rounded-md transition-colors"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-4 py-2 text-sm font-medium text-white bg-[rgb(var(--color-primary-fill))] hover:opacity-90 rounded-md transition-colors disabled:opacity-50"
          >
            {isSubmitting ? "Saving..." : "Save Client"}
          </button>
        </div>
      </form>
    </div>
  );
}
