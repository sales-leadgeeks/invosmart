// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { signIn } from "next-auth/react";

import { LoginForm } from "@/app/auth/login/LoginForm";

const push = vi.fn();
const refresh = vi.fn();
const signInMock = vi.mocked(signIn);

vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));

const show = (props: Partial<Parameters<typeof LoginForm>[0]> = {}) =>
  render(<LoginForm callbackPath="/app/dashboard" registerHref="/auth/register" notice={null} googleEnabled={false} {...props} />);

const fill = (email: string, password: string) => {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
};

describe("sign-in form", () => {
  beforeEach(() => {
    push.mockReset();
    refresh.mockReset();
    signInMock.mockReset();
  });

  it("offers no registration when a new account needs an invitation, and says why Google was refused", () => {
    show({ registerHref: null, error: "RegistrationClosed" });
    expect(screen.queryByRole("link", { name: "Create an account" })).toBeNull();
    expect(screen.getByText("New accounts need an invitation.")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("there is none for this Google address");
  });

  it("works with password managers and offers Google only when it is configured", () => {
    const { unmount } = show({ notice: "Thanks for signing up." });
    expect(screen.getByLabelText("Email")).toHaveAttribute("autocomplete", "username");
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "current-password");
    expect(screen.getByRole("status")).toHaveTextContent("Thanks for signing up.");
    expect(screen.queryByRole("button", { name: "Continue with Google" })).not.toBeInTheDocument();
    unmount();
    show({ googleEnabled: true });
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled();
  });

  it("names each field that needs fixing and focuses the first one", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByLabelText("Email")).toHaveAccessibleDescription("Enter a valid email address");
    expect(screen.getByLabelText("Password")).toHaveAccessibleDescription("Enter your password");
    expect(screen.getByLabelText("Email")).toHaveFocus();
    expect(signInMock).not.toHaveBeenCalled();
  });

  it("opens the page the person came for, and accepts passwords older than the length rule", async () => {
    signInMock.mockResolvedValue({ ok: true, url: "/app/invoices", error: null, status: 200 } as never);
    show({ callbackPath: "/app/invoices" });
    fill("user@example.com", "123456");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/app/invoices"));
    expect(signInMock).toHaveBeenCalledWith("credentials", expect.objectContaining({ email: "user@example.com", password: "123456", redirect: false }));
    expect(refresh).toHaveBeenCalled();
  });

  it.each([
    ["CredentialsSignin", "The email or password is not correct."],
    ["TooManyAttempts", "Too many attempts. Wait 15 minutes, then try again."],
    ["GooglePasswordAccountExists", "This address already has an account with a password. Sign in with your email and password."],
    ["PrismaClientKnownRequestError: secret detail", "Signing in is not possible right now. Try again in a moment."],
  ])("explains the error code %s in words", async (error, message) => {
    signInMock.mockResolvedValue({ ok: false, url: null, error, status: 401 } as never);
    show();
    fill("user@example.com", "wrong password");
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(push).not.toHaveBeenCalled();
  });

  it("asks for a code when the account has two-factor, and takes a recovery code instead", async () => {
    signInMock.mockResolvedValueOnce({ ok: false, url: null, error: "TwoFactorRequired", status: 401 } as never);
    show();
    fill("user@example.com", "a long enough password");
    const code = await screen.findByLabelText("Code");
    expect(code).toHaveAttribute("autocomplete", "one-time-code");
    expect(code).toHaveFocus();

    signInMock.mockResolvedValueOnce({ ok: false, url: null, error: "TwoFactorInvalid", status: 401 } as never);
    fireEvent.change(code, { target: { value: "123 456" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This code is not correct or was already used.");
    expect(signInMock).toHaveBeenLastCalledWith("credentials", expect.objectContaining({ email: "user@example.com", password: "a long enough password", code: "123 456" }));

    fireEvent.click(screen.getByRole("button", { name: "Use a recovery code" }));
    signInMock.mockResolvedValueOnce({ ok: true, url: "/app", error: null, status: 200 } as never);
    fireEvent.change(screen.getByLabelText("Recovery code"), { target: { value: "ABCD-EFGH-IJKL-MNOP" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/app/dashboard"));
  });

  it("shows the error next-auth put in the address instead of the notice", () => {
    show({ error: "GoogleEmailNotVerified", notice: "Thanks" });
    expect(screen.getByRole("alert")).toHaveTextContent("Your Google account has an unconfirmed email address");
    expect(screen.queryByText("Thanks")).not.toBeInTheDocument();
  });
});
