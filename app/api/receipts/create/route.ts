import { NextResponse } from "next/server";
import { z } from "zod";

import { readJson, workspaceRoute } from "@/lib/api/workspace-route";
import { db } from "@/lib/db";
import { DomainError, notFoundError } from "@/lib/errors";
import { areReceiptsEnabled, resolvePosition } from "@/lib/receipts/guards";
import { createReceipt } from "@/lib/receipts/service";

const CreateReceiptSchema = z.object({
  paymentId: z.string().min(1),
  /** Omitted: RECEIPT_DEFAULT_POSITION. */
  positionPreset: z.enum(["bottom-left", "bottom-right", "center"]).optional(),
  enableCompanySeal: z.boolean().default(false),
  enablePaidStamp: z.boolean().default(true),
  enableSignature: z.boolean().default(false),
});

export const POST = workspaceRoute({ permission: "write", bucket: "receipts" }, async ({ request, actor, scope, email }) => {
  if (!areReceiptsEnabled()) throw new DomainError("RECEIPTS_DISABLED", "Receipts are turned off", 403);
  const input = await readJson(request, CreateReceiptSchema);
  const positionPreset = resolvePosition(input.positionPreset);
  if (!positionPreset) throw new DomainError("INVALID_POSITION", "This stamp position is not allowed");
  // The receipt service takes a payment id only, so the workspace is checked here.
  const payment = await db.payment.findFirst({ where: { id: input.paymentId, invoice: scope }, select: { id: true } });
  if (!payment) throw notFoundError("Payment");

  const { receipt, receiptNo, verifyToken } = await createReceipt(db, {
    paymentId: payment.id,
    organizationId: actor.organizationId ?? undefined,
    positionPreset,
    stampCompanySealEnabled: input.enableCompanySeal,
    stampPaidEnabled: input.enablePaidStamp,
    signatureEnabled: input.enableSignature,
    actor: email ?? actor.userId,
  });
  return NextResponse.json({ receiptId: receipt.id, receiptNo, verifyToken }, { status: 201 });
});
