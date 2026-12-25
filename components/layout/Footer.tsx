import Link from "next/link";

import { isRegistrationOpen } from "@/lib/auth/registration";
import { companyInfo } from "@/lib/company";
import { getI18n } from "@/lib/i18n/server";

import { LanguageSwitch } from "./LanguageSwitch";

const linkClass = "inline-flex min-h-8 items-center text-muted hover:text-text hover:ink-link";

/** Footer of the public pages. */
export async function Footer({ signedIn }: { signedIn: boolean }) {
  const { t } = await getI18n();
  const { name, email } = companyInfo();
  return (
    <footer aria-label={t("footer.label")} className="border-t-2 border-primary-ink">
      <div className="mx-auto flex max-w-[82rem] flex-col gap-8 px-5 py-10 sm:px-8 lg:px-12 md:flex-row md:justify-between">
        <div className="max-w-xs">
          <p className="font-bold [font-stretch:92%]">InvoSmart</p>
          <p className="mt-1 text-muted">{t("footer.tagline")}</p>
          {name ? <p className="mt-3 text-muted">{name}</p> : null}
        </div>
        <div className="flex flex-wrap gap-x-16 gap-y-6">
          <ul>
            <li><Link href="/" className={linkClass}>{t("footer.home")}</Link></li>
            {signedIn ? (
              <li><Link href="/app/dashboard" className={linkClass}>{t("footer.openApp")}</Link></li>
            ) : (
              <>
                <li><Link href="/auth/login" className={linkClass}>{t("footer.login")}</Link></li>
                {isRegistrationOpen() ? <li><Link href="/auth/register" className={linkClass}>{t("footer.register")}</Link></li> : null}
              </>
            )}
          </ul>
          <ul>
            <li><Link href="/privacy" className={linkClass}>{t("footer.privacy")}</Link></li>
            <li><Link href="/terms" className={linkClass}>{t("footer.terms")}</Link></li>
            {email ? <li><a href={`mailto:${email}`} className={linkClass}>{t("footer.contact")}</a></li> : null}
          </ul>
          <LanguageSwitch className="-ml-2 self-start" />
        </div>
      </div>
    </footer>
  );
}
