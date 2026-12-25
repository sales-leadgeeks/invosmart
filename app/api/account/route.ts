import { NextResponse } from "next/server";
import { z } from "zod";

import { afterResponse } from "@/lib/after-response";
import { accountRoute } from "@/lib/api/account-route";
import { readJson } from "@/lib/api/workspace-route";
import { updateAccountName } from "@/lib/auth/account";
import { sendAccountNotice } from "@/lib/auth/account-mail";
import { db } from "@/lib/db";
import { ConfirmSchema, PersonNameSchema } from "@/lib/schemas";
import { deleteAccount } from "@/lib/workspace-closing";

const AccountSchema = z.object({ name: PersonNameSchema }).strict();

export const PATCH = accountRoute("account", async ({ request, actor }) => {
  const { name } = await readJson(request, AccountSchema);
  await updateAccountName(db, actor, name);
  return NextResponse.json({ ok: true });
});

/** Deletes the account and ends every session. */
export const DELETE = accountRoute("account-password", async ({ request, actor }) => {
  const { confirm } = await readJson(request, z.object({ confirm: ConfirmSchema }).strict());
  const { email, name } = await deleteAccount(db, actor, confirm);
  afterResponse(() => sendAccountNotice("accountDeleted", { to: email, name, locale: actor.locale }));
  return NextResponse.json({ ok: true });
});
