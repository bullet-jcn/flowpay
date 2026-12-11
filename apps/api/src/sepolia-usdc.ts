import {
  erc20Abi, formatUnits, isAddress, isAddressEqual, isHash, parseEventLogs, parseUnits,
  TransactionReceiptNotFoundError, zeroAddress, type PublicClient,
} from "viem";
import { sepolia } from "viem/chains";

// Official Circle USDC on Ethereum Sepolia.
export const usdcContract = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
export const sepoliaUsdc = "SEPOLIA_USDC";
export const usdcDecimals = 6;

export function isPositiveUsdcAmount(amount: unknown): amount is string {
  return typeof amount === "string" && /^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/.test(amount) && /[1-9]/.test(amount);
}

export async function verifySepoliaUsdcTransfer(
  client: Pick<PublicClient, "getChainId" | "getTransactionReceipt">,
  { txHash, recipient, amount }: { txHash: string; recipient: string; amount: string },
) {
  if (
    !isHash(txHash) ||
    !isAddress(recipient) ||
    isAddressEqual(recipient, zeroAddress) ||
    !isPositiveUsdcAmount(amount)
  ) return { status: "invalid-input" } as const;

  if (await client.getChainId() !== sepolia.id) return { status: "wrong-network" } as const;

  let receipt;
  try {
    receipt = await client.getTransactionReceipt({ hash: txHash });
  } catch (error) {
    if (error instanceof TransactionReceiptNotFoundError) return { status: "receipt-unavailable" } as const;
    throw error;
  }
  if (receipt.status !== "success") return { status: "reverted" } as const;

  const expectedAmount = parseUnits(amount, usdcDecimals);
  // The token event contains the recipient and amount of the actual transfer.
  const transfers = parseEventLogs({
    abi: erc20Abi,
    eventName: "Transfer",
    logs: receipt.logs.filter((log) => isAddressEqual(log.address, usdcContract)),
    strict: true,
  }).filter(({ args }) =>
    !isAddressEqual(args.from, zeroAddress) &&
    isAddressEqual(args.to, recipient) &&
    args.value === expectedAmount,
  );

  if (transfers.length === 0) return { status: "no-matching-transfer" } as const;
  if (transfers.length > 1) return { status: "ambiguous-transfer" } as const;

  const [{ args, logIndex }] = transfers;
  return {
    status: "matched",
    chainId: sepolia.id,
    tokenContract: usdcContract,
    txHash: receipt.transactionHash,
    blockHash: receipt.blockHash,
    blockNumber: receipt.blockNumber.toString(),
    logIndex,
    sender: args.from,
    recipient: args.to,
    amount: formatUnits(args.value, usdcDecimals),
  } as const;
}
