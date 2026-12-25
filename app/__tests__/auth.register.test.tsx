// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { RegisterForm } from "@/app/auth/register/RegisterForm";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const fetchMock = vi.fn();
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fill = (password = "a long enough password") => {
  fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Budi" } });
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "budi@example.com" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));
};

describe("registration form", () => {
  beforeEach(() => {
    push.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("names each field that needs fixing before it calls the server", () => {
    render(<RegisterForm callbackPath={null} invitation={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByText("Enter a name of at least 2 characters")).toBeInTheDocument();
    expect(screen.getByText("Enter a valid email address")).toBeInTheDocument();
    expect(screen.getByText("Use at least 10 characters")).toBeInTheDocument();
    fill("🔒".repeat(19));
    expect(screen.getByText("This password is too long")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("goes to sign-in and keeps the page the person came for", async () => {
    fetchMock.mockResolvedValue(answer(201, { ok: true }));
    render(<RegisterForm callbackPath="/app/workspace-invitations/accept?token=t" invitation="t" />);
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "new-password");
    fill();
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/auth/login?registered=1&callbackUrl=%2Fapp%2Fworkspace-invitations%2Faccept%3Ftoken%3Dt"),
    );
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/register", expect.objectContaining({ method: "POST" }));
    // The server checks it when a new account needs an invitation.
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ email: "budi@example.com", invitation: "t" });
  });

  it("shows why the server refused", async () => {
    fetchMock.mockResolvedValue(answer(429, { error: "Too many requests", code: "RATE_LIMITED" }));
    render(<RegisterForm callbackPath={null} invitation={null} />);
    fill();
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many requests. Wait a minute and try again.");
    expect(push).not.toHaveBeenCalled();
  });
});
