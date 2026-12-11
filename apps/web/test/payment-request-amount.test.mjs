import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatRequestedAmount,
  normalizePaymentRequestAmount,
} from "../src/app/(merchant)/payment-requests/payment-request-display.ts";

test("payment request amounts are normalized as exact decimal strings", () => {
  for (const [input, expected] of [
    [" 125.5 ", "125.50"],
    ["1000", "1000.00"],
    ["0.01", "0.01"],
    ["999999999999.99", "999999999999.99"],
  ]) {
    assert.equal(normalizePaymentRequestAmount(input), expected, input);
  }
});

test("invalid payment request amounts are rejected", () => {
  for (const input of ["", "0.00", "-1", "1.001", "1e2", "1,000", "01", "1000000000000"]) {
    assert.equal(normalizePaymentRequestAmount(input), null, input);
  }
});

test("USDC payment request amounts preserve up to six decimals", () => {
  assert.equal(normalizePaymentRequestAmount("2.980001", 6), "2.980001");
  assert.equal(normalizePaymentRequestAmount("2.9800001", 6), null);
});

test("display adds grouping and minimum decimals while preserving precision", () => {
  assert.equal(formatRequestedAmount("1000"), "1,000.00");
  assert.equal(formatRequestedAmount("125.5"), "125.50");
  assert.equal(formatRequestedAmount("999999999999.123456"), "999,999,999,999.123456");
});
