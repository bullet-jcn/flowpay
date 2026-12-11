import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

const origin = new URL(process.argv[2] ?? "http://127.0.0.1:3100");
const request = (path) => fetch(new URL(path, origin), { signal: AbortSignal.timeout(4_000), redirect: "manual" });

let ready;
const deadline = Date.now() + 25_000;
while (Date.now() < deadline) {
  ready = await request("/api/health/ready").catch(() => null);
  if (ready?.ok) break;
  await delay(500);
}
assert.equal(ready?.status, 200, "Web must reach the API and PostgreSQL");
assert.equal(ready.headers.get("cache-control"), "no-store");
assert.deepEqual(await ready.json(), { status: "ok", database: "up" });

assert.equal((await request("/login")).status, 200);
assert.equal((await request("/api/auth/ok")).status, 200);
const signUp = await fetch(new URL("/api/auth/sign-up/email", origin), { method: "POST", signal: AbortSignal.timeout(4_000) });
assert.equal(signUp.status, 404, "Account provisioning must stay on the private API");
const identity = await request("/api/v1/me");
assert.equal(identity.status, 401);
assert.deepEqual(await identity.json(), { code: "UNAUTHENTICATED" });
assert.match(identity.headers.get("x-request-id") ?? "", /^[\da-f-]{36}$/);

const missing = await request(`/api/v1/public/pay/${randomUUID()}`);
assert.equal(missing.status, 404);
assert.equal(missing.headers.get("cache-control"), "no-store");
assert.deepEqual(await missing.json(), { code: "PAYMENT_LINK_NOT_FOUND" });
console.log("Release smoke passed: Web, API, PostgreSQL, auth proxy and public payment routing.");
