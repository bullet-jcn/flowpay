import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { concatHex, encodeAbiParameters, encodeEventTopics, encodeFunctionData, erc20Abi, toHex } from "viem";

const require = createRequire(import.meta.url);
const prismaPackage = require.resolve("prisma/package.json");
const prismaCli = resolve(dirname(prismaPackage), require(prismaPackage).bin.prisma);

async function expectJson(request, status) {
  const response = await request;
  assert.equal(response.status, status, `${response.url} returned HTTP ${response.status}`);
  return response.json();
}

test("payment requests use real sessions and PostgreSQL", { timeout: 60_000 }, async (t) => {
  assert.ok(process.env.FLOWPAY_TEST_DATABASE_URL, "Set FLOWPAY_TEST_DATABASE_URL to the dedicated flowpay_test database");
  const testDatabase = new URL(process.env.FLOWPAY_TEST_DATABASE_URL);
  assert.equal(testDatabase.pathname, "/flowpay_test", "Use the dedicated flowpay_test database");
  assert.equal(testDatabase.searchParams.get("schema") ?? "public", "public", "Use the public schema in flowpay_test");

  process.env.DATABASE_URL = testDatabase.href;
  process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
  const { prisma } = await import("../src/db.ts");
  const server = createServer();
  let sepoliaReceipt = null;
  let sepoliaTransaction = null;
  let sepoliaTimestamp = "0x0";
  let sepoliaChainId = "0xaa36a7";
  const blockHash = "0x" + "a".repeat(64);
  const rpc = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const { id, method } = JSON.parse(Buffer.concat(chunks).toString());
    const results = {
      eth_chainId: sepoliaChainId,
      eth_getTransactionReceipt: sepoliaReceipt,
      eth_getTransactionByHash: sepoliaTransaction,
      eth_getBlockByNumber: { number: "0x1", hash: blockHash, timestamp: sepoliaTimestamp, transactions: [] },
      eth_blockNumber: "0x2",
    };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ jsonrpc: "2.0", id, result: results[method] }));
  });
  const fixture = randomUUID();
  const companyA = `test-a-${fixture}`;
  const companyB = `test-b-${fixture}`;
  const activityCompany = `test-activity-${fixture}`;
  const emails = [`owner-${fixture}@example.test`, `finance-${fixture}@example.test`];
  let fixturesStarted = false;

  t.after(async () => {
    try {
      if (server.listening) await new Promise((close) => server.close(close));
      if (rpc.listening) await new Promise((close) => rpc.close(close));
      if (fixturesStarted) {
        const companyIds = { in: [companyA, companyB, activityCompany] };
        await prisma.$transaction([
          prisma.settlement.deleteMany({ where: { payment: { paymentRequest: { companyId: companyIds } } } }),
          prisma.payment.deleteMany({ where: { paymentRequest: { companyId: companyIds } } }),
          prisma.paymentRequest.deleteMany({ where: { companyId: companyIds } }),
          prisma.companyMember.deleteMany({ where: { companyId: companyIds } }),
          prisma.company.deleteMany({ where: { id: companyIds } }),
          prisma.user.deleteMany({ where: { email: { in: emails } } }),
        ]);
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  // Confirm the actual connection before applying migrations or inserting fixtures.
  const [connection] = await prisma.$queryRaw`SELECT current_database() AS database, current_schema() AS schema`;
  assert.deepEqual(connection, { database: "flowpay_test", schema: "public" });
  execFileSync(process.execPath, [prismaCli, "migrate", "deploy"], { stdio: "inherit", timeout: 30_000 });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  process.env.BETTER_AUTH_URL = origin;
  rpc.listen(0, "127.0.0.1");
  await once(rpc, "listening");
  process.env.SEPOLIA_RPC_URL = `http://127.0.0.1:${rpc.address().port}`;
  const { app } = await import("../src/app.ts");
  server.on("request", app);

  function request(path, { cookie, body, headers } = {}) {
    return fetch(`${origin}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json", Origin: origin }),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(5_000),
    });
  }

  async function registerAndSignIn(email, name) {
    const password = randomBytes(24).toString("hex");
    await expectJson(request("/api/auth/sign-up/email", { body: { email, name, password } }), 200);
    const response = await request("/api/auth/sign-in/email", { body: { email, password } });
    assert.equal(response.status, 200);
    const { user } = await response.json();
    const cookie = response.headers.getSetCookie().map((header) => header.split(";", 1)[0]).join("; ");
    assert.ok(cookie, "Sign-in must issue a session cookie");
    return { id: user.id, cookie };
  }

  fixturesStarted = true;
  const owner = await registerAndSignIn(emails[0], "Owner");
  const finance = await registerAndSignIn(emails[1], "Finance");
  await prisma.company.createMany({ data: [{ id: companyA, name: "Test A" }, { id: companyB, name: "Test B" }] });
  await prisma.companyMember.createMany({ data: [
    { companyId: companyA, userId: owner.id, role: "OWNER" },
    { companyId: companyB, userId: owner.id, role: "FINANCE" },
    { companyId: companyB, userId: finance.id, role: "FINANCE" },
  ] });

  const requestsA = `/api/v1/companies/${companyA}/payment-requests`;
  const requestsB = `/api/v1/companies/${companyB}/payment-requests`;
  const validRequest = { requestedAmount: "125.50", paymentCurrency: "USD", settlementCurrency: "USDC" };
  function createPaymentRequest({ key = randomUUID(), body = validRequest, cookie = owner.cookie } = {}) {
    return request(requestsA, { cookie, body, headers: key === null ? {} : { "Idempotency-Key": key } });
  }

  await t.test("login carries company context and anonymous requests receive 401", async () => {
    const identity = await expectJson(request("/api/v1/me", { cookie: finance.cookie }), 200);
    assert.equal(identity.user.id, finance.id);
    assert.deepEqual(identity.companies, [{ id: companyB, name: "Test B", role: "FINANCE" }]);
    assert.deepEqual(await expectJson(request(requestsA), 401), { code: "UNAUTHENTICATED" });
    assert.deepEqual(await expectJson(createPaymentRequest({ cookie: null }), 401), { code: "UNAUTHENTICATED" });
  });

  await t.test("creation persists and a separate request can read the list and detail", async () => {
    const { id } = await expectJson(createPaymentRequest(), 201);
    assert.ok(id);
    const stored = await prisma.paymentRequest.findUniqueOrThrow({ where: { id } });
    assert.equal(stored.requestedAmount.toFixed(2), "125.50");
    assert.equal(stored.createdById, owner.id);
    assert.equal(stored.companyId, companyA);
    assert.equal(stored.status, "OPEN");

    const { paymentRequest } = await expectJson(request(`${requestsA}/${id}`, { cookie: owner.cookie }), 200);
    assert.equal(paymentRequest.id, id);
    assert.equal(paymentRequest.requestedAmount, "125.5");
    assert.equal(paymentRequest.paymentCurrency, "USD");
    assert.equal(paymentRequest.settlementCurrency, "USDC");
    const list = await expectJson(request(requestsA, { cookie: owner.cookie }), 200);
    assert.deepEqual(list.paymentRequests.map((item) => item.id), [id]);
  });

  await t.test("concurrent retries use one record and conflicting content receives 409", async () => {
    const key = randomUUID();
    const responses = await Promise.all(Array.from({ length: 4 }, () => expectJson(createPaymentRequest({ key }), 201)));
    const [first] = responses;
    assert.ok(first.id);
    assert.deepEqual(responses, Array(4).fill(first));
    assert.equal(await prisma.paymentRequest.count({ where: { companyId: companyA, idempotencyKey: key } }), 1);

    const changedBody = { ...validRequest, requestedAmount: "126.00" };
    assert.deepEqual(await expectJson(createPaymentRequest({ key, body: changedBody }), 409), { code: "IDEMPOTENCY_KEY_CONFLICT" });
  });

  await t.test("invalid writes leave no records", async () => {
    const before = await prisma.paymentRequest.count({ where: { companyId: companyA } });
    for (const invalidAmount of ["0.00", "1.001", 125.5]) {
      const body = { ...validRequest, requestedAmount: invalidAmount };
      assert.deepEqual(await expectJson(createPaymentRequest({ body }), 400), { code: "INVALID_AMOUNT" });
    }
    assert.deepEqual(await expectJson(createPaymentRequest({ key: null }), 400), { code: "INVALID_IDEMPOTENCY_KEY" });
    assert.equal(await prisma.paymentRequest.count({ where: { companyId: companyA } }), before);
  });

  await t.test("USDC checkouts sharing an address and amount only confirm their own transactions", async () => {
    const recipient = "0x" + "1".repeat(40);
    const txHash = "0x" + "b".repeat(64);
    const body = { requestedAmount: "2.98", paymentCurrency: "USDC", settlementCurrency: "USD", sepoliaRecipient: recipient };
    assert.deepEqual(await expectJson(createPaymentRequest({ body: { ...body, sepoliaRecipient: "invalid" } }), 400),
      { code: "INVALID_SEPOLIA_RECIPIENT" });
    const key = randomUUID();
    const { id } = await expectJson(createPaymentRequest({ body, key }), 201);
    assert.deepEqual(await expectJson(createPaymentRequest({ body, key }), 201), { id });
    const second = await expectJson(createPaymentRequest({ body }), 201);
    assert.notEqual(second.id, id);
    const legacy = await prisma.paymentRequest.create({
      data: { ...body, companyId: companyA, createdById: owner.id },
    });
    await expectJson(request(`${requestsA}/${id}`, { cookie: finance.cookie }), 404);

    const { paymentRequest } = await expectJson(request(`${requestsA}/${id}`, { cookie: owner.cookie }), 200);
    const path = `/api/v1/public${paymentRequest.publicPaymentPath}`;
    const publicRequest = (await expectJson(request(path), 200)).paymentRequest;
    const { paymentRequest: secondRequest } = await expectJson(request(`${requestsA}/${second.id}`, { cookie: owner.cookie }), 200);
    const secondPath = `/api/v1/public${secondRequest.publicPaymentPath}`;
    const secondCheckout = (await expectJson(request(secondPath), 200)).paymentRequest;
    const legacyPath = `/api/v1/public/pay/${legacy.publicToken}`;
    assert.equal(publicRequest.merchantName, "Test A");
    assert.equal(publicRequest.recipient, recipient);
    assert.equal(secondCheckout.recipient, recipient);
    assert.match(publicRequest.transferDataSuffix, /^0x[0-9a-f]{32}$/);
    assert.match(secondCheckout.transferDataSuffix, /^0x[0-9a-f]{32}$/);
    assert.notEqual(publicRequest.transferDataSuffix, secondCheckout.transferDataSuffix);
    assert.equal((await expectJson(request(legacyPath), 200)).paymentRequest.transferDataSuffix, "0x");
    assert.equal(publicRequest.confirmedTxHash, null);
    assert.deepEqual(publicRequest.settlementQuote, {
      currency: "USD", exchangeRate: "1", feePercent: "0.5", grossAmount: "2.98", feeAmount: "0.01", netAmount: "2.97",
    });
    await expectJson(request(`${path}/report-transfer`, { body: {} }), 404);
    const submit = (checkoutPath = path, hash = txHash) => request(`${checkoutPath}/verify-usdc`, { body: { txHash: hash } });
    const malformed = await fetch(`${origin}${path}/verify-usdc`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{", signal: AbortSignal.timeout(5_000),
    });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.headers.get("cache-control"), "no-store");
    const requestId = malformed.headers.get("x-request-id");
    assert.match(requestId, /^[\da-f-]{36}$/);
    assert.deepEqual(await malformed.json(), { code: "INVALID_REQUEST", requestId });
    const oversized = await request(`${path}/verify-usdc`, { body: { txHash: "0".repeat(1_200) } });
    assert.equal(oversized.status, 413);
    assert.equal((await oversized.json()).code, "PAYLOAD_TOO_LARGE");
    sepoliaChainId = "0x1";
    assert.deepEqual(await expectJson(submit(), 503), { code: "SEPOLIA_UNAVAILABLE" });
    sepoliaChainId = "0xaa36a7";
    assert.deepEqual(await expectJson(submit(), 202), { status: "PENDING" });
    assert.equal(await prisma.settlement.count({ where: { payment: { paymentRequestId: id } } }), 0);

    const sender = "0x" + "2".repeat(40);
    const log = {
      address: publicRequest.tokenContract,
      data: encodeAbiParameters([{ type: "uint256" }], [2_980_000n]),
      topics: encodeEventTopics({
        abi: erc20Abi, eventName: "Transfer", args: { from: sender, to: recipient },
      }),
      logIndex: "0x0", blockNumber: "0x1", blockHash, transactionHash: txHash, transactionIndex: "0x0", removed: false,
    };
    const transferData = encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [recipient, 2_980_000n] });
    function mockMinedTransfer(hash, suffix) {
      sepoliaReceipt = { transactionHash: hash, status: "0x1", logs: [{ ...log, transactionHash: hash }], blockHash, blockNumber: "0x1" };
      sepoliaTransaction = {
        hash, to: publicRequest.tokenContract, from: sender, blockHash, blockNumber: "0x1",
        input: concatHex([transferData, suffix]), type: "0x2", value: "0x0",
      };
    }
    mockMinedTransfer(txHash, publicRequest.transferDataSuffix);
    assert.deepEqual(await expectJson(submit(), 422), { code: "SEPOLIA_TRANSFER_OUTSIDE_PAYMENT_WINDOW" });
    const latestCreatedAt = Math.max(Date.parse(paymentRequest.createdAt), Date.parse(secondRequest.createdAt), +legacy.createdAt);
    sepoliaTimestamp = toHex(Math.ceil(latestCreatedAt / 1000) + 1);
    const mismatch = { code: "SEPOLIA_ORDER_REFERENCE_MISMATCH" };
    assert.deepEqual(await expectJson(submit(secondPath), 422), mismatch);
    assert.deepEqual(await expectJson(submit(legacyPath), 422), mismatch);

    const confirmed = { status: "CONFIRMED", txHash };
    const responses = await Promise.all([expectJson(submit(), 200), expectJson(submit(), 200)]);
    assert.deepEqual(responses, [confirmed, confirmed]);
    assert.equal((await expectJson(request(path), 200)).paymentRequest.confirmedTxHash, txHash);
    const payment = await prisma.payment.findMany({ where: { paymentRequestId: id } });
    assert.equal(payment.length, 1);
    assert.equal(payment[0].amount.toFixed(), "2.98");
    assert.equal(payment[0].confirmedById, null);
    const settlements = await prisma.settlement.findMany({ where: { paymentId: payment[0].id } });
    assert.equal(settlements.length, 1);
    assert.equal(settlements[0].netAmount.toFixed(2), "2.97");
    assert.equal(settlements[0].settledAt.toISOString(), payment[0].confirmedAt.toISOString());
    const refreshed = (await expectJson(request(`${requestsA}/${id}`, { cookie: owner.cookie }), 200)).paymentRequest;
    assert.deepEqual(refreshed.demoUsdSettlement, { ...publicRequest.settlementQuote, settledAt: settlements[0].settledAt.toISOString() });

    const legacyHash = "0x" + "c".repeat(64);
    mockMinedTransfer(legacyHash, "0x");
    assert.deepEqual(await expectJson(submit(secondPath, legacyHash), 422), mismatch);
    assert.deepEqual(await expectJson(submit(legacyPath, legacyHash), 200), { status: "CONFIRMED", txHash: legacyHash });

    const secondHash = "0x" + "d".repeat(64);
    mockMinedTransfer(secondHash, secondCheckout.transferDataSuffix);
    assert.deepEqual(await expectJson(submit(secondPath, secondHash), 200), { status: "CONFIRMED", txHash: secondHash });
    assert.equal((await expectJson(request(secondPath), 200)).paymentRequest.confirmedTxHash, secondHash);
  });

  await t.test("reported bank transfers become confirmed only after a merchant reviews the received amount", async () => {
    const { id } = await expectJson(createPaymentRequest({ body: { ...validRequest, requestedAmount: "100.00" } }), 201);
    const detailPath = `${requestsA}/${id}`;
    const ownerSession = { cookie: owner.cookie };
    const readDetail = async () => (await expectJson(request(detailPath, ownerSession), 200)).paymentRequest;

    const initial = await readDetail();
    const publicPath = `/api/v1/public${initial.publicPaymentPath}`;
    const readPublic = async () => (await expectJson(request(publicPath), 200)).paymentRequest;
    const report = async () => (await expectJson(request(`${publicPath}/report-transfer`, { body: { amount: "100" } }), 200)).paymentRequest;

    assert.match(initial.transferReference, /^FP-[A-F0-9]{32}$/);
    const open = await readPublic();
    assert.equal(open.transferReference, initial.transferReference);
    assert.deepEqual(Object.keys(open).sort(), ["expiresAt", "paymentCurrency", "paymentProgress", "requestedAmount", "transferReference"]);
    assert.deepEqual(open.paymentProgress, { status: "UNPAID", confirmedAmount: "0", remainingAmount: "100", hasPendingTransfer: false });

    const reports = await Promise.all([report(), report()]);
    assert.deepEqual(reports[0].paymentProgress, { ...open.paymentProgress, hasPendingTransfer: true });
    assert.deepEqual(reports[1], reports[0]);
    const reported = await readDetail();
    assert.equal(reported.payments.length, 1);
    assert.equal(reported.payments[0].amount, null);
    const list = await expectJson(request(requestsA, ownerSession), 200);
    assert.equal(list.paymentRequests.find((item) => item.id === id).hasPendingTransfer, true);

    const firstConfirmationPath = `${detailPath}/payments/${reported.payments[0].id}/confirm`;
    await expectJson(request(firstConfirmationPath, { body: { amount: "100" } }), 401);
    await expectJson(request(firstConfirmationPath, { body: { amount: "100" }, cookie: finance.cookie }), 404);
    await expectJson(request(firstConfirmationPath, { ...ownerSession, body: { amount: "60.00" } }), 200);
    await expectJson(request(firstConfirmationPath, { ...ownerSession, body: { amount: "60.00" } }), 409);
    assert.deepEqual((await readPublic()).paymentProgress, { status: "PARTIAL", confirmedAmount: "60", remainingAmount: "40", hasPendingTransfer: false });

    await report();
    const pending = (await readDetail()).payments.find((payment) => payment.status === "PENDING");
    await expectJson(request(`${detailPath}/payments/${pending.id}/confirm`, { ...ownerSession, body: { amount: "40.00" } }), 200);
    const completed = await report();
    assert.deepEqual(completed.paymentProgress, { status: "FULLY_PAID", confirmedAmount: "100", remainingAmount: "0", hasPendingTransfer: false });
    const finalDetail = await readDetail();
    assert.equal(finalDetail.status, "OPEN");
    assert.equal(finalDetail.payments.length, 2);
  });

  await t.test("pagination uses stable ordering and filters by request status", async () => {
    const ids = Array.from({ length: 21 }, (_, index) => `${fixture}-${String(index).padStart(2, "0")}`);
    const createdAt = new Date("2026-01-01T00:00:00Z");
    await prisma.paymentRequest.createMany({ data: ids.map((id, index) => ({
      ...validRequest, id, createdAt, companyId: companyB, createdById: finance.id,
      status: index === 20 ? "CLOSED" : "OPEN",
    })) });
    const options = { cookie: owner.cookie };
    const first = await expectJson(request(`${requestsB}?sort=oldest`, options), 200);
    const second = await expectJson(request(`${requestsB}?sort=oldest&page=2`, options), 200);
    const closed = await expectJson(request(`${requestsB}?status=CLOSED`, options), 200);
    assert.deepEqual(first.paymentRequests.map((item) => item.id), ids.slice(0, 20));
    assert.deepEqual(second.paymentRequests.map((item) => item.id), ids.slice(20));
    assert.equal(first.pagination.hasNextPage, true);
    assert.equal(second.pagination.hasNextPage, false);
    assert.deepEqual(closed.paymentRequests.map((item) => item.id), ids.slice(20));
  });

  await t.test("merchant activity keeps USD bank receipts, USDC and USD settlement separate", async () => {
    await prisma.company.create({ data: { id: activityCompany, name: "Test Activity" } });
    await prisma.companyMember.create({ data: { companyId: activityCompany, userId: owner.id, role: "OWNER" } });
    const base = `/api/v1/companies/${activityCompany}`;
    const options = { cookie: owner.cookie };
    const emptyDashboard = await expectJson(request(`${base}/dashboard`, options), 200);
    assert.deepEqual(emptyDashboard, {
      confirmedAmount: "0", confirmedPaymentCount: 0, confirmedUsdcAmount: "0", confirmedUsdcCount: 0,
      demoUsdNetAmount: "0", demoUsdSettlementCount: 0, pendingRequestCount: 0, recentPayments: [], pendingTransfers: [],
    });

    const paymentRequest = await prisma.paymentRequest.create({ data: {
      ...validRequest, requestedAmount: "500", companyId: activityCompany, createdById: owner.id,
    } });
    const receipt = {
      paymentRequestId: paymentRequest.id, provider: "DEMO_BANK", currency: "USD", status: "CONFIRMED", confirmedById: owner.id,
    };
    const sameTime = new Date("2035-06-01T16:00:00.000Z");
    const sameDay = Array.from({ length: 21 }, (_, index) => ({
      ...receipt, id: `${fixture}-activity-${String(index).padStart(2, "0")}`, amount: "10.25", confirmedAt: sameTime,
    }));
    await prisma.payment.createMany({ data: [
      ...sameDay,
      { ...receipt, amount: "50.25", confirmedAt: new Date("2035-06-01T15:59:59.999Z") },
      { ...receipt, amount: "50.25", confirmedAt: new Date("2035-06-02T16:00:00.000Z") },
      { paymentRequestId: paymentRequest.id, provider: "DEMO_BANK", currency: "USD" },
    ] });
    const usdcOrder = await prisma.paymentRequest.create({ data: {
      companyId: activityCompany, createdById: owner.id, requestedAmount: "75.000001",
      paymentCurrency: "USDC", settlementCurrency: "USD",
    } });
    const usdcReceipt = await prisma.payment.create({ data: {
      paymentRequestId: usdcOrder.id, provider: "SEPOLIA_USDC", currency: "USDC",
      amount: "75.000001", status: "CONFIRMED", confirmedAt: new Date("2035-06-02T02:00:00.000Z"),
      sepoliaTxHash: "0x" + randomBytes(32).toString("hex"),
      settlement: { create: {
        currency: "USD", exchangeRate: "1", feeRate: "0.005", grossAmount: "75",
        feeAmount: "0.38", netAmount: "74.62",
      } },
    } });

    const dashboard = await expectJson(request(`${base}/dashboard`, options), 200);
    assert.equal(dashboard.confirmedAmount, "315.75");
    assert.equal(dashboard.confirmedPaymentCount, 23);
    assert.equal(dashboard.confirmedUsdcAmount, "75.000001");
    assert.equal(dashboard.confirmedUsdcCount, 1);
    assert.equal(dashboard.demoUsdNetAmount, "74.62");
    assert.equal(dashboard.demoUsdSettlementCount, 1);
    assert.equal(dashboard.pendingRequestCount, 1);
    assert.equal(dashboard.recentPayments.length, 5);
    assert.equal(dashboard.pendingTransfers[0].paymentRequestId, paymentRequest.id);

    const filter = "?from=2035-06-02&to=2035-06-02";
    const first = await expectJson(request(`${base}/transactions${filter}`, options), 200);
    const second = await expectJson(request(`${base}/transactions${filter}&page=2`, options), 200);
    assert.deepEqual(first.transactions.map((item) => item.id), [usdcReceipt.id, ...sameDay.slice(2).reverse().map((item) => item.id)]);
    assert.deepEqual(first.transactions[0].settlement, { currency: "USD", netAmount: "74.62" });
    assert.deepEqual(second.transactions.map((item) => item.id), [sameDay[1].id, sameDay[0].id]);
    assert.deepEqual(first.pagination, { page: 1, pageSize: 20, hasNextPage: true });
    assert.equal(second.pagination.hasNextPage, false);
    await expectJson(request(`${base}/transactions?from=2035-02-30`, options), 400);
    await expectJson(request(`${base}/transactions?from=2035-06-04&to=2035-06-02`, options), 400);
    await expectJson(request(`${base}/dashboard`), 401);
    for (const path of ["/dashboard", "/transactions", "/transactions/export"]) {
      await expectJson(request(`${base}${path}`, { cookie: finance.cookie }), 403);
    }

    const exportResponse = await request(`${base}/transactions/export${filter}`, options);
    assert.equal(exportResponse.status, 200);
    assert.match(exportResponse.headers.get("content-type"), /text\/csv/);
    assert.match(exportResponse.headers.get("content-disposition"), /attachment/);
    const csv = await exportResponse.text();
    assert.equal(csv.trimEnd().split("\r\n").length, 23);
    assert.match(csv, /"USD","10.25","模拟银行到账"/);
    assert.match(csv, /"USDC","75.000001","Sepolia 测试网到账","USD","74.62"/);
    assert.equal(csv.includes("50.25"), false);
  });

  await t.test("company isolation covers reads, writes and revoked membership", async () => {
    const { id } = await expectJson(createPaymentRequest(), 201);
    const denied = { code: "COMPANY_ACCESS_DENIED" };
    const missing = { code: "PAYMENT_REQUEST_NOT_FOUND" };
    assert.deepEqual(await expectJson(request(requestsA, { cookie: finance.cookie }), 403), denied);
    assert.deepEqual(await expectJson(createPaymentRequest({ cookie: finance.cookie }), 403), denied);
    assert.deepEqual(await expectJson(request(`${requestsA}/${id}`, { cookie: finance.cookie }), 404), missing);
    assert.deepEqual(await expectJson(request(`${requestsB}/${id}`, { cookie: owner.cookie }), 404), missing);

    await prisma.companyMember.update({
      where: { userId_companyId: { userId: owner.id, companyId: companyA } },
      data: { revokedAt: new Date() },
    });
    assert.deepEqual(await expectJson(request(requestsA, { cookie: owner.cookie }), 403), denied);
    assert.deepEqual(await expectJson(createPaymentRequest(), 403), denied);
    assert.deepEqual(await expectJson(request(`${requestsA}/${id}`, { cookie: owner.cookie }), 404), missing);
  });

  await t.test("sign-out invalidates the session cookie", async () => {
    await expectJson(request("/api/auth/sign-out", { cookie: owner.cookie, body: {} }), 200);
    assert.deepEqual(await expectJson(request("/api/v1/me", { cookie: owner.cookie }), 401), { code: "UNAUTHENTICATED" });
  });
});
