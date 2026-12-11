import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { verifySepoliaUsdcTransfer } from "../src/sepolia-usdc.ts";

const [txHash, recipient, amount, extra] = process.argv.slice(2);
const rpcUrl = process.env.SEPOLIA_RPC_URL;

if (!txHash || !recipient || !amount || extra !== undefined) {
  console.error("Usage: pnpm --filter @flowpay/api verify:sepolia-usdc <txHash> <recipient> <amount>");
  process.exitCode = 1;
} else if (!rpcUrl || !/^https?:\/\//.test(rpcUrl)) {
  console.error("Set SEPOLIA_RPC_URL to an Ethereum Sepolia HTTP RPC endpoint.");
  process.exitCode = 1;
} else {
  try {
    const client = createPublicClient({ chain: sepolia, transport: http(rpcUrl, { timeout: 8_000, retryCount: 1 }) });
    const outcome = await verifySepoliaUsdcTransfer(client, { txHash, recipient, amount });
    console.log(JSON.stringify(outcome, null, 2));
    if (outcome.status !== "matched") process.exitCode = 1;
  } catch {
    console.error("Could not read Sepolia. Check the RPC endpoint and try again.");
    process.exitCode = 1;
  }
}
