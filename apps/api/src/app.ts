import express, { type Request, type Response } from "express";
import { prisma } from "./db.ts";
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";
import { auth } from "./auth.ts";

const app = express();

app.all("/api/auth/*splat", toNodeHandler(auth));

app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    service: "flowpay-api",
  });
});

app.get("/health/ready", async (_req, res) => {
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

export { app };
