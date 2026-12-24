// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { InvoiceActions } from "@/app/app/invoices/[id]/InvoiceActions";
import { ToastProvider } from "@/context/ToastContext";

const pushMock = vi.fn();
const refreshMock = vi.fn();
const fetchMock = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: pushMock, refresh: refreshMock }) }));

const invoice = { id: "inv-123", number: "INV-202411-001", client: "PT Kreatif", status: "SENT" as const, currency: "USD", balance: 2_331, creditable: 2_331, settled: 0, recipientEmail: "" };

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

  it("records a payment: the balance is suggested, a partial amount is sent in minor units", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ data: {} }, { status: 201 }));
    mount();

    fireEvent.click(screen.getByRole("button", { name: "Record payment" }));
    const dialog = within(await screen.findByRole("dialog"));
    const amount = dialog.getByLabelText("Amount (USD)");
    expect(amount).toHaveValue("23.31");

    fireEvent.change(amount, { target: { value: "23.32" } });
    fireEvent.click(dialog.getByRole("button", { name: "Record payment" }));
    expect(await dialog.findByText(/the most you can enter is \$23\.31/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(amount, { target: { value: "10.50" } });
    fireEvent.change(dialog.getByLabelText("Method"), { target: { value: "cash" } });
    fireEvent.click(dialog.getByRole("button", { name: "Record payment" }));

    await waitFor(() => expect(refreshMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/invoices/inv-123/payments");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ amount: 1_050, method: "cash", paidAt: expect.any(String) });
  });

  it("issues a draft after confirmation, sending nothing but the status", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ data: {} }));
    mount({ invoice: { ...invoice, status: "DRAFT" } });
    fireEvent.click(screen.getByRole("button", { name: "Mark as sent" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark as sent" }));

    await waitFor(() => expect(refreshMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect([url, init.method, JSON.parse(init.body as string)]).toEqual(["/api/invoices/inv-123", "PATCH", { status: "SENT" }]);
  });

  it("explains a failure and leaves the dialog open", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: "x", code: "PAYMENT_EXCEEDS_BALANCE" }, { status: 409 }));
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Record payment" }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Record payment" }));

    expect(await dialog.findByText("The payment is larger than the balance due.")).toBeInTheDocument();
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it.each([
    ["DRAFT", 0, ["Duplicate", "Save as template", "Repeat on a schedule", "Delete"]],
    ["SENT", 0, ["Duplicate", "Save as template", "Repeat on a schedule", "Create credit note", "Void invoice"]],
    ["SENT", 100, ["Duplicate", "Save as template", "Repeat on a schedule", "Create credit note"]],
    ["VOID", 0, ["Duplicate", "Save as template", "Repeat on a schedule"]],
  ] as const)("offers what a %s invoice with %i settled allows", (status, settled, expected) => {
    mount({ invoice: { ...invoice, status, settled } });
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    const menu = screen.getByRole("list");
    expect(within(menu).getAllByRole("button").map((button) => button.textContent)).toEqual(expected);
  });

  it("offers viewers the PDF only", () => {
    mount({ canWrite: false });
    expect(screen.getByRole("link", { name: "Open PDF" })).toHaveAttribute("href", "/api/invoices/inv-123/pdf");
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
