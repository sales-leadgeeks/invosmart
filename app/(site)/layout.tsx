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
    <div className="ls-ground flex min-h-dvh flex-col overflow-x-clip">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-primary-fill focus:px-4 focus:py-2 focus:text-on-primary">
        {t("nav.skipToContent")}
      </a>
      <div className="sticky top-3 z-40 mx-auto mt-3 w-[calc(100%-1.5rem)] max-w-[80rem]">
        <header className="ls-card flex min-h-14 items-center justify-between gap-4 py-2 pl-5 pr-2.5 [--r:22px]">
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
        </header>
      </div>
      <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
        {children}
      </main>
      <Footer signedIn={signedIn} />
    </div>
  );
}
