// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { InvoiceActions } from "@/app/app/invoices/[id]/InvoiceActions";
import { ToastProvider } from "@/context/ToastContext";

const pushMock = vi.fn();
const refreshMock = vi.fn();
const fetchMock = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: pushMock, refresh: refreshMock }) }));

const invoice = { id: "inv-123", number: "INV-202411-001", client: "PT Kreatif", status: "SENT" as const, recipientEmail: "" };

const mount = (props: Partial<Parameters<typeof InvoiceActions>[0]> = {}) =>
  render(
    <ToastProvider>
      <InvoiceActions invoice={invoice} providers={[]} canWrite {...props} />
    </ToastProvider>,
  );

describe("Invoice actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = fetchMock;
  });

  it("changes the status to PAID after confirmation, sending nothing but the status", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ data: { ...invoice, status: "PAID" } }));
    mount();

    fireEvent.click(screen.getByRole("button", { name: "Mark as paid" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark as paid" }));

    await waitFor(() => expect(refreshMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/invoices/inv-123");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string)).toEqual({ status: "PAID" });
  });

  it("explains a failure and leaves the page as it is", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: "Invoice not found", code: "INVOICE_NOT_FOUND" }, { status: 404 }));
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Mark as paid" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Mark as paid" }));

    expect(await screen.findByText(/invoice.*not.*found|no longer exists/i)).toBeInTheDocument();
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it("offers viewers the PDF only", () => {
    mount({ canWrite: false });
    expect(screen.getByRole("link", { name: "PDF" })).toHaveAttribute("href", "/api/invoices/inv-123/pdf");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("offers payment only for an open invoice with a configured provider", () => {
    const { unmount } = mount({ providers: ["stripe"] });
    expect(screen.getByRole("button", { name: "Take payment" })).toBeInTheDocument();
    unmount();
    mount({ providers: ["stripe"], invoice: { ...invoice, status: "DRAFT" } });
    expect(screen.queryByRole("button", { name: "Take payment" })).not.toBeInTheDocument();
  });
});
