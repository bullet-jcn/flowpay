import { prisma } from "./db.ts";
import { Prisma } from "./generated/prisma/client.ts";

export const demoBank = "DEMO_BANK";
const direction = { paymentCurrency: "USD", settlementCurrency: "USDC" };

export function isPositiveUsdAmount(value: unknown): value is string {
  return typeof value === "string" && /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(value) && /[1-9]/.test(value);
}

export function isPaymentToken(token: string) {
  return /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(token);
}

export function formatTransferReference(reference: string) {
  return `FP-${reference.replaceAll("-", "").toUpperCase()}`;
}

type PaymentProgressRow = { status: "PENDING" | "CONFIRMED"; amount: Prisma.Decimal | null };

export function getPaymentProgress(requestedAmount: Prisma.Decimal, payments: PaymentProgressRow[]) {
  let confirmedAmount = new Prisma.Decimal(0);
  let hasPendingTransfer = false;

  for (const payment of payments) {
    if (payment.status === "PENDING") hasPendingTransfer = true;
    if (payment.status === "CONFIRMED" && payment.amount !== null) confirmedAmount = confirmedAmount.add(payment.amount);
  }

  const comparison = confirmedAmount.comparedTo(requestedAmount);
  const status = comparison > 0 ? "OVERPAID" : comparison === 0 ? "FULLY_PAID" : confirmedAmount.isZero() ? "UNPAID" : "PARTIAL";
  return {
    status,
    confirmedAmount: confirmedAmount.toFixed(),
    remainingAmount: comparison < 0 ? requestedAmount.minus(confirmedAmount).toFixed() : "0",
    hasPendingTransfer,
  };
}

function publicTransferWhere(token: string): Prisma.PaymentRequestWhereUniqueInput {
  return {
    publicToken: token,
    status: "OPEN",
    ...direction,
    company: { status: "ACTIVE" },
    OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
  };
}

const publicSelect = {
  id: true,
  requestedAmount: true,
  paymentCurrency: true,
  expiresAt: true,
  bankTransferReference: true,
  payments: { select: { status: true, amount: true } },
} satisfies Prisma.PaymentRequestSelect;

type PublicTransfer = Prisma.PaymentRequestGetPayload<{ select: typeof publicSelect }>;

function publicTransferView(request: PublicTransfer) {
  return {
    requestedAmount: request.requestedAmount.toFixed(),
    paymentCurrency: request.paymentCurrency,
    expiresAt: request.expiresAt,
    transferReference: formatTransferReference(request.bankTransferReference),
    paymentProgress: getPaymentProgress(request.requestedAmount, request.payments),
  };
}

export async function readPublicBankTransfer(token: string) {
  const request = await prisma.paymentRequest.findUnique({ where: publicTransferWhere(token), select: publicSelect });
  return request ? publicTransferView(request) : null;
}

export async function reportBankTransfer(token: string) {
  return prisma.$transaction(async (tx) => {
    // Report and confirmation both lock the parent while changing its payment records.
    await tx.$queryRaw`SELECT id FROM "payment_request" WHERE "publicToken" = ${token}::uuid FOR UPDATE`;
    const request = await tx.paymentRequest.findUnique({ where: publicTransferWhere(token), select: publicSelect });
    if (!request) return null;

    const view = publicTransferView(request);
    if (view.paymentProgress.hasPendingTransfer || view.paymentProgress.remainingAmount === "0") return view;

    await tx.payment.create({ data: { paymentRequestId: request.id, currency: request.paymentCurrency, provider: demoBank } });
    return { ...view, paymentProgress: { ...view.paymentProgress, hasPendingTransfer: true } };
  });
}

export async function confirmBankTransfer({ companyId, requestId, paymentId, userId, amount }: {
  companyId: string;
  requestId: string;
  paymentId: string;
  userId: string;
  amount: string;
}) {
  const permittedRequest = {
    id: requestId,
    companyId,
    ...direction,
    company: {
      status: "ACTIVE",
      members: { some: { userId, revokedAt: null, role: { in: ["OWNER", "FINANCE"] } } },
    },
  } satisfies Prisma.PaymentRequestWhereUniqueInput;

  return prisma.$transaction(async (tx) => {
    const request = await tx.paymentRequest.findUnique({ where: permittedRequest, select: { id: true } });
    if (!request) return "not-found";

    await tx.$queryRaw`SELECT id FROM "payment_request" WHERE id = ${request.id} FOR UPDATE`;
    const updated = await tx.payment.updateMany({
      where: { id: paymentId, status: "PENDING", provider: demoBank, paymentRequest: permittedRequest },
      data: { amount, status: "CONFIRMED", confirmedAt: new Date(), confirmedById: userId },
    });
    return updated.count === 1 ? "confirmed" : "not-pending";
  });
}
