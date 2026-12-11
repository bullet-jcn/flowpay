import { randomUUID } from "node:crypto";
import express, { type ErrorRequestHandler, type Request, type Response } from "express";
import { isHash } from "viem";
import { prisma } from "./db.ts";
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";
import { auth } from "./auth.ts";
import {
  confirmBankTransfer, formatTransferReference, getPaymentProgress, isPaymentToken,
  isPositiveUsdAmount, readPublicBankTransfer, reportBankTransfer,
} from "./bank-transfers.ts";
import {
  canReadMerchantActivity, exportMerchantTransactions, maxActivityPage, merchantActivityScope,
  parseActivityDates, readMerchantDashboard, readMerchantTransactions,
} from "./merchant-activity.ts";
import { confirmSepoliaCheckout, normalizeSepoliaRecipient, readPublicSepoliaCheckout, sepoliaDirection } from "./sepolia-checkout.ts";
import { isPositiveUsdcAmount } from "./sepolia-usdc.ts";
import { demoUsdSettlementSelect, serializeDemoUsdQuote } from "./demo-usd-settlement.ts";

const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  const requestId = randomUUID();
  const startedAt = performance.now();
  res.set("X-Request-Id", requestId);
  res.on("finish", () => {
    if (res.statusCode < 500) return;
    console.error(JSON.stringify({
      event: "http_request_failed", requestId, method: req.method,
      route: req.route?.path ?? "unmatched", status: res.statusCode,
      durationMs: Math.round(performance.now() - startedAt),
    }));
  });
  next();
});

app.all("/api/auth/*splat", toNodeHandler(auth));

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    service: "flowpay-api",
  });
});

app.get("/health/ready", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      status: "ok",
      database: "up",
    });
  } catch {
    res.status(503).json({
      status: "unavailable",
      database: "down",
    });
  }
});

async function requireSession(req: Request, res: Response) {
  res.set("Cache-Control", "private, no-store");

  const { headers, response: session } = await auth.api.getSession({
    headers: fromNodeHeaders(req.headers),
    returnHeaders: true,
  });

  for (const cookie of headers.getSetCookie()) {
    res.append("Set-Cookie", cookie);
  }

  if (!session) {
    res.status(401).json({ code: "UNAUTHENTICATED" });
  }

  return session;
}

app.get("/api/v1/me", async (req, res) => {
  const session = await requireSession(req, res);
  if (!session) return;

  const { id, name, email } = session.user;
  const memberships = await prisma.companyMember.findMany({
    where: {
      userId: id,
      revokedAt: null,
      company: { status: "ACTIVE" },
    },
    select: {
      role: true,
      company: { select: { id: true, name: true } },
    },
  });

  res.json({
    user: { id, name, email },
    companies: memberships.map(({ company, role }) => ({ ...company, role })),
  });
});

app.get("/api/v1/companies/:companyId", async (req, res) => {
  const session = await requireSession(req, res);
  if (!session) return;

  const membership = await prisma.companyMember.findUnique({
    where: {
      userId_companyId: {
        userId: session.user.id,
        companyId: req.params.companyId,
      },
      revokedAt: null,
      company: { status: "ACTIVE" },
    },
    select: {
      role: true,
      company: { select: { id: true, name: true } },
    },
  });

  if (!membership) {
    res.status(403).json({ code: "COMPANY_ACCESS_DENIED" });
    return;
  }

  res.json({ company: { ...membership.company, role: membership.role } });
});

app.get("/api/v1/companies/:companyId/dashboard", async (req, res) => {
  const session = await requireSession(req, res);
  if (!session) return;

  const scope = merchantActivityScope(req.params.companyId, session.user.id);
  if (!await canReadMerchantActivity(scope)) {
    res.status(403).json({ code: "COMPANY_ACCESS_DENIED" });
    return;
  }

  res.json(await readMerchantDashboard(scope));
});

