import { app } from "./app.ts";
import { prisma } from "./db.ts";

const port = Number(process.env.PORT ?? 3001);
const host = process.env.FLOWPAY_API_HOST ?? "127.0.0.1";

const server = app.listen(port, host, () => {
  console.log(JSON.stringify({ event: "api_listening", host, port }));
});

function shutdown() {
  server.close(async (error) => {
    await prisma.$disconnect();
    if (error) process.exitCode = 1;
  });
}

process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
