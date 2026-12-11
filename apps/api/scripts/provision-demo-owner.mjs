import { readFileSync } from "node:fs";
import { auth } from "../dist/auth.js";
import { prisma } from "../dist/db.js";

const [rawEmail, name, companyName] = process.argv.slice(2);
const email = rawEmail?.trim().toLowerCase();

try {
  if (!email || !name?.trim() || !companyName?.trim() || process.stdin.isTTY) {
    throw new Error("Pass the owner email, name and company name as arguments, and the password on stdin.");
  }
  const password = readFileSync(0, "utf8").replace(/\r?\n$/, "");
  if (password.length < 12 || password.length > 128) {
    throw new Error("Use a password between 12 and 128 characters.");
  }

  const account = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  const { user } = account
    ? await auth.api.signInEmail({ body: { email, password } })
    : await auth.api.signUpEmail({ body: { email, password, name } });

  const existing = await prisma.company.findFirst({
    where: { name: companyName, status: "ACTIVE", members: { some: { userId: user.id, role: "OWNER", revokedAt: null } } },
    select: { id: true },
  });
  if (!existing) {
    await prisma.company.create({ data: {
      name: companyName,
      members: { create: { userId: user.id, role: "OWNER" } },
    } });
  }
  console.log("Demo owner can sign in and access the workspace.");
} catch {
  console.error("Could not provision the demo owner. Check the arguments, password and database readiness.");
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