async function merchantTransactionsHandler(req: Request<{ companyId: string }>, res: Response, exportCsv: boolean) {
  const session = await requireSession(req, res);
  if (!session) return;

  const scope = merchantActivityScope(req.params.companyId, session.user.id);
  if (!await canReadMerchantActivity(scope)) {
    res.status(403).json({ code: "COMPANY_ACCESS_DENIED" });
    return;
  }

  const { from, to, page: rawPage = "1" } = req.query;
  const dates = parseActivityDates(from, to);
  const page = exportCsv ? 1 : typeof rawPage === "string" && /^[1-9]\d*$/.test(rawPage) ? Number(rawPage) : NaN;
  if (!dates || !Number.isSafeInteger(page) || page > maxActivityPage) {
    res.status(400).json({ code: "INVALID_TRANSACTION_QUERY" });
    return;
  }

  if (exportCsv) {
    const csv = await exportMerchantTransactions(scope, dates);
    if (csv === null) {
      res.status(422).json({ code: "TRANSACTION_EXPORT_LIMIT_EXCEEDED" });
      return;
    }

    res.set("Content-Disposition", 'attachment; filename="flowpay-demo-receipts.csv"');
    res.type("text/csv").send(csv);
    return;
  }

  res.json(await readMerchantTransactions(scope, dates, page));
}

app.get("/api/v1/companies/:companyId/transactions", (req, res) => merchantTransactionsHandler(req, res, false));
app.get("/api/v1/companies/:companyId/transactions/export", (req, res) => merchantTransactionsHandler(req, res, true));

app.get("/api/v1/companies/:companyId/payment-requests", async (req, res) => {
  const session = await requireSession(req, res);
  if (!session) return;

  const { page: rawPage = "1", status, sort = "newest" } = req.query;
  const maxPage = 10_000;
  const page = typeof rawPage === "string" && /^[1-9]\d*$/.test(rawPage) ? Number(rawPage) : NaN;
  if (
    !Number.isSafeInteger(page) || page > maxPage ||
    (status !== undefined && status !== "OPEN" && status !== "CLOSED") ||
    (sort !== "newest" && sort !== "oldest")
  ) {
    res.status(400).json({ code: "INVALID_PAYMENT_REQUEST_LIST_QUERY" });
    return;
  }

  const { companyId } = req.params;
  const companyAccess = {
    status: "ACTIVE" as const,
    members: { some: { userId: session.user.id, revokedAt: null } },
  };
  const pageSize = 20;
  const direction = sort === "oldest" ? "asc" : "desc";
  const company = await prisma.company.findUnique({
    where: { id: companyId, ...companyAccess },
    select: {
      paymentRequests: {
        where: { ...(status ? { status } : {}), company: companyAccess },
        // 创建时间相同时用唯一 ID 保证排序稳定。多读一条判断有没有下一页。
        orderBy: [{ createdAt: direction }, { id: direction }],
        skip: (page - 1) * pageSize,
        take: pageSize + 1,
        select: {
          id: true,
          requestedAmount: true,
          paymentCurrency: true,
          status: true,
          createdAt: true,
          _count: { select: { payments: { where: { status: "PENDING" } } } },
        },
      },
    },
  });

  if (!company) {
    res.status(403).json({ code: "COMPANY_ACCESS_DENIED" });
    return;
  }

  res.json({
    paymentRequests: company.paymentRequests.slice(0, pageSize).map(({ _count, ...paymentRequest }) => ({
      ...paymentRequest,
      requestedAmount: paymentRequest.requestedAmount.toFixed(),
      hasPendingTransfer: _count.payments > 0,
    })),
    pagination: { page, pageSize, hasNextPage: page < maxPage && company.paymentRequests.length > pageSize },
  });
});

