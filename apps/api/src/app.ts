import express from "express";
import { prisma } from "./db.ts";

const app = express();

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
