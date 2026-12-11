import { demoBank } from "./bank-transfers.ts";
import { prisma } from "./db.ts";
import type { Prisma } from "./generated/prisma/client.ts";
import { sepoliaUsdc } from "./sepolia-usdc.ts";

export function merchantActivityScope(companyId: string, userId: string) {
  return {
    companyId,
    company: { status: "ACTIVE" as const, members: { some: { userId, revokedAt: null } } },
  };
}

type ActivityScope = ReturnType<typeof merchantActivityScope>;
type ActivityDates = { gte?: Date; lt?: Date };

export async function canReadMerchantActivity({ companyId, company }: ActivityScope) {
  return Boolean(await prisma.company.findUnique({ where: { id: companyId, ...company }, select: { id: true } }));
}

function parseDate(value: unknown) {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const midnight = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== value) return null;
  // The dates on the page represent calendar days in UTC+8.
  return new Date(midnight.getTime() - 8 * 60 * 60 * 1000);
}

export function parseActivityDates(from: unknown, to: unknown): ActivityDates | null {
  const start = parseDate(from);
  const end = parseDate(to);
  if (start === null || end === null || (start && end && start > end)) return null;
  return {
    ...(start ? { gte: start } : {}),
    ...(end ? { lt: new Date(end.getTime() + 24 * 60 * 60 * 1000) } : {}),
  };
}

const confirmedReceiptSelect = {
  id: true, paymentRequestId: true, amount: true, currency: true, confirmedAt: true, provider: true,
  settlement: { select: { currency: true, netAmount: true } },
} satisfies Prisma.PaymentSelect;
type ConfirmedReceipt = Prisma.PaymentGetPayload<{ select: typeof confirmedReceiptSelect }>;

function serializeReceipt(receipt: ConfirmedReceipt) {
  const { amount, confirmedAt, settlement, ...payment } = receipt;
  if (amount === null || confirmedAt === null) throw new Error("Confirmed receipt is incomplete");
  return {
    ...payment,
    amount: amount.toFixed(),
    confirmedAt: confirmedAt.toISOString(),
    settlement: settlement ? { currency: settlement.currency, netAmount: settlement.netAmount.toFixed() } : null,
  };
}

function confirmedPayments(scope: ActivityScope, dates: ActivityDates = {}): Prisma.PaymentWhereInput {
  return {
    paymentRequest: scope,
    OR: [{ provider: demoBank, currency: "USD" }, { provider: sepoliaUsdc, currency: "USDC" }],
    status: "CONFIRMED",
    confirmedAt: { not: null, ...dates },
  };
}

function readReceipts(where: Prisma.PaymentWhereInput, take: number, skip = 0) {
  return prisma.payment.findMany({
    where,
    orderBy: [{ confirmedAt: "desc" }, { id: "desc" }],
    take,
    skip,
    select: confirmedReceiptSelect,
  });
}

export async function readMerchantDashboard(scope: ActivityScope) {
  const confirmed = confirmedPayments(scope);
  const pending = { provider: demoBank, currency: "USD", status: "PENDING" } satisfies Prisma.PaymentWhereInput;
  const [bankReceipts, sepoliaReceipts, usdSettlements, pendingRequestCount, pendingTransfers, recentPayments] = await prisma.$transaction([
    prisma.payment.aggregate({
      where: { ...confirmed, provider: demoBank }, _sum: { amount: true }, _count: { _all: true },
    }),
    prisma.payment.aggregate({
      where: { ...confirmed, provider: sepoliaUsdc },
      _sum: { amount: true }, _count: { _all: true },
    }),
    prisma.settlement.aggregate({
      where: { currency: "USD", payment: { ...confirmed, provider: sepoliaUsdc } },
      _sum: { netAmount: true }, _count: { _all: true },
    }),
    prisma.paymentRequest.count({ where: { ...scope, payments: { some: pending } } }),
    prisma.payment.findMany({
      where: { ...pending, paymentRequest: scope },
      orderBy: [{ reportedAt: "desc" }, { id: "desc" }],
      take: 5,
      select: { id: true, reportedAt: true, paymentRequest: { select: { id: true, requestedAmount: true } } },
    }),
    readReceipts(confirmed, 5),
  ], { isolationLevel: "RepeatableRead" });

  return {
    confirmedAmount: bankReceipts._sum.amount?.toFixed() ?? "0",
    confirmedPaymentCount: bankReceipts._count._all,
    confirmedUsdcAmount: sepoliaReceipts._sum.amount?.toFixed() ?? "0",
    confirmedUsdcCount: sepoliaReceipts._count._all,
    demoUsdNetAmount: usdSettlements._sum.netAmount?.toFixed() ?? "0",
    demoUsdSettlementCount: usdSettlements._count._all,
    pendingRequestCount,
    recentPayments: recentPayments.map(serializeReceipt),
    pendingTransfers: pendingTransfers.map(({ id, reportedAt, paymentRequest }) => ({
      id, reportedAt, paymentRequestId: paymentRequest.id, requestedAmount: paymentRequest.requestedAmount.toFixed(),
    })),
  };
}

export const maxActivityPage = 10_000;

export async function readMerchantTransactions(scope: ActivityScope, dates: ActivityDates, page: number) {
  const pageSize = 20;
  const rows = await readReceipts(confirmedPayments(scope, dates), pageSize + 1, (page - 1) * pageSize);
  return {
    transactions: rows.slice(0, pageSize).map(serializeReceipt),
    pagination: { page, pageSize, hasNextPage: page < maxActivityPage && rows.length > pageSize },
  };
}

function csvCell(value: string) {
  const safe = /^[\t\r\n]|^\s*[=+@-]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export async function exportMerchantTransactions(scope: ActivityScope, dates: ActivityDates) {
  const maxExportRows = 5_000;
  const rows = await readReceipts(confirmedPayments(scope, dates), maxExportRows + 1);
  if (rows.length > maxExportRows) return null;

  const heading = ["付款记录编号", "收款请求编号", "确认到账时间 (UTC)", "到账币种", "到账金额", "类型", "模拟结算币种", "模拟净结算额"];
  const values = rows.map((record) => {
    const { id, paymentRequestId, amount, currency, confirmedAt, provider, settlement } = serializeReceipt(record);
    const label = provider === sepoliaUsdc ? "Sepolia 测试网到账" : "模拟银行到账";
    return [id, paymentRequestId, confirmedAt, currency, amount, label, settlement?.currency ?? "", settlement?.netAmount ?? ""];
  });
  return `\uFEFF${[heading, ...values].map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
