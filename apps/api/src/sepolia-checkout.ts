import { concatHex, createPublicClient, encodeFunctionData, erc20Abi, getAddress, http, isAddress, isAddressEqual, parseUnits, zeroAddress, type Hash, type Hex } from "viem";
import { sepolia } from "viem/chains";
import { formatTransferReference } from "./bank-transfers.ts";
import { prisma } from "./db.ts";
import { demoUsdSettlementSelect, quoteDemoUsdSettlement, serializeDemoUsdQuote } from "./demo-usd-settlement.ts";
import type { Prisma } from "./generated/prisma/client.ts";
import { sepoliaUsdc, usdcContract, usdcDecimals, verifySepoliaUsdcTransfer } from "./sepolia-usdc.ts";

export const sepoliaDirection = { paymentCurrency: "USDC", settlementCurrency: "USD" };
const provider = sepoliaUsdc;
const client = createPublicClient({
  chain: sepolia,
  transport: http(process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com", {
    timeout: 5_000, retryCount: 0,
  }),
});

export function normalizeSepoliaRecipient(value: unknown) {
  if (typeof value !== "string" || !isAddress(value) || isAddressEqual(value, zeroAddress)) return null;
  return getAddress(value);
}

function checkoutWhere(token: string): Prisma.PaymentRequestWhereUniqueInput {
  return { publicToken: token, status: "OPEN", ...sepoliaDirection, company: { status: "ACTIVE" } };
}

const checkoutSelect = {
  id: true, requestedAmount: true, createdAt: true, expiresAt: true, sepoliaRecipient: true,
  bankTransferReference: true, sepoliaRequiresReference: true, company: { select: { name: true } },
  payments: {
    where: { provider, status: "CONFIRMED" },
    select: { sepoliaTxHash: true, settlement: { select: demoUsdSettlementSelect } },
    take: 1,
  },
} satisfies Prisma.PaymentRequestSelect;

function transferDataSuffix(request: { bankTransferReference: string; sepoliaRequiresReference: boolean }): Hex {
  return request.sepoliaRequiresReference ? `0x${request.bankTransferReference.replaceAll("-", "")}` : "0x";
}

export async function readPublicSepoliaCheckout(token: string) {
  const request = await prisma.paymentRequest.findUnique({ where: checkoutWhere(token), select: checkoutSelect });
  const recipient = normalizeSepoliaRecipient(request?.sepoliaRecipient);
  if (!request || !recipient) return null;

  const payment = request.payments[0];
  return {
    paymentCurrency: "USDC" as const,
    requestedAmount: request.requestedAmount.toFixed(),
    merchantName: request.company.name,
    reference: formatTransferReference(request.bankTransferReference),
    recipient,
    tokenContract: usdcContract,
    transferDataSuffix: transferDataSuffix(request),
    expired: request.expiresAt !== null && request.expiresAt.getTime() <= Date.now(),
    confirmedTxHash: payment?.sepoliaTxHash ?? null,
    settlementQuote: serializeDemoUsdQuote(payment?.settlement ?? quoteDemoUsdSettlement(request.requestedAmount)),
  };
}

export async function confirmSepoliaCheckout(token: string, txHash: Hash) {
  const request = await prisma.paymentRequest.findUnique({ where: checkoutWhere(token), select: checkoutSelect });
  const recipient = normalizeSepoliaRecipient(request?.sepoliaRecipient);
  if (!request || !recipient) return { status: 404, body: { code: "PAYMENT_LINK_NOT_FOUND" } };
  const existingHash = request.payments[0]?.sepoliaTxHash;
  if (existingHash) return { status: 200, body: { status: "CONFIRMED", txHash: existingHash } };
  const pending = { status: 202, body: { status: "PENDING" } };

  try {
    const receipt = await verifySepoliaUsdcTransfer(client, { txHash, recipient, amount: request.requestedAmount.toFixed() });
    if (receipt.status === "receipt-unavailable") return pending;
    if (receipt.status === "wrong-network") return { status: 503, body: { code: "SEPOLIA_UNAVAILABLE" } };
    if (receipt.status === "reverted") return { status: 422, body: { code: "SEPOLIA_TRANSACTION_REVERTED" } };
    if (receipt.status !== "matched") return { status: 422, body: { code: "SEPOLIA_TRANSFER_MISMATCH" } };

    // Require a second block and check that the receipt still belongs to the canonical chain.
    const blockNumber = BigInt(receipt.blockNumber);
    const [block, tip, transaction] = await Promise.all([
      client.getBlock({ blockNumber }), client.getBlockNumber(), client.getTransaction({ hash: txHash }),
    ]);
    if (block.hash !== receipt.blockHash || transaction.blockHash !== block.hash || tip <= blockNumber) return pending;
    const paidAt = block.timestamp * 1000n;
    if (paidAt < BigInt(request.createdAt.getTime()) || (request.expiresAt && paidAt >= BigInt(request.expiresAt.getTime()))) {
      return { status: 422, body: { code: "SEPOLIA_TRANSFER_OUTSIDE_PAYMENT_WINDOW" } };
    }

    // Use the public reference in calldata to distinguish orders sharing an address and amount.
    const transferData = encodeFunctionData({
      abi: erc20Abi, functionName: "transfer", args: [recipient, parseUnits(request.requestedAmount.toFixed(), usdcDecimals)],
    });
    const expectedInput = concatHex([transferData, transferDataSuffix(request)]);
    if (!transaction.to || !isAddressEqual(transaction.to, usdcContract) || transaction.input.toLowerCase() !== expectedInput) {
      return { status: 422, body: { code: "SEPOLIA_ORDER_REFERENCE_MISMATCH" } };
    }
  } catch {
    return { status: 503, body: { code: "SEPOLIA_UNAVAILABLE" } };
  }

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "payment_request" WHERE id = ${request.id} FOR UPDATE`;
    const current = await tx.paymentRequest.findUnique({ where: checkoutWhere(token), select: checkoutSelect });
    if (!current) return { status: 404, body: { code: "PAYMENT_LINK_NOT_FOUND" } };
    const confirmed = current.payments[0]?.sepoliaTxHash;
    if (confirmed) return { status: 200, body: { status: "CONFIRMED", txHash: confirmed } };

    const normalizedHash = txHash.toLowerCase();
    const confirmedAt = new Date();
    const [payment] = await tx.payment.createManyAndReturn({
      data: {
        paymentRequestId: request.id, provider, currency: "USDC", status: "CONFIRMED",
        amount: request.requestedAmount, confirmedAt, sepoliaTxHash: normalizedHash,
      },
      skipDuplicates: true,
      select: { id: true },
    });
    if (!payment) return { status: 409, body: { code: "SEPOLIA_TRANSACTION_ALREADY_USED" } };

    await tx.settlement.create({
      data: { ...quoteDemoUsdSettlement(request.requestedAmount), paymentId: payment.id, settledAt: confirmedAt },
    });
    return { status: 200, body: { status: "CONFIRMED", txHash: normalizedHash } };
  });
}
