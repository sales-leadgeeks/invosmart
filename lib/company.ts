export type CompanyInfo = { name: string | null; address: string | null; email: string | null };

/** Who runs this deployment, for the legal pages, the footer and help. Null means not configured. */
export const companyInfo = (env: Record<string, string | undefined> = process.env): CompanyInfo => ({
  name: env.COMPANY_LEGAL_NAME?.trim() || null,
  address: env.COMPANY_ADDRESS?.trim() || null,
  email: env.COMPANY_CONTACT_EMAIL?.trim() || null,
});