app.post(
  "/api/v1/companies/:companyId/payment-requests",
  express.json(),
  async (req, res, next) => {
    const session = await requireSession(req, res);
    if (!session) return;

    const { companyId } = req.params;
    const membership = await prisma.companyMember.findUnique({
      where: {
        userId_companyId: {
          userId: session.user.id,
          companyId,
        },
        revokedAt: null,
        company: { status: "ACTIVE" },
      },
      select: { role: true },
    });

    if (!membership || (membership.role !== "OWNER" && membership.role !== "FINANCE")) {
      res.status(403).json({ code: "COMPANY_ACCESS_DENIED" });
      return;
    }

    const idempotencyKey = req.get("Idempotency-Key");
    if (!idempotencyKey || !/^[A-Za-z0-9_-]{1,128}$/.test(idempotencyKey)) {
      res.status(400).json({ code: "INVALID_IDEMPOTENCY_KEY" });
      return;
    }

    const body: unknown = req.body;
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      res.status(400).json({ code: "INVALID_REQUEST" });
      return;
    }

    const { requestedAmount, paymentCurrency, settlementCurrency, sepoliaRecipient: rawRecipient } =
      body as Record<string, unknown>;

    const sepoliaCheckout = paymentCurrency === sepoliaDirection.paymentCurrency && settlementCurrency === sepoliaDirection.settlementCurrency;
    if (!sepoliaCheckout && (paymentCurrency !== "USD" || settlementCurrency !== "USDC")) {
      res.status(400).json({ code: "UNSUPPORTED_CURRENCY_PAIR" });
      return;
    }

    const validateAmount = sepoliaCheckout ? isPositiveUsdcAmount : isPositiveUsdAmount;
    if (!validateAmount(requestedAmount)) {
      res.status(400).json({ code: "INVALID_AMOUNT" });
      return;
    }
    const sepoliaRecipient = sepoliaCheckout ? normalizeSepoliaRecipient(rawRecipient) : null;
    if (sepoliaCheckout && !sepoliaRecipient) {
      res.status(400).json({ code: "INVALID_SEPOLIA_RECIPIENT" });
      return;
    }

    try {
      // 由数据库唯一约束裁决并发写入。撞到同一个键时，读取先写入的记录。
      const [created] = await prisma.paymentRequest.createManyAndReturn({
        data: {
          // 公司和创建者取自已校验的 URL 参数和登录会话。
          companyId,
          createdById: session.user.id,
          idempotencyKey,
          requestedAmount,
          paymentCurrency: sepoliaCheckout ? "USDC" : "USD",
          settlementCurrency: sepoliaCheckout ? "USD" : "USDC",
          sepoliaRecipient,
          sepoliaRequiresReference: sepoliaCheckout,
        },
        skipDuplicates: true,
        select: { id: true },
      });

      if (created) {
        res.status(201).json(created);
        return;
      }

      const existing = await prisma.paymentRequest.findUnique({
        where: { companyId_idempotencyKey: { companyId, idempotencyKey } },
        select: {
          id: true,
          createdById: true,
          requestedAmount: true,
          paymentCurrency: true,
          settlementCurrency: true,
          sepoliaRecipient: true,
        },
      });

      if (!existing) {
        throw new Error("Payment request insert was skipped without an idempotency match");
      }

      if (
        existing.createdById !== session.user.id ||
        !existing.requestedAmount.equals(requestedAmount) ||
        existing.paymentCurrency !== paymentCurrency ||
        existing.settlementCurrency !== settlementCurrency ||
        existing.sepoliaRecipient !== sepoliaRecipient
      ) {
        res.status(409).json({ code: "IDEMPOTENCY_KEY_CONFLICT" });
        return;
      }

      res.status(201).json({ id: existing.id });
    } catch (error) {
      next(error);
    }
  },
);

app.get("/api/v1/companies/:companyId/payment-requests/:id", async (req, res) => {
  const session = await requireSession(req, res);
  if (!session) return;

  const { companyId, id } = req.params;
  // 在同一次查询里限定记录归属和有效成员关系。
  const paymentRequest = await prisma.paymentRequest.findUnique({
    where: {
      id,
      companyId,
      company: {
        status: "ACTIVE",
        members: { some: { userId: session.user.id, revokedAt: null } },
      },
    },
    select: {
      id: true,
      publicToken: true,
      bankTransferReference: true,
      sepoliaRecipient: true,
      requestedAmount: true,
      paymentCurrency: true,
      settlementCurrency: true,
      status: true,
      expiresAt: true,
      createdAt: true,
      updatedAt: true,
      payments: {
        orderBy: [{ reportedAt: "desc" }, { id: "desc" }],
        select: {
          id: true, status: true, amount: true, currency: true, reportedAt: true, confirmedAt: true,
          settlement: { select: demoUsdSettlementSelect },
        },
      },
    },
  });

  if (!paymentRequest) {
    res.status(404).json({ code: "PAYMENT_REQUEST_NOT_FOUND" });
    return;
  }

  const { publicToken, bankTransferReference, payments, ...detail } = paymentRequest;
  const settlement = payments.find((payment) => payment.settlement)?.settlement;
  const paymentProgress = getPaymentProgress(detail.requestedAmount, payments);
  const bankRequest = detail.paymentCurrency === "USD" && detail.settlementCurrency === "USDC";
  const sepoliaRequest = detail.paymentCurrency === "USDC" && detail.settlementCurrency === "USD" && detail.sepoliaRecipient !== null;
  const canShare = detail.status === "OPEN" && (bankRequest || sepoliaRequest) &&
    (!detail.expiresAt || detail.expiresAt.getTime() > Date.now());

  res.json({
    paymentRequest: {
      ...detail,
      requestedAmount: detail.requestedAmount.toFixed(),
      publicPaymentPath: canShare ? `/pay/${publicToken}` : null,
      transferReference: formatTransferReference(bankTransferReference),
      hasPendingTransfer: paymentProgress.hasPendingTransfer,
      paymentProgress,
      demoUsdSettlement: settlement ? { ...serializeDemoUsdQuote(settlement), settledAt: settlement.settledAt } : null,
      payments: payments.map(({ settlement: _settlement, ...payment }) => ({ ...payment, amount: payment.amount?.toFixed() ?? null })),
    },
  });
});

