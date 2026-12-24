// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { InvoiceComposer } from "@/app/app/ai-invoice/InvoiceComposer";
import { ToastProvider } from "@/context/ToastContext";

const pushMock = vi.fn();
const refreshMock = vi.fn();
const fetchMock = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: pushMock, refresh: refreshMock }) }));

const draft = {
  client: "PT Kreatif Digital",
  currency: "IDR",
  items: [{ name: "Desain Logo", qty: 1, price: 2_000_000 }],
  dueAt: "2099-06-01T00:00:00.000Z",
  notes: "Pembayaran 14 hari setelah invoice diterima.",
};

const generate = async () => {
  render(
    <ToastProvider>
      <InvoiceComposer defaults={{ taxRates: [{ name: "PPN", rateBps: 1_100, isDefault: true }], taxInclusive: false }} />
    </ToastProvider>,
  );
  fireEvent.change(screen.getByLabelText(/what do you want to invoice/i), { target: { value: "Buat invoice desain logo" } });
  fireEvent.click(screen.getByRole("button", { name: "Create draft" }));
};

describe("AI invoice composer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  it("shows the proposal in the invoice form and saves nothing by itself", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ data: draft }));
    await generate();

    expect(await screen.findByDisplayValue("PT Kreatif Digital")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Desain Logo")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/invoices/ai", expect.objectContaining({ method: "POST" }));
  });

  it("saves the reviewed proposal through the normal invoice endpoint", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ data: draft }));
    fetchMock.mockResolvedValueOnce(Response.json({ data: { id: "inv-ai-1" } }, { status: 201 }));
    await generate();
    await screen.findByDisplayValue("PT Kreatif Digital");

    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/app/invoices/inv-ai-1"));
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe("/api/invoices");
    expect(JSON.parse(init.body as string)).toMatchObject({ client: draft.client, status: "DRAFT", items: draft.items, taxes: [{ name: "PPN", rateBps: 1_100 }] });
    expect(refreshMock).toHaveBeenCalled();
  });

  it("explains an unusable AI answer and keeps the prompt", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: "x", code: "AI_ANSWER_INVALID" }, { status: 422 }));
    await generate();
    expect(await screen.findByText(/could not be read as an invoice/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue("Buat invoice desain logo")).toBeInTheDocument();
  });
});
