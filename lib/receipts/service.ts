/**
 * Receipt service - create, retrieve, token generation
 */

import type { ReceiptPosition } from '@prisma/client';
import type { Db, DbTx } from '@/lib/db';
import { DomainError, notFoundError } from '@/lib/errors';
import { documentRelations } from '@/lib/invoices/issuer';
import { nextDocumentNumber, numberingScope } from '@/lib/numbering';
import { getDocumentDefaults } from '@/lib/tax';
import { randomBytes, createHash } from 'crypto';

export type CreateReceiptInput = {
  paymentId: string;
  organizationId?: string;
  positionPreset: ReceiptPosition;
  stampCompanySealEnabled?: boolean;
  stampPaidEnabled?: boolean;
  signatureEnabled?: boolean;
  actor?: string;
};

export async function createReceipt(
  db: Db,
  input: CreateReceiptInput
) {
  const payment = await db.payment.findFirst({
    where: { id: input.paymentId, ...(input.organizationId ? { invoice: { organizationId: input.organizationId } } : {}) },
    include: { invoice: true },
  });
  if (!payment) throw notFoundError('Payment');
  if (payment.refundedAmount >= payment.paidAmount) {
    throw new DomainError('PAYMENT_REFUNDED', 'A refunded payment cannot get a receipt', 409);
  }

  const verifyToken = generateVerifyToken();
  const { organizationId, userId } = payment.invoice;
  const { timeZone } = await getDocumentDefaults(db, organizationId);

  const receipt = await db.$transaction(async (tx) => {
    const created = await tx.receipt.create({
      data: {
        paymentId: input.paymentId,
        organizationId,
        receiptNo: await nextDocumentNumber(tx, {
          scope: numberingScope({ organizationId, userId }),
          kind: 'receipt',
          date: new Date(),
          timeZone,
        }),
        verifyToken,
        positionPreset: input.positionPreset,
        stampCompanySealEnabled: input.stampCompanySealEnabled ?? false,
        stampPaidEnabled: input.stampPaidEnabled ?? true,
        signatureEnabled: input.signatureEnabled ?? false,
      },
    });
    await tx.receiptAuditLog.create({
      data: {
        receiptId: created.id,
        action: 'CREATE',
        actor: input.actor || 'system',
        meta: { positionPreset: input.positionPreset },
      },
    });
    return created;
  });

  return { receipt, receiptNo: receipt.receiptNo, verifyToken };
}

export async function getReceipt(db: DbTx, id: string, organizationId?: string | null) {
  const query = {
    include: {
      payment: {
        include: { invoice: { include: documentRelations } },
      },
    },
  } as const;

  if (organizationId) {
    return db.receipt.findFirst({
      where: {
        id,
        payment: { invoice: { organizationId } },
      },
      ...query,
    });
  }

  return db.receipt.findUnique({ where: { id }, ...query });
}

export function generateVerifyToken(): string {
  const random = randomBytes(32);
  return createHash('sha256').update(random).digest('hex');
}

export async function logAudit(
  db: DbTx,
  receiptId: string,
  action: string,
  actor: string,
  meta?: unknown
) {
  await db.receiptAuditLog.create({
    data: {
      receiptId,
      action,
      actor,
      meta: meta ? JSON.parse(JSON.stringify(meta)) : null,
    },
  });
}