app.post("/api/v1/companies/:companyId/payment-requests/:id/payments/:paymentId/confirm", express.json(), async (req, res) => {
  const session = await requireSession(req, res);
  if (!session) return;

  const body: unknown = req.body;
  const amount = body && typeof body === "object" && "amount" in body ? body.amount : undefined;
  if (!isPositiveUsdAmount(amount)) {
    res.status(400).json({ code: "INVALID_AMOUNT" });
    return;
  }

  const { companyId, id, paymentId } = req.params;
  const result = await confirmBankTransfer({ companyId, requestId: id, paymentId, userId: session.user.id, amount });
  if (result === "not-found") {
    res.status(404).json({ code: "PAYMENT_REQUEST_NOT_FOUND" });
    return;
  }
  if (result === "not-pending") {
    res.status(409).json({ code: "PAYMENT_NOT_PENDING" });
    return;
  }
  res.json({ status: "CONFIRMED" });
});

function setPublicPaymentHeaders(res: Response) {
  res.set({
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
  });
}

async function publicPaymentHandler(req: Request<{ token: string }>, res: Response) {
  setPublicPaymentHeaders(res);
  const { token } = req.params;
  if (!isPaymentToken(token)) {
    res.status(404).json({ code: "PAYMENT_LINK_NOT_FOUND" });
    return;
  }

  const paymentRequest = req.method === "POST" ? await reportBankTransfer(token) :
    (await readPublicBankTransfer(token)) ?? (await readPublicSepoliaCheckout(token));

  if (!paymentRequest) {
    res.status(404).json({ code: "PAYMENT_LINK_NOT_FOUND" });
    return;
  }

  res.json({ paymentRequest });
}

app.get("/api/v1/public/pay/:token", publicPaymentHandler);
app.post("/api/v1/public/pay/:token/report-transfer", publicPaymentHandler);

function publicPaymentHeaders(_req: Request, res: Response, next: () => void) {
  setPublicPaymentHeaders(res);
  next();
}

app.post<{ token: string }>("/api/v1/public/pay/:token/verify-usdc", publicPaymentHeaders, express.json({ limit: "1kb" }), async (req, res) => {
  if (!isPaymentToken(req.params.token)) {
    res.status(404).json({ code: "PAYMENT_LINK_NOT_FOUND" });
    return;
  }
  const txHash: unknown = req.body?.txHash;
  if (typeof txHash !== "string" || !isHash(txHash)) {
    res.status(400).json({ code: "INVALID_TRANSACTION_HASH" });
    return;
  }
  const result = await confirmSepoliaCheckout(req.params.token, txHash);
  res.status(result.status).json(result.body);
});

const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);

  const codes: Record<number, string> = { 400: "INVALID_REQUEST", 413: "PAYLOAD_TOO_LARGE", 415: "UNSUPPORTED_MEDIA_TYPE" };
  const code = codes[error.status] ?? "INTERNAL_ERROR";
  res.status(code === "INTERNAL_ERROR" ? 500 : error.status).json({ code, requestId: res.get("X-Request-Id") });
};
app.use(errorHandler);

export { app };
