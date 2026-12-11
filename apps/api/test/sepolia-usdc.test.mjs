import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeAbiParameters, encodeEventTopics, erc20Abi, TransactionReceiptNotFoundError, zeroAddress } from "viem";
import { sepolia } from "viem/chains";
import { verifySepoliaUsdcTransfer } from "../src/sepolia-usdc.ts";

const contract = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
const txHash = "0x" + "a".repeat(64);
const blockHash = "0x" + "b".repeat(64);
const sender = "0x" + "1".repeat(40);
const recipient = "0x" + "2".repeat(40);
const anotherRecipient = "0x" + "3".repeat(40);
const expected = { txHash, recipient, amount: "1.250001" };

function transferLog({ address = contract, from = sender, to = recipient, value = 1_250_001n, logIndex = 3 } = {}) {
  return {
    address,
    topics: encodeEventTopics({ abi: erc20Abi, eventName: "Transfer", args: { from, to } }),
    data: encodeAbiParameters([{ type: "uint256" }], [value]),
    logIndex,
  };
}

function client({ chainId = sepolia.id, status = "success", logs = [transferLog()], hasReceipt = true } = {}) {
  return {
    async getChainId() { return chainId; },
    async getTransactionReceipt({ hash }) {
      assert.equal(hash, txHash);
      if (!hasReceipt) throw new TransactionReceiptNotFoundError({ hash });
      return { status, logs, transactionHash: txHash, blockHash, blockNumber: 123n };
    },
  };
}

test("extracts the exact recipient and amount from the official USDC log", async () => {
  assert.deepEqual(await verifySepoliaUsdcTransfer(client(), expected), {
    status: "matched", chainId: sepolia.id, tokenContract: contract, txHash, blockHash, blockNumber: "123",
    logIndex: 3, sender, recipient, amount: "1.250001",
  });
});

test("rejects a different recipient or amount and avoids rounding excess precision", async () => {
  for (const conditions of [{ recipient: anotherRecipient }, { amount: "1.25" }]) {
    assert.equal((await verifySepoliaUsdcTransfer(client(), { ...expected, ...conditions })).status, "no-matching-transfer");
  }
  assert.equal((await verifySepoliaUsdcTransfer(client(), { ...expected, amount: "1.2500011" })).status, "invalid-input");
});

test("rejects other token contracts and newly minted USDC", async () => {
  const logs = [transferLog({ address: anotherRecipient }), transferLog({ from: zeroAddress })];
  assert.equal((await verifySepoliaUsdcTransfer(client({ logs }), expected)).status, "no-matching-transfer");
});

test("does not confirm a wrong network, reverted transaction, or missing receipt", async () => {
  for (const [params, outcome] of [
    [{ chainId: 1 }, "wrong-network"],
    [{ status: "reverted" }, "reverted"],
    [{ hasReceipt: false }, "receipt-unavailable"],
  ]) {
    assert.equal((await verifySepoliaUsdcTransfer(client(params), expected)).status, outcome);
  }
});

test("leaves multiple equally matching logs unresolved", async () => {
  const logs = [transferLog(), transferLog({ logIndex: 4 })];
  assert.equal((await verifySepoliaUsdcTransfer(client({ logs }), expected)).status, "ambiguous-transfer");
});
