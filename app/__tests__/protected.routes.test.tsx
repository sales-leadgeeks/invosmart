// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import AppPage from "@/app/app/page";
import ProfilePage from "@/app/app/profile/page";
import { db } from "@/lib/db";
import { loadAppPage } from "@/lib/invoices/page-data";

type SessionUser = {
  id: string;
  name?: string | null;
  email?: string | null;
};

type MockSession = {
  user?: SessionUser;
};

const getServerSessionMock = vi.fn(async () => null as MockSession | null);
const redirectMock = vi.fn();

vi.mock("next-auth", () => ({
  getServerSession: () => getServerSessionMock(),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    redirectMock(url);
    throw new Error(`REDIRECT:${url}`);
  },
}));

vi.mock("@/lib/i18n/server", () => ({ getI18n: vi.fn(async () => ({})) }));

vi.mock("next-auth/react", () => ({
  signOut: vi.fn(),
}));

describe("Proteksi route aplikasi", () => {
  beforeEach(() => {
    getServerSessionMock.mockReset();
    redirectMock.mockReset();
  });

  it("sends visitors without a session to sign in, before anything is read", async () => {
    getServerSessionMock.mockResolvedValueOnce(null);
    await expect(loadAppPage()).rejects.toThrowError("REDIRECT:/auth/login");
    expect(db.organization.findUniqueOrThrow).not.toHaveBeenCalled();
  });

  it("sends a user without a workspace to the workspace list", async () => {
    getServerSessionMock.mockResolvedValueOnce({ user: { id: "user-1" } });
    await expect(loadAppPage()).rejects.toThrowError("REDIRECT:/app/workspaces");
  });

  it("/app itself only leads to the dashboard", () => {
    expect(() => AppPage()).toThrowError("REDIRECT:/app/dashboard");
  });

  it("mengalihkan ke login ketika membuka profil tanpa sesi", async () => {
    getServerSessionMock.mockResolvedValueOnce(null);

    await expect(ProfilePage()).rejects.toThrowError(/REDIRECT:\/auth\/login/);
    expect(redirectMock).toHaveBeenCalledWith("/auth/login");
  });

  it("menampilkan detail profil saat sesi aktif", async () => {
    getServerSessionMock.mockResolvedValueOnce({
      user: { id: "user-2", name: "Budi", email: "budi@example.com" },
    });

    const view = await ProfilePage();
    render(view);

    expect(screen.getByRole("heading", { name: /budi/i })).toBeInTheDocument();
    expect(screen.getAllByText(/budi@example.com/i)).toHaveLength(2);
  });
});
