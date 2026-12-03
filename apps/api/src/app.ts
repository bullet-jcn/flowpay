import express from "express";
import { prisma } from "./db.ts";
import { toNodeHandler } from "better-auth/node";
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

export { app };
