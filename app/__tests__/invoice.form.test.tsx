// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { InvoiceEditor, type InvoiceEditorInitial } from "@/components/invoices/InvoiceEditor";
import { ToastProvider } from "@/context/ToastContext";

const pushMock = vi.fn();
const refreshMock = vi.fn();
const fetchMock = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: pushMock, refresh: refreshMock }) }));

const PPN = { name: "PPN", rateBps: 1_100 };
const initial: InvoiceEditorInitial = { currency: "IDR", taxes: [PPN], taxInclusive: false, issuedOn: "2026-12-24", dueOn: "" };

const mount = (props: Partial<Parameters<typeof InvoiceEditor>[0]> = {}) =>
  render(
    <ToastProvider>
      <InvoiceEditor initial={initial} workspaceTaxes={[PPN]} {...props} />
    </ToastProvider>,
  );
const type = (label: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const amountOf = (label: string | RegExp) => screen.getByText(label, { selector: "dt" }).nextElementSibling;
const sentBody = () => JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);

describe("Invoice form", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = fetchMock;
  });

  it("explains missing required fields and sends nothing", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Issue invoice" }));

    expect(await screen.findByText("Enter a client")).toBeInTheDocument();
    expect(screen.getByText("Enter a description")).toBeInTheDocument();
    expect(screen.getByLabelText("Description")).toHaveAttribute("aria-invalid", "true");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("saves a draft when Enter is pressed in a field, and never issues by accident", () => {
    const { container } = mount();
    // Browsers press the first submit button of the form.
    expect(container.querySelector("form button[type=submit]")).toHaveTextContent("Save draft");
  });

  it("calculates subtotal, tax and total while typing", () => {
    mount();
    type("Quantity", "2");
    type("Price", "500.000");

    expect(amountOf("Subtotal")).toHaveTextContent(/Rp\s?1\.000\.000/);
    expect(amountOf(/PPN 11%/)).toHaveTextContent(/Rp\s?110\.000/);
    expect(amountOf("Total")).toHaveTextContent(/Rp\s?1\.110\.000/);
  });

  it("sends the chosen currency with amounts in minor units, and no totals", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ data: { id: "inv-9" } }, { status: 201 }));
    mount();
    type("Currency", "USD");
    type(/^Client/, "Acme");
    type("Description", "Consulting");
    type("Quantity", "3");
    type("Price", "10.50");
    expect(amountOf("Total")).toHaveTextContent("$34.97");
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/app/invoices/inv-9"));
    expect(sentBody()).toMatchObject({
      client: "Acme",
      currency: "USD",
      status: "DRAFT",
      items: [{ name: "Consulting", qty: 3, price: 1_050 }],
      taxes: [PPN],
      issuedAt: "2026-12-23T17:00:00.000Z",
      dueAt: null,
    });
    for (const computed of ["subtotal", "tax", "total"]) expect(sentBody()).not.toHaveProperty(computed);
  });

  it("asks for a reason before it changes an issued invoice", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ data: { id: "inv-9" } }));
    mount({
      existing: { id: "inv-9", status: "SENT" },
      initial: { ...initial, client: "Acme", items: [{ name: "Work", qty: 1, price: 1_000 }] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save revision" }));
    expect(await screen.findByText("Enter a reason")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    type(/Reason/, "Wrong price");
    fireEvent.click(screen.getByRole("button", { name: "Save revision" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(sentBody()).toMatchObject({ id: "inv-9", revisionReason: "Wrong price" });
    expect(sentBody()).not.toHaveProperty("status");
  });
});
