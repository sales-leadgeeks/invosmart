import Link from "next/link";
import type { ReactNode } from "react";

import { Footer } from "@/components/layout/Footer";
import { LanguageSwitch } from "@/components/layout/LanguageSwitch";
import { ButtonLink } from "@/components/ui/Button";
import { isRegistrationOpen } from "@/lib/auth/registration";
import { getI18n } from "@/lib/i18n/server";
import { isSignedIn } from "@/lib/signed-in";

/** Shell of the public pages: landing, privacy and terms. */
export default async function SiteLayout({ children }: { children: ReactNode }) {
  const [{ t }, signedIn] = await Promise.all([getI18n(), isSignedIn()]);
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:focus:bg-primary-fill focus:px-4 focus:py-2 focus:text-on-primary">
        {t("nav.skipToContent")}
      </a>
      <header className="sticky top-0 z-40 border-b border-edge bg-bg">
        <div className="mx-auto flex w-full max-w-[82rem] items-center justify-between gap-4 px-5 py-4 sm:px-8 lg:px-12">
        <Link href="/" className="text-lg font-bold">
          InvoSmart
        </Link>
        {signedIn ? (
          <ButtonLink href="/app/dashboard" size="sm">
            {t("footer.openApp")}
          </ButtonLink>
        ) : (
          <div className="flex items-center gap-1">
            <LanguageSwitch className="mr-2 hidden sm:flex" />
            <ButtonLink href="/auth/login" size="sm" variant={isRegistrationOpen() ? "ghost" : "primary"}>
              {t("footer.login")}
            </ButtonLink>
            {isRegistrationOpen() ? (
              <ButtonLink href="/auth/register" size="sm" variant="secondary">
                {t("footer.register")}
              </ButtonLink>
            ) : null}
          </div>
        )}
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
        {children}
      </main>
      <Footer signedIn={signedIn} />
    </div>
  );
}
