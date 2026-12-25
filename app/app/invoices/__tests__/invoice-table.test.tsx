// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "@/context/ToastContext";

import { InvoiceTable, type InvoiceListRow } from "../InvoiceTable";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const row = (id: string, status: InvoiceListRow["status"]): InvoiceListRow => ({
  id,
  number: `INV-${id}`,
  client: "Kopi Tiga",
  issuedAt: "2026-12-01T00:00:00Z",
  dueAt: null,
  status,
  total: 100,
  paid: 0,
  credited: 0,
  balance: 100,
  currency: "IDR",
});

const mount = () =>
  render(
    <ToastProvider>
      <InvoiceTable canWrite rows={[row("1", "DRAFT"), row("2", "SENT")]} header={<th>Number</th>} toolbar={<input aria-label="Search" />} />
    </ToastProvider>,
  );
const pick = (number: string) => fireEvent.click(screen.getByRole("checkbox", { name: new RegExp(number) }));
const actions = () => screen.getByRole("group", { name: "Actions for the selected invoices" });

describe("the actions for selected invoices", () => {
  const fetchMock = vi.fn();
  beforeEach(() => vi.stubGlobal("fetch", fetchMock.mockReset()));
  afterEach(() => vi.unstubAllGlobals());

  it("take the place of the filters while something is selected", () => {
    mount();
    const place = screen.getByLabelText("Search").parentElement!.parentElement!;
    expect(place).toContainElement(actions());
    expect(place).not.toHaveAttribute("data-swapped");

    pick("INV-1");
    pick("INV-2");
    expect(within(actions()).getByRole("status")).toHaveTextContent("2 selected");
    expect(place).toHaveAttribute("data-swapped");
    // The filters are still there and keep their height, so the rows do not move.
    expect(screen.getByLabelText("Search")).toBeInTheDocument();

    fireEvent.click(within(actions()).getByRole("button", { name: "Clear" }));
    expect(place).not.toHaveAttribute("data-swapped");
    expect(screen.getByRole("checkbox", { name: /all/i })).toHaveFocus();
  });

  it("offer only what applies, and ask before they do it", async () => {
    fetchMock.mockResolvedValue(Response.json({ data: { succeeded: 1, results: [{ id: "2", ok: true }] } }));
    mount();
    pick("INV-2");
    expect(within(actions()).getByRole("button", { name: "Mark as sent" })).toBeDisabled();
    fireEvent.click(within(actions()).getByRole("button", { name: "Mark as paid" }));
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Mark as paid" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });
});
