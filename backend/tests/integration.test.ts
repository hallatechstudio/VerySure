import { test, before, after, mock } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHmac } from "node:crypto";
import type { InjectOptions } from "light-my-request";
const testUrl = process.env.TEST_DATABASE_URL;
assert.ok(
  testUrl && new URL(testUrl).pathname === "/verysure_test",
  "Tests only run against the dedicated verysure_test database.",
);
process.env.NODE_ENV = "test";
process.env.PHOTO_STORAGE = "database";
process.env.OTP_PROVIDER = "demo";
process.env.PAYMENT_PROVIDER = "demo";
process.env.ALLOW_DEMO_PAYMENTS = "true";
process.env.MANUFACTURER_BATCH_FEE_KOBO = "100000";
process.env.DATABASE_URL = testUrl;
process.env.UPLOAD_DIR = "./.local/test-uploads";
process.env.PAYMENT_WEBHOOK_SECRET = "integration-test-webhook-secret-only";
const { db } = await import("../src/db.js");
const { buildApp } = await import("../src/app.js");
const { seedDatabase } = await import("./fixtures/seed.js");
const { hashPassword, checkPassword } = await import("../src/security.js");
const { config, origins } = await import("../src/config.js");
const { bootstrapAdmin } = await import("../scripts/bootstrap-admin.js");
const app = await buildApp({ logger: false });

const tokens: Record<string, string> = {};
const accounts = [
  "consumer",
  "retailer",
  "wholesaler",
  "manufacturer",
  "monitor",
  "admin",
  "foods",
];
const auth = (account = "consumer") => ({
  authorization: `Bearer ${tokens[account]}`,
});
const send = (
  url: string,
  payload: unknown,
  account = "consumer",
  method: "POST" | "PATCH" = "POST",
) =>
  app.inject({
    method,
    url,
    // Each fixture account represents its own client network; do not aggregate
    // the whole regression suite into the production per-IP request limit.
    remoteAddress: `198.51.100.${10 + accounts.indexOf(account)}`,
    headers: auth(account),
    payload: payload as Record<string, unknown>,
  });
async function submitAndApproveBatch(
  batchId: string,
  token: string | Record<string, string> = tokens.manufacturer,
) {
  const submitted = await app.inject({
    method: "POST",
    url: `/api/manufacturer/batches/${batchId}/submit`,
    remoteAddress: "198.51.100.229",
    headers:
      typeof token === "string" ? { authorization: `Bearer ${token}` } : token,
    payload: {},
  });
  assert.equal(submitted.statusCode, 200, submitted.body);
  const reviewed = await send(
    `/api/admin/batches/${batchId}/review`,
    { status: "approved" },
    "admin",
  );
  assert.equal(reviewed.statusCode, 200, reviewed.body);
}
async function uploadQr(value: string, token: string) {
  const QRCode = await import("qrcode");
  const data = await QRCode.toBuffer(value, { width: 400 });
  const boundary = "qr-" + randomUUID();
  const response = await app.inject({
    method: "POST",
    url: "/api/manufacturer/qr-images",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": `multipart/form-data; boundary=${boundary}`,
    },
    payload: Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="qr.png"\r\nContent-Type: image/png\r\n\r\n`,
      ),
      data,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]),
  });
  assert.equal(response.statusCode, 200, response.body);
  return response.json() as { photoId: string; value: string };
}
before(async () => {
  // Guard above deliberately precedes the only destructive operation, against a test-only database.
  await db.$executeRawUnsafe(
    'TRUNCATE TABLE "AuditLog", "IssuedBatch", "Advert", "Notification", "Message", "Report", "Photo", "Payment", "Verification", "Transfer", "WalletTransaction", "ProductCode", "Batch", "Product", "Manufacturer", "Session", "OtpChallenge", "Wallet", "User" CASCADE',
  );
  await seedDatabase();
  for (const account of accounts) {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-client-type": "native" },
      payload: {
        identifier: `${account}@verysure.ng`,
        password: process.env.SEED_PASSWORD,
      },
    });
    assert.equal(response.statusCode, 200, response.body);
    tokens[account] = response.json().token;
  }
});
after(async () => {
  await app.close();
  await db.$disconnect();
});

test("Admin wallet directory covers roles, exact totals, paginated ledgers and authorised credits", async () => {
  const walletApp = await buildApp({ logger: false });
  const invoke = (options: InjectOptions) => walletApp.inject(options);
  const get = (url: string, account = "admin") =>
    invoke({ url, headers: auth(account) });
  const ids = Array.from({ length: 52 }, (_, index) => String(870000 + index));
  const marker = "wallet-directory-review";
  try {
    for (const role of [
      "consumer",
      "retailer",
      "wholesaler",
      "manufacturer",
      "monitor",
    ]) {
      assert.equal((await get("/api/admin/wallets", role)).statusCode, 403);
      assert.equal(
        (await get("/api/admin/wallets/summary", role)).statusCode,
        403,
      );
      assert.equal(
        (await get("/api/admin/wallets/104286/transactions", role)).statusCode,
        403,
      );
    }
    assert.equal((await invoke({ url: "/api/admin/wallets" })).statusCode, 401);
    assert.equal((await get("/api/admin/wallets?role=son")).statusCode, 400);
    for (const role of [
      "consumer",
      "retailer",
      "wholesaler",
      "manufacturer",
      "monitor",
      "admin",
    ]) {
      const response = await get(`/api/admin/wallets?role=${role}`);
      assert.equal(response.statusCode, 200, response.body);
      assert.ok(response.json().total >= 1);
      assert.ok(
        response
          .json()
          .items.every((item: { role: string }) => item.role === role),
      );
      assert.ok(!("passwordHash" in response.json().items[0]));
    }
    await db.user.createMany({
      data: ids.map((id, index) => ({
        id,
        name: `${marker} ${index}`,
        email: `${marker}-${index}@example.test`,
        phone: `+2349080${id}`,
        address: "Test only",
        role: "consumer" as const,
        passwordHash: "test fixture, not a login credential",
        status: index === 0 ? ("suspended" as const) : ("active" as const),
      })),
    });
    await db.wallet.createMany({
      data: ids.slice(0, 51).map((userId) => ({ userId, balanceKobo: 0 })),
    });
    const first = (await get(`/api/admin/wallets?search=${marker}`)).json();
    assert.equal(first.total, 52);
    assert.equal(first.items.length, 50);
    const second = (
      await get(
        `/api/admin/wallets?search=${marker}&cursor=${first.nextCursor}`,
      )
    ).json();
    assert.equal(second.items.length, 2);
    assert.equal(second.nextCursor, null);
    assert.equal(
      new Set([...first.items, ...second.items].map((item) => item.id)).size,
      52,
    );
    assert.equal(second.items[1].wallet, null);
    const empty = (
      await get(`/api/admin/wallets/summary?search=${marker}`)
    ).json();
    assert.deepEqual(empty, {
      accounts: 52,
      funded: 0,
      empty: 52,
      balanceKobo: 0,
    });
    assert.equal(
      (await get(`/api/admin/wallets?search=${marker}&status=suspended`)).json()
        .total,
      1,
    );
    const creditBody = {
      userId: ids[0],
      amountKobo: 2500,
      note: "Reviewed wallet credit",
      idempotencyKey: randomUUID(),
    };
    for (let attempt = 0; attempt < 2; attempt++) {
      const credited = await invoke({
        method: "POST",
        url: "/api/admin/credits",
        headers: auth("admin"),
        payload: creditBody,
      });
      assert.equal(credited.statusCode, 200, credited.body);
    }
    const funded = (
      await get(`/api/admin/wallets?search=${marker}&balance=funded`)
    ).json();
    assert.equal(funded.total, 1);
    assert.equal(funded.items[0].wallet.balanceKobo, 2500);
    assert.deepEqual(
      (await get(`/api/admin/wallets/summary?search=${marker}`)).json(),
      { accounts: 52, funded: 1, empty: 51, balanceKobo: 2500 },
    );
    assert.equal(
      (await get(`/api/admin/wallets?search=${marker}&balance=empty`)).json()
        .total,
      51,
    );
    const ledger = (
      await get(`/api/admin/wallets/${ids[0]}/transactions`)
    ).json();
    assert.equal(ledger.total, 1);
    assert.equal(ledger.account.wallet.balanceKobo, 2500);
    assert.equal(ledger.items[0].type, "admin_credit");
    assert.equal(ledger.items[0].note, creditBody.note);
    await db.walletTransaction.createMany({
      data: Array.from({ length: 52 }, (_, index) => ({
        userId: ids[0],
        type: "charge" as const,
        amountKobo: -1,
        reference: `${marker}-${index}`,
        note: "Test service charge",
      })),
    });
    await db.wallet.update({
      where: { userId: ids[0] },
      data: { balanceKobo: { decrement: 52 } },
    });
    const charges = (
      await get(`/api/admin/wallets/${ids[0]}/transactions?type=charge`)
    ).json();
    assert.equal(charges.total, 52);
    assert.equal(charges.items.length, 50);
    const older = (
      await get(
        `/api/admin/wallets/${ids[0]}/transactions?type=charge&cursor=${charges.nextCursor}`,
      )
    ).json();
    assert.equal(older.items.length, 2);
    assert.equal(
      new Set([...charges.items, ...older.items].map((item) => item.id)).size,
      52,
    );
    assert.ok(
      charges.items.every(
        (item: { userId: string; amountKobo: number }) =>
          item.userId === ids[0] && item.amountKobo === -1,
      ),
    );
    assert.equal(
      (await get(`/api/admin/wallets/${ids[51]}/transactions`)).json().total,
      0,
    );
    assert.equal(
      (await get("/api/admin/wallets/999999/transactions")).statusCode,
      404,
    );
  } finally {
    await db.notification.deleteMany({ where: { userId: { in: ids } } });
    await db.auditLog.deleteMany({ where: { targetId: { in: ids } } });
    await db.walletTransaction.deleteMany({ where: { userId: { in: ids } } });
    await db.wallet.deleteMany({ where: { userId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await walletApp.close();
  }
});
test("real password hashing, protected endpoints and scoped snapshots", async () => {
  const hash = await hashPassword("Example-password-123");
  assert.ok(await checkPassword("Example-password-123", hash));
  assert.equal(await checkPassword("wrong", hash), false);
  assert.equal((await app.inject({ url: "/api/state" })).statusCode, 401);
  const response = await app.inject({ url: "/api/state", headers: auth() });
  assert.equal(response.statusCode, 200);
  const state = response.json();
  assert.equal(state.users.length, 1);
  assert.equal(state.users[0].id, "104286");
  assert.ok(!response.body.includes("passwordHash"));
  assert.equal(state.codes.length, 0);
  assert.equal(Object.keys(state.wallets).length, 1);
  const forbidden = await send("/api/admin/credits", {
    userId: "104286",
    amountKobo: 10000,
    note: "unauthorized",
    idempotencyKey: randomUUID(),
  });
  assert.equal(forbidden.statusCode, 403);
  const suspendedRole = await send("/api/monitor/issue-batch", {
    manufacturerId: "104288",
  });
  assert.equal(suspendedRole.statusCode, 403);
});
test("OTP is single use, wrong attempts persist, and public registration cannot grant privileged roles", async () => {
  const payload = {
    name: "Integration Consumer",
    email: "integration@example.test",
    phone: "08099990000",
    password: "Example-password-123",
    address: "Test address",
    role: "consumer",
  };
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: "/api/auth/request-code",
        payload: { ...payload, role: "admin" },
      })
    ).statusCode,
    400,
  );
  const challenge = await app.inject({
    method: "POST",
    url: "/api/auth/request-code",
    payload,
  });
  assert.equal(challenge.statusCode, 200, challenge.body);
  const { challengeId, demoCode } = challenge.json();
  const wrong = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    payload: { challengeId, code: demoCode === "000000" ? "111111" : "000000" },
  });
  assert.equal(wrong.statusCode, 400);
  assert.equal(
    (await db.otpChallenge.findUniqueOrThrow({ where: { id: challengeId } }))
      .attempts,
    1,
  );
  const [a, b] = await Promise.all(
    [1, 2].map(() =>
      app.inject({
        method: "POST",
        url: "/api/auth/register",
        headers: { "x-client-type": "native" },
        payload: { challengeId, code: demoCode },
      }),
    ),
  );
  assert.deepEqual([a.statusCode, b.statusCode].sort(), [200, 400]);
  assert.equal(await db.user.count({ where: { email: payload.email } }), 1);
});
test("concurrent scans stay free and idempotent without consuming an allowance", async () => {
  await db.wallet.update({
    where: { userId: "104286" },
    data: { balanceKobo: 20000, freeUsed: 0 },
  });
  const responses = await Promise.all(
    Array.from({ length: 15 }, () =>
      send("/api/verify", {
        code: "VS-EMZR-2026-0001",
        idempotencyKey: randomUUID(),
      }),
    ),
  );
  assert.ok(
    responses.every((r) => r.statusCode === 200),
    responses.map((r) => r.body).join("\n"),
  );
  const wallet = await db.wallet.findUniqueOrThrow({
    where: { userId: "104286" },
  });
  assert.equal(wallet.balanceKobo, 20000);
  assert.equal(wallet.freeUsed, 0);
  assert.equal(
    await db.walletTransaction.count({
      where: { userId: "104286", type: "charge" },
    }),
    0,
  );
  const duplicateKey = randomUUID();
  const [first, second] = await Promise.all(
    [1, 2].map(() =>
      send("/api/verify", {
        code: "VS-RECALL-0001",
        idempotencyKey: duplicateKey,
      }),
    ),
  );
  assert.equal(first.statusCode, 200);
  assert.equal(first.json().id, second.json().id);
  assert.equal(first.json().verdict, "FAKE");
  assert.equal(
    (await db.wallet.findUniqueOrThrow({ where: { userId: "104286" } }))
      .balanceKobo,
    20000,
  );
});
test("zero-balance wallets can verify without a debit", async () => {
  await db.wallet.update({
    where: { userId: "104286" },
    data: { balanceKobo: 0, freeUsed: 10 },
  });
  const count = await db.verification.count();
  const response = await send("/api/verify", {
    code: "unknown",
    idempotencyKey: randomUUID(),
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().chargedKobo, 0);
  assert.equal(await db.verification.count(), count + 1);
});
test("historical transfer ledger remains balanced while wallet transfer endpoints are disabled", async () => {
  const { sendMoney } = await import("../src/wallet.js");
  await db.wallet.update({
    where: { userId: "104286" },
    data: { balanceKobo: 20000 },
  });
  await db.wallet.update({
    where: { userId: "104287" },
    data: { balanceKobo: 0 },
  });
  const results = await Promise.allSettled(
    Array.from({ length: 10 }, () =>
      sendMoney("104286", "104287", 5000, randomUUID()),
    ),
  );
  assert.equal(results.filter((item) => item.status === "fulfilled").length, 4);
  assert.equal(
    results.filter(
      (item) => item.status === "rejected" && item.reason.statusCode === 402,
    ).length,
    6,
  );
  const ledger = await db.walletTransaction.aggregate({
    where: { type: { in: ["transfer_in", "transfer_out"] } },
    _sum: { amountKobo: true },
  });
  assert.equal(ledger._sum.amountKobo, 0);
  assert.equal(
    (
      await send("/api/wallet/transfer", {
        recipientId: "104287",
        amountKobo: 100,
        idempotencyKey: randomUUID(),
      })
    ).statusCode,
    410,
  );
  assert.equal(
    (await app.inject({ url: "/api/wallet/recipient/104287", headers: auth() }))
      .statusCode,
    410,
  );
});

test("demo settlement is idempotent, owned and cancellation prevents credit", async () => {
  const fund = (url: string, payload: unknown, account = "manufacturer") =>
    send(url, payload, account);
  const created = await fund("/api/payments", {
    amountKobo: 10000,
    method: "Moniepoint transfer",
    idempotencyKey: randomUUID(),
  });
  assert.equal(created.statusCode, 200);
  const id = created.json().id;
  assert.equal(
    (await fund(`/api/payments/${id}/confirm-demo`, {}, "retailer")).statusCode,
    404,
  );
  const results = await Promise.all(
    Array.from({ length: 5 }, () =>
      fund(`/api/payments/${id}/confirm-demo`, {}),
    ),
  );
  assert.ok(results.every((r) => r.statusCode === 200));
  assert.equal(
    await db.walletTransaction.count({ where: { reference: id } }),
    1,
  );
  const pending = (
    await fund("/api/payments", {
      amountKobo: 10000,
      method: "International card",
      idempotencyKey: randomUUID(),
    })
  ).json();
  await fund(`/api/payments/${pending.id}/cancel`, {});
  assert.equal(
    (await fund(`/api/payments/${pending.id}/confirm-demo`, {})).statusCode,
    409,
  );
});
test("payment webhook rejects unsigned or mismatched payloads and safely replays", async () => {
  const id = `VS-PAY-${randomUUID()}`;
  await db.payment.create({
    data: {
      id,
      userId: "104286",
      amountKobo: 10000,
      method: "International card",
      provider: "gateway",
      externalRef: "provider-event-1",
      idempotencyKey: randomUUID(),
    },
  });
  const event = {
    reference: id,
    amountKobo: 10000,
    currency: "NGN",
    status: "success",
    externalRef: "provider-event-1",
  };
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: "/api/payments/webhook",
        payload: event,
      })
    ).statusCode,
    401,
  );
  async function deliver(payload: unknown) {
    const raw = JSON.stringify(payload);
    return app.inject({
      method: "POST",
      url: "/api/payments/webhook",
      headers: {
        "content-type": "application/json",
        "x-verysure-signature": createHmac(
          "sha512",
          process.env.PAYMENT_WEBHOOK_SECRET!,
        )
          .update(raw)
          .digest("hex"),
      },
      payload: raw,
    });
  }
  assert.equal(
    (await deliver({ ...event, amountKobo: 20000 })).statusCode,
    409,
  );
  assert.equal((await deliver(event)).statusCode, 200);
  assert.equal((await deliver(event)).json().alreadySettled, true);
  assert.equal(
    await db.walletTransaction.count({ where: { reference: id } }),
    1,
  );
});
test("manufacturer approval and ownership gates protect product/code operations", async () => {
  const product = {
    name: "Test Zinc",
    category: "Medicines",
    unit: "20 tablets",
    regulatory: "TEST-001",
    description: "Integration test product",
  };
  assert.equal((await send("/api/products", product, "foods")).statusCode, 403);
  const created = await send("/api/products", product, "manufacturer");
  assert.equal(created.statusCode, 200, created.body);
  assert.equal(
    (
      await send(
        `/api/admin/products/${created.json().id}/review`,
        { status: "approved" },
        "admin",
      )
    ).statusCode,
    200,
  );
  const batch = await send(
    "/api/batches",
    {
      productId: created.json().id,
      number: "TEST-BATCH-001",
      quantity: 3,
      manufactured: "2026-10-01",
      expires: "2029-10-01",
      type: "qr",
    },
    "manufacturer",
  );
  assert.equal(batch.statusCode, 200, batch.body);
  assert.equal(
    await db.productCode.count({ where: { batchId: batch.json().id } }),
    3,
  );
  const ownCode = await db.productCode.findFirstOrThrow({
    where: { batchId: batch.json().id },
  });
  assert.equal(
    (
      await send(
        `/api/codes/${ownCode.value}`,
        { blocked: true },
        "foods",
        "PATCH",
      )
    ).statusCode,
    403,
  );
  const review = await send(
    "/api/admin/manufacturers/204291/review",
    { status: "approved" },
    "admin",
  );
  assert.equal(review.statusCode, 200, review.body);
  assert.ok(review.json().approval);
  assert.match(review.json().approval, /^ADMIN-APP-\d{4}-\d{5}$/);
  assert.equal(
    (
      await send(
        "/api/monitor/issue-batch",
        { manufacturerId: "204291" },
        "admin",
      )
    ).statusCode,
    200,
  );
});
test("reports, manufacturer replies, notifications and admin workflow persist across users", async () => {
  const countBefore = await db.report.count();
  for (const description of ["", "Fg"]) {
    const invalid = await send("/api/reports", { product: "Gg", description });
    assert.equal(invalid.statusCode, 400);
  }
  assert.equal(await db.report.count(), countBefore);
  const report = await send("/api/reports", {
    product: "Suspected product",
    code: "TEST",
    description: "Suspicious packaging and seal at test location.",
  });
  assert.equal(report.statusCode, 200);
  const id = report.json().id;
  for (const role of ["monitor", "admin"]) {
    const reviewerState = (
      await app.inject({ url: "/api/state", headers: auth(role) })
    ).json();
    assert.ok(
      reviewerState.reports.some((r: any) => r.id === id),
      `${role} must receive the report`,
    );
    assert.ok(
      reviewerState.notifications.some(
        (n: any) =>
          n.title === "New product report" && n.body.includes(id.slice(0, 8)),
      ),
      `${role} must be notified`,
    );
  }
  const manufacturerState = (
    await app.inject({ url: "/api/state", headers: auth("manufacturer") })
  ).json();
  assert.ok(!manufacturerState.reports.some((r: any) => r.id === id));
  assert.equal(
    (
      await send(
        `/api/reports/${id}/status`,
        { status: "investigating" },
        "consumer",
        "PATCH",
      )
    ).statusCode,
    403,
  );
  assert.equal(
    (
      await send(
        `/api/reports/${id}/status`,
        { status: "investigating" },
        "admin",
        "PATCH",
      )
    ).statusCode,
    200,
  );
  const notificationCount = await db.notification.count({
    where: { userId: "104286", title: "Report status updated" },
  });
  assert.equal(
    (
      await send(
        `/api/reports/${id}/status`,
        { status: "investigating" },
        "admin",
        "PATCH",
      )
    ).statusCode,
    200,
  );
  assert.equal(
    await db.notification.count({
      where: { userId: "104286", title: "Report status updated" },
    }),
    notificationCount,
  );
  assert.equal(
    (
      await send(
        `/api/admin/reports/${id}`,
        { status: "investigating" },
        "retailer",
        "PATCH",
      )
    ).statusCode,
    403,
  );
  assert.equal(
    (
      await send(
        `/api/admin/reports/${id}`,
        { status: "investigating" },
        "admin",
        "PATCH",
      )
    ).statusCode,
    200,
  );
  const message = await send("/api/messages", {
    manufacturerId: "104288",
    subject: "Packaging question",
    body: "Can you confirm this packaging?",
  });
  assert.equal(message.statusCode, 200);
  assert.equal(
    (
      await send(
        `/api/messages/${message.json().id}/reply`,
        { reply: "Please check the code." },
        "foods",
      )
    ).statusCode,
    404,
  );
  assert.equal(
    (
      await send(
        `/api/messages/${message.json().id}/reply`,
        { reply: "Please check the code." },
        "manufacturer",
      )
    ).statusCode,
    200,
  );
  const state = (
    await app.inject({ url: "/api/state", headers: auth() })
  ).json();
  assert.equal(
    state.reports.find((r: any) => r.id === id).status,
    "investigating",
  );
  assert.ok(state.messages.some((m: any) => m.reply));
  assert.ok(
    state.notifications.some((n: any) => n.title === "A manufacturer replied"),
  );
});
test("location consent, cookie CSRF protection and suspended session revocation", async () => {
  await db.wallet.update({
    where: { userId: "104286" },
    data: { balanceKobo: 20000 },
  });
  const scan = await send("/api/verify", {
    code: "NOT-REGISTERED",
    location: { latitude: 6.4, longitude: 3.4 },
    idempotencyKey: randomUUID(),
  });
  assert.equal(scan.statusCode, 200);
  assert.equal(scan.json().location, undefined);
  const login = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: {
      identifier: "retailer@verysure.ng",
      password: process.env.SEED_PASSWORD,
    },
  });
  const cookie = login.cookies[0];
  assert.ok(cookie.httpOnly);
  assert.equal(login.json().token, undefined);
  const csrf = await app.inject({
    method: "PATCH",
    url: "/api/profile",
    headers: {
      cookie: `vs_session=${cookie.value}`,
      origin: "https://untrusted.example",
    },
    payload: { name: "X", phone: "08012345001", address: "X" },
  });
  assert.equal(csrf.statusCode, 403);
  const suspended = await send(
    "/api/admin/users/104287",
    { status: "suspended" },
    "admin",
    "PATCH",
  );
  assert.equal(suspended.statusCode, 200);
  assert.equal(
    (await app.inject({ url: "/api/state", headers: auth("retailer") }))
      .statusCode,
    401,
  );
});
test("private photo uploads validate bytes and expire signed links", async () => {
  const sharp = (await import("sharp")).default;
  const png = await sharp({
    create: { width: 4, height: 4, channels: 3, background: "#c42121" },
  })
    .png()
    .toBuffer();
  async function upload(data: Buffer) {
    const boundary = `test-${randomUUID()}`;
    const bytes = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="evidence.png"\r\nContent-Type: image/png\r\n\r\n`,
      ),
      data,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    return app.inject({
      method: "POST",
      url: "/api/photos",
      headers: {
        ...auth(),
        "content-type": `multipart/form-data; boundary=${boundary}`,
      },
      payload: bytes,
    });
  }
  assert.equal((await upload(Buffer.from("not an image"))).statusCode, 400);
  assert.equal(
    (await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')))
      .statusCode,
    400,
  );
  const response = await upload(png);
  assert.equal(response.statusCode, 200, response.body);
  const photoId = response.json().photoId;
  const persistedPhoto = await db.photo.findUniqueOrThrow({
    where: { id: photoId },
  });
  assert.ok(
    persistedPhoto.data?.length,
    "Photo bytes must persist in PostgreSQL on Render Free",
  );
  const forbidden = await send(
    "/api/reports",
    {
      product: "Other account",
      description: "This photo belongs to a different account.",
      photoId,
    },
    "manufacturer",
  );
  assert.equal(forbidden.statusCode, 403);
  const report = await send("/api/reports", {
    product: "Photo evidence",
    description: "Photo upload integration test report.",
    photoId,
  });
  assert.equal(report.statusCode, 200);
  const state = (
    await app.inject({ url: "/api/state", headers: auth() })
  ).json();
  const signed = new URL(
    state.reports.find((r: any) => r.id === report.json().id).photo,
  );
  const image = await app.inject({ url: signed.pathname + signed.search });
  assert.equal(image.statusCode, 200);
  assert.equal(image.headers["content-type"], "image/jpeg");
  assert.equal(
    (
      await app.inject({
        url: `/api/photos/${photoId}?expires=1&signature=${"0".repeat(64)}`,
      })
    ).statusCode,
    403,
  );
});

test("Paystack checkout, owner-only verification, signed webhooks and retries credit once", async () => {
  const fund = (url: string, payload: unknown, account = "manufacturer") =>
    send(url, payload, account);
  const original = { ...config };
  Object.assign(config, {
    PAYMENT_PROVIDER: "paystack",
    PAYSTACK_SECRET_KEY: "sk_test_integrationOnly",
    ALLOW_DEMO_PAYMENTS: false,
  });
  let initialized = 0;
  let transactionStatus = "pending";
  let amount = 12500;
  const fetchMock = mock.method(
    globalThis,
    "fetch",
    async (url: string | URL | Request, init?: RequestInit) => {
      const address = String(url);
      assert.equal(
        new Headers(init?.headers).get("Authorization"),
        "Bearer sk_test_integrationOnly",
      );
      if (address.endsWith("/initialize")) {
        initialized++;
        const body = JSON.parse(String(init?.body));
        assert.equal(body.currency, "NGN");
        assert.equal(body.amount, "12500");
        assert.ok(
          body.callback_url.endsWith("/api/payments/paystack/callback"),
        );
        return new Response(
          JSON.stringify({
            status: true,
            data: {
              reference: body.reference,
              authorization_url: "https://checkout.paystack.com/test-checkout",
            },
          }),
        );
      }
      assert.ok(
        address.startsWith("https://api.paystack.co/transaction/verify/"),
      );
      return new Response(
        JSON.stringify({
          status: true,
          data: {
            reference: address.split("/").pop(),
            amount,
            currency: "NGN",
            domain: "test",
            status: transactionStatus,
          },
        }),
      );
    },
  );
  try {
    const input = {
      amountKobo: 12500,
      method: "Paystack checkout",
      idempotencyKey: randomUUID(),
    };
    const responses = await Promise.all([
      fund("/api/payments", input),
      fund("/api/payments", input),
    ]);
    for (const response of responses)
      assert.equal(response.statusCode, 200, response.body);
    const payment = responses[0].json();
    assert.equal(payment.id, responses[1].json().id);
    assert.equal(initialized, 1);
    assert.equal(payment.provider, "paystack");
    assert.equal(
      (await fund(`/api/payments/${payment.id}/confirm-demo`, {})).statusCode,
      403,
    );
    assert.equal(
      (await fund(`/api/payments/${payment.id}/cancel`, {})).statusCode,
      409,
    );
    assert.equal(
      (await fund(`/api/payments/${payment.id}/verify`, {}, "foods"))
        .statusCode,
      404,
    );
    const before = await db.wallet.findUniqueOrThrow({
      where: { userId: "104288" },
    });
    const pending = await fund(`/api/payments/${payment.id}/verify`, {});
    assert.equal(pending.json().status, "pending");
    assert.equal(
      (await db.wallet.findUniqueOrThrow({ where: { userId: "104288" } }))
        .balanceKobo,
      before.balanceKobo,
    );
    transactionStatus = "success";
    amount = 25000;
    assert.equal(
      (await fund(`/api/payments/${payment.id}/verify`, {})).statusCode,
      409,
    );
    amount = 12500;
    const event = {
      event: "charge.success",
      data: {
        reference: payment.id,
        status: "success",
        amount,
        currency: "NGN",
        domain: "test",
      },
    };
    async function webhook(payload: unknown, valid = true) {
      const raw = JSON.stringify(payload);
      return app.inject({
        method: "POST",
        url: "/api/payments/paystack/webhook",
        headers: {
          "content-type": "application/json",
          "x-paystack-signature": valid
            ? createHmac("sha512", config.PAYSTACK_SECRET_KEY!)
                .update(raw)
                .digest("hex")
            : "0".repeat(128),
        },
        payload: raw,
      });
    }
    assert.equal((await webhook(event, false)).statusCode, 401);
    assert.equal(
      (await webhook({ ...event, data: { ...event.data, currency: "USD" } }))
        .statusCode,
      409,
    );
    assert.equal(
      (await webhook({ ...event, data: { ...event.data, domain: "live" } }))
        .statusCode,
      409,
    );
    assert.equal(
      (await webhook({ ...event, data: { ...event.data, amount: 25000 } }))
        .statusCode,
      409,
    );
    const outcomes = await Promise.all([
      webhook(event),
      webhook(event),
      fund(`/api/payments/${payment.id}/verify`, {}),
    ]);
    for (const outcome of outcomes)
      assert.equal(outcome.statusCode, 200, outcome.body);
    assert.equal(
      (await db.wallet.findUniqueOrThrow({ where: { userId: "104288" } }))
        .balanceKobo,
      before.balanceKobo + 12500,
    );
    assert.equal(
      await db.walletTransaction.count({
        where: { reference: payment.id, type: "topup" },
      }),
      1,
    );
    const callback = await app.inject({
      url: `/api/payments/paystack/callback?reference=${payment.id}`,
    });
    assert.equal(callback.statusCode, 200);
    assert.match(callback.body, /Payment confirmed/);
    assert.ok(!callback.body.includes("consumer@"));
    assert.equal(
      (await webhook({ event: "unrelated.event", data: {} })).statusCode,
      200,
    );
    assert.equal(
      (
        await webhook({
          ...event,
          data: { ...event.data, reference: "other-merchant-checkout" },
        })
      ).statusCode,
      200,
    );
  } finally {
    fetchMock.mock.restore();
    Object.assign(config, original);
  }
});

test("fresh manufacturer approval, issued batch and consumer/retailer verification work without sample products", async () => {
  const original = { ...config };
  Object.assign(config, {
    OTP_PROVIDER: "resend",
    RESEND_API_KEY: "test-email-key",
    OTP_FROM: "Verysure <test@example.com>",
  });
  let mailedCode = "";
  const fetchMock = mock.method(
    globalThis,
    "fetch",
    async (url: string | URL | Request, init?: RequestInit) => {
      assert.equal(String(url), "https://api.resend.com/emails");
      const body = JSON.parse(String(init?.body));
      mailedCode = body.text.match(/\b\d{6}\b/)[0];
      return new Response(JSON.stringify({ id: randomUUID() }));
    },
  );
  async function register(
    role: "consumer" | "retailer" | "manufacturer",
    index: number,
  ) {
    const requested = await app.inject({
      method: "POST",
      url: "/api/auth/request-code",
      payload: {
        name: `Workflow ${role}`,
        email: `workflow-${role}@example.com`,
        phone: `0805555500${index}`,
        password: "Workflow-test-password-2026",
        address: "Workflow test address",
        role,
        ...(role !== "consumer" ? { company: `Workflow ${role}` } : {}),
        ...(role === "manufacturer"
          ? {
              rc: "RC-WORKFLOW",
              category: "Food & beverages",
              agency: "NAFDAC",
            }
          : {}),
      },
    });
    assert.equal(requested.statusCode, 200, requested.body);
    assert.equal(requested.json().demoCode, undefined);
    const activated = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      headers: { "x-client-type": "native" },
      payload: { challengeId: requested.json().challengeId, code: mailedCode },
    });
    assert.equal(activated.statusCode, 200, activated.body);
    const token = activated.json().token;
    const state = await app.inject({
      url: "/api/state",
      headers: { authorization: `Bearer ${token}` },
    });
    return { token, id: state.json().actorId };
  }
  const call = (
    token: string,
    url: string,
    payload: object,
    method: "POST" | "PATCH" = "POST",
  ) =>
    app.inject({
      method,
      url,
      headers: { authorization: `Bearer ${token}` },
      payload,
    });
  try {
    const manufacturer = await register("manufacturer", 1);
    const buyer = await register("consumer", 2);
    const retailer = await register("retailer", 3);
    const productInput = {
      name: "Workflow bottled water",
      category: "Food & beverages",
      unit: "50cl",
      regulatory: "WORKFLOW-WATER-001",
    };
    assert.equal(
      (await call(manufacturer.token, "/api/products", productInput))
        .statusCode,
      403,
    );
    const provisioned = await send(
      "/api/admin/monitor-users",
      {
        id: "888888",
        name: "Workflow NAFDAC",
        email: "workflow-nafdac@example.com",
        phone: "08055555004",
        password: "Workflow-monitor-password-2026",
        address: "Workflow regulator address",
        organization: "NAFDAC",
      },
      "admin",
    );
    assert.equal(provisioned.statusCode, 200, provisioned.body);
    const monitorLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-client-type": "native" },
      payload: {
        identifier: "workflow-nafdac@example.com",
        password: "Workflow-monitor-password-2026",
      },
    });
    assert.equal(monitorLogin.statusCode, 200);
    const monitor = monitorLogin.json().token;
    const passwordSetup = await call(monitor, "/api/auth/change-password", {
      currentPassword: "Workflow-monitor-password-2026",
      newPassword: "Workflow-private-password-2026",
      confirmPassword: "Workflow-private-password-2026",
    });
    assert.equal(passwordSetup.statusCode, 200, passwordSetup.body);
    const approved = await call(
      tokens.admin,
      `/api/admin/manufacturers/${manufacturer.id}/review`,
      { status: "approved" },
    );
    assert.equal(approved.statusCode, 200, approved.body);
    const issued = await call(tokens.admin, "/api/monitor/issue-batch", {
      manufacturerId: manufacturer.id,
    });
    assert.equal(issued.statusCode, 200, issued.body);
    const product = await call(
      manufacturer.token,
      "/api/products",
      productInput,
    );
    assert.equal(product.statusCode, 200, product.body);
    assert.equal(
      (
        await call(
          tokens.admin,
          `/api/admin/products/${product.json().id}/review`,
          { status: "approved" },
        )
      ).statusCode,
      200,
    );
    const uploaded = await uploadQr(
      "VS-WORKFLOW-WATER-0001",
      manufacturer.token,
    );
    const batch = await call(manufacturer.token, "/api/batches", {
      productId: product.json().id,
      number: issued.json().number,
      quantity: 1,
      manufactured: "2026-10-01",
      expires: "2028-10-01",
      type: "qr",
      qrImageIds: [uploaded.photoId],
    });
    assert.equal(batch.statusCode, 200, batch.body);
    assert.equal(
      (
        await call(monitor, `/api/monitor/batches/${batch.json().id}/review`, {
          status: "approved",
        })
      ).statusCode,
      410,
    );
    await db.wallet.update({
      where: { userId: manufacturer.id },
      data: { balanceKobo: 1000000 },
    });
    assert.equal(
      (
        await call(
          manufacturer.token,
          `/api/manufacturer/batches/${batch.json().id}/pay`,
          {},
        )
      ).statusCode,
      200,
    );
    await submitAndApproveBatch(batch.json().id, manufacturer.token);
    for (const actor of [buyer, retailer]) {
      const scan = await call(actor.token, "/api/verify", {
        code: " vs-workflow-water-0001 ",
        idempotencyKey: randomUUID(),
      });
      assert.equal(scan.statusCode, 200, scan.body);
      assert.equal(scan.json().verdict, "GENUINE");
      assert.equal(scan.json().details.product.name, productInput.name);
      assert.equal(scan.json().details.manufacturer.id, manufacturer.id);
      assert.equal(scan.json().chargedKobo, 0);
    }
    assert.equal(
      (
        await call(
          manufacturer.token,
          "/api/codes/VS-WORKFLOW-WATER-0001",
          { blocked: true },
          "PATCH",
        )
      ).statusCode,
      200,
    );
    const blocked = await call(buyer.token, "/api/verify", {
      code: "VS-WORKFLOW-WATER-0001",
      idempotencyKey: randomUUID(),
    });
    assert.equal(blocked.json().verdict, "FAKE");
    const unknown = await call(buyer.token, "/api/verify", {
      code: "UNREGISTERED-WATER",
      idempotencyKey: randomUUID(),
    });
    assert.equal(unknown.json().verdict, "UNKNOWN");
  } finally {
    fetchMock.mock.restore();
    Object.assign(config, original);
  }
});
test("bulk batches create 5000 unique codes, paginate privately and roll back duplicate codes", async () => {
  const created = await send(
    "/api/batches",
    {
      productId: "sample-p1",
      number: "BULK-TEST-5000",
      quantity: 5000,
      manufactured: "2026-10-01",
      expires: "2029-10-01",
      type: "qr",
    },
    "manufacturer",
  );
  assert.equal(created.statusCode, 200, created.body);
  const batchId = created.json().id;
  assert.equal(await db.productCode.count({ where: { batchId } }), 5000);
  const page = await app.inject({
    url: `/api/manufacturer/codes?batchId=${batchId}`,
    headers: auth("manufacturer"),
  });
  assert.equal(page.statusCode, 200);
  assert.equal(page.json().items.length, 100);
  assert.ok(page.json().nextCursor);
  const other = await app.inject({
    url: `/api/manufacturer/codes?batchId=${batchId}`,
    headers: auth("foods"),
  });
  assert.equal(other.statusCode, 200);
  assert.equal(other.json().items.length, 0);
  const batchCount = await db.batch.count();
  const codeCount = await db.productCode.count();
  const duplicateImages = await Promise.all(
    ["NEW-TEST-CODE", "VS-EMZR-2026-0001"].map((value) =>
      uploadQr(value, tokens.manufacturer),
    ),
  );
  const collision = await send(
    "/api/batches",
    {
      productId: "sample-p1",
      number: "DUPLICATE-TEST",
      quantity: 2,
      manufactured: "2026-10-01",
      expires: "2029-10-01",
      type: "qr",
      qrImageIds: duplicateImages.map((image) => image.photoId),
    },
    "manufacturer",
  );
  assert.equal(collision.statusCode, 409);
  assert.equal(await db.batch.count(), batchCount);
  assert.equal(await db.productCode.count(), codeCount);
});

test("platform logins route buyer accounts to mobile and privileged accounts to web", async () => {
  for (const [account, surface] of [
    ["manufacturer", "mobile"],
    ["monitor", "mobile"],
    ["admin", "mobile"],
    ["consumer", "dashboard"],
    ["wholesaler", "dashboard"],
    ["manufacturer", "admin"],
    ["monitor", "admin"],
    ["consumer", "admin"],
  ]) {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-app-surface": surface },
      remoteAddress: "198.51.100.91",
      payload: {
        identifier: account + "@verysure.ng",
        password: process.env.SEED_PASSWORD,
      },
    });
    assert.equal(response.statusCode, 403, response.body);
  }
  const adminLogin = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    remoteAddress: "198.51.100.91",
    headers: { "x-app-surface": "admin" },
    payload: {
      identifier: "admin@verysure.ng",
      password: process.env.SEED_PASSWORD,
    },
  });
  assert.equal(adminLogin.statusCode, 200, adminLogin.body);
  const cookie = adminLogin.cookies.find((item) => item.name === "vs_session")!;
  assert.equal(
    (
      await app.inject({
        url: "/api/state",
        headers: {
          "x-app-surface": "admin",
          cookie: `vs_session=${cookie.value}`,
        },
      })
    ).statusCode,
    200,
  );
  assert.equal(
    (
      await app.inject({
        url: "/api/state",
        headers: { ...auth("manufacturer"), "x-app-surface": "admin" },
      })
    ).statusCode,
    403,
  );
  assert.equal(
    (
      await app.inject({
        method: "POST",
        url: "/api/auth/request-code",
        remoteAddress: "198.51.100.91",
        headers: { "x-app-surface": "admin" },
        payload: {},
      })
    ).statusCode,
    403,
  );
});

test("one Admin product registration enables paid batch draft submissions", async () => {
  const productInput = {
    name: "One-time registration water",
    category: "Water",
    unit: "500 ml",
    regulatory: "ONE-TIME-REG-001",
  };
  const created = await send("/api/products", productInput, "manufacturer");
  assert.equal(created.statusCode, 200, created.body);
  const product = created.json();
  assert.equal(product.registrationStatus, "pending");
  const payload = {
    productId: product.id,
    number: "AUTO-BATCH-001",
    quantity: 2,
    manufactured: "2026-11-01",
    expires: "2030-11-01",
    type: "qr",
  };
  assert.equal(
    (await send("/api/batches", payload, "manufacturer")).statusCode,
    409,
  );
  for (const actor of ["manufacturer", "monitor", "consumer"])
    assert.equal(
      (
        await send(
          `/api/admin/products/${product.id}/review`,
          { status: "approved" },
          actor,
        )
      ).statusCode,
      403,
    );
  assert.equal(
    (
      await send(
        `/api/admin/products/${product.id}/review`,
        { status: "rejected" },
        "admin",
      )
    ).statusCode,
    400,
  );
  assert.equal(
    (
      await send(
        `/api/admin/products/${product.id}/review`,
        { status: "rejected", reason: "Correct the registration number." },
        "admin",
      )
    ).statusCode,
    200,
  );
  assert.equal(
    (await send("/api/batches", payload, "manufacturer")).statusCode,
    409,
  );
  const resubmitted = await send(
    `/api/products/${product.id}`,
    { ...productInput, regulatory: "CORRECTED-REG-001" },
    "manufacturer",
    "PATCH",
  );
  assert.equal(resubmitted.statusCode, 200, resubmitted.body);
  assert.equal(
    (await db.product.findUniqueOrThrow({ where: { id: product.id } }))
      .registrationStatus,
    "pending",
  );
  const decisions = await Promise.all(
    [1, 2].map(() =>
      send(
        `/api/admin/products/${product.id}/review`,
        { status: "approved" },
        "admin",
      ),
    ),
  );
  assert.deepEqual(decisions.map((r) => r.statusCode).sort(), [200, 409]);
  const results = await Promise.all(
    [1, 2].map((n) =>
      send(
        "/api/batches",
        { ...payload, number: `AUTO-BATCH-${n}` },
        "manufacturer",
      ),
    ),
  );
  for (const result of results) {
    assert.equal(result.statusCode, 200, result.body);
    const batch = result.json();
    assert.equal(batch.approvalStatus, "pending");
    assert.equal(batch.reviewedBy, null);
    assert.equal(batch.reviewedAt, null);
    assert.equal(
      (
        await send(
          `/api/monitor/batches/${batch.id}/review`,
          { status: "approved" },
          "monitor",
        )
      ).statusCode,
      410,
    );
    const code = await db.productCode.findFirstOrThrow({
      where: { batchId: batch.id },
    });
    const scan = () =>
      send("/api/verify", { code: code.value, idempotencyKey: randomUUID() });
    assert.equal((await scan()).json().verdict, "UNKNOWN");
    await db.wallet.update({
      where: { userId: "104288" },
      data: { balanceKobo: 1000000 },
    });
    assert.equal(
      (
        await send(
          `/api/manufacturer/batches/${batch.id}/pay`,
          {},
          "manufacturer",
        )
      ).statusCode,
      200,
    );
    await submitAndApproveBatch(batch.id);
    assert.equal((await scan()).json().verdict, "GENUINE");
  }
  assert.equal(
    (
      await send(
        `/api/products/${product.id}`,
        productInput,
        "manufacturer",
        "PATCH",
      )
    ).statusCode,
    409,
  );
  assert.equal(
    await db.auditLog.count({
      where: { targetId: product.id, action: "product.registration.review" },
    }),
    2,
  );
});

test("existing QR images are decoded, stored and approved with case-sensitive URL values", async () => {
  const value = "https://example.test/product/CaseSensitive-Item";
  const upload = await uploadQr(value, tokens.manufacturer);
  assert.equal(upload.value, value);
  const stored = await db.photo.findUniqueOrThrow({
    where: { id: upload.photoId },
  });
  assert.ok(stored.data?.length);
  assert.equal(stored.qrValue, value);
  const payload = {
    productId: "sample-p1",
    number: "IMPORTED-QR-TEST",
    quantity: 1,
    manufactured: "2026-11-01",
    expires: "2028-11-01",
    qrImageIds: [upload.photoId],
  };
  const batch = await send("/api/batches", payload, "manufacturer");
  assert.equal(batch.statusCode, 200, batch.body);
  const record = await db.productCode.findUniqueOrThrow({ where: { value } });
  assert.equal(record.photoId, upload.photoId);
  assert.equal(
    (
      await send(
        `/api/monitor/batches/${batch.json().id}/review`,
        { status: "approved" },
        "monitor",
      )
    ).statusCode,
    410,
  );
  await db.wallet.update({
    where: { userId: "104288" },
    data: { balanceKobo: 1000000 },
  });
  assert.equal(
    (
      await send(
        `/api/manufacturer/batches/${batch.json().id}/pay`,
        {},
        "manufacturer",
      )
    ).statusCode,
    200,
  );
  await submitAndApproveBatch(batch.json().id);
  const result = await send("/api/verify", {
    code: value,
    idempotencyKey: randomUUID(),
  });
  assert.equal(result.json().verdict, "GENUINE");
  assert.equal(result.json().chargedKobo, 0);
  assert.equal(
    (
      await send("/api/verify", {
        code: value.toUpperCase(),
        idempotencyKey: randomUUID(),
      })
    ).json().verdict,
    "UNKNOWN",
  );
  const legacy = await send("/api/verify", {
    code: "6151234567891",
    idempotencyKey: randomUUID(),
  });
  assert.equal(legacy.json().verdict, "GENUINE");
});

test("unregistered certifying body cannot register, be provisioned, sign in or use an old session", async () => {
  const forbiddenAgency = await app.inject({
    method: "POST",
    remoteAddress: "198.51.100.70",
    url: "/api/auth/request-code",
    payload: {
      name: "Unsupported agency",
      email: "unsupported-manufacturer@example.test",
      phone: "08099998888",
      password: "Example-password-123",
      address: "Test address",
      role: "manufacturer",
      company: "Test Company",
      rc: "TEST-REMOVED-AGENCY",
      category: "Food",
      agency: "UNREGISTERED",
    },
  });
  assert.equal(forbiddenAgency.statusCode, 400);
  const officer = await send(
    "/api/admin/monitor-users",
    {
      id: "799998",
      name: "Removed officer",
      email: "removed-officer@example.test",
      phone: "08099998887",
      password: "Example-password-123",
      address: "Test address",
      organization: "UNREGISTERED",
    },
    "admin",
  );
  assert.equal(officer.statusCode, 400);
  const legacy = await db.user.create({
    data: {
      id: "799999",
      name: "Legacy officer test fixture",
      email: "legacy-officer@example.test",
      phone: "08099998886",
      passwordHash: await hashPassword("Example-password-123"),
      address: "Test fixture",
      role: "monitor",
      organization: "UNREGISTERED",
      wallet: { create: {} },
    },
  });
  const login = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { identifier: legacy.email, password: "Example-password-123" },
  });
  assert.equal(login.statusCode, 403);
  const { tokenHash } = await import("../src/security.js");
  const token = randomUUID();
  await db.session.create({
    data: {
      tokenHash: tokenHash(token),
      userId: legacy.id,
      expiresAt: new Date(Date.now() + 60000),
    },
  });
  assert.equal(
    (
      await app.inject({
        url: "/api/state",
        headers: { authorization: `Bearer ${token}` },
      })
    ).statusCode,
    403,
  );
});

test("manufacturer activation charges the quoted fee once and keeps buyer verification free", async () => {
  const batchInput = {
    productId: "sample-p1",
    number: "BILLING-TEST-001",
    quantity: 2,
    manufactured: "2026-11-01",
    expires: "2028-11-01",
  };
  const created = await send("/api/batches", batchInput, "manufacturer");
  assert.equal(created.statusCode, 200, created.body);
  const batch = created.json();
  assert.equal(batch.activationFeeKobo, 100000);
  const payPath = `/api/manufacturer/batches/${batch.id}/pay`;
  assert.equal(batch.approvalStatus, "pending");
  assert.equal(
    (
      await send(
        `/api/monitor/batches/${batch.id}/review`,
        { status: "approved" },
        "monitor",
      )
    ).statusCode,
    410,
  );
  for (const account of ["consumer", "wholesaler", "monitor", "admin"])
    assert.equal((await send(payPath, {}, account)).statusCode, 403);
  assert.equal((await send(payPath, {}, "foods")).statusCode, 404);
  assert.equal(
    (await send(payPath, { amountKobo: 1 }, "manufacturer")).statusCode,
    400,
  );
  const code = await db.productCode.findFirstOrThrow({
    where: { batchId: batch.id },
  });
  const scan = () =>
    send(
      "/api/verify",
      { code: code.value, idempotencyKey: randomUUID() },
      "wholesaler",
    );
  assert.equal((await scan()).json().verdict, "UNKNOWN");
  await db.wallet.update({
    where: { userId: "104288" },
    data: { balanceKobo: 99999 },
  });
  assert.equal((await send(payPath, {}, "manufacturer")).statusCode, 402);
  assert.equal(
    await db.walletTransaction.count({ where: { reference: batch.id } }),
    0,
  );
  assert.equal(
    (await db.batch.findUniqueOrThrow({ where: { id: batch.id } })).paidAt,
    null,
  );
  await db.wallet.update({
    where: { userId: "104288" },
    data: { balanceKobo: 100000 },
  });
  const oldFee = config.MANUFACTURER_BATCH_FEE_KOBO;
  config.MANUFACTURER_BATCH_FEE_KOBO = 200000;
  try {
    const responses = await Promise.all(
      Array.from({ length: 6 }, () => send(payPath, {}, "manufacturer")),
    );
    assert.ok(responses.every((response) => response.statusCode === 200));
    assert.equal(
      responses.filter((response) => !response.json().alreadyPaid).length,
      1,
    );
    assert.equal(
      (await db.wallet.findUniqueOrThrow({ where: { userId: "104288" } }))
        .balanceKobo,
      0,
    );
    const entries = await db.walletTransaction.findMany({
      where: { reference: batch.id },
    });
    assert.equal(entries.length, 1);
    assert.equal(entries[0].amountKobo, -100000);
    assert.ok(
      (await db.batch.findUniqueOrThrow({ where: { id: batch.id } })).paidAt,
    );
    await submitAndApproveBatch(batch.id);
    const result = await scan();
    assert.equal(result.json().verdict, "GENUINE");
    assert.equal(result.json().chargedKobo, 0);
    const future = await send(
      "/api/batches",
      { ...batchInput, number: "BILLING-FUTURE-002" },
      "manufacturer",
    );
    assert.equal(future.json().activationFeeKobo, 200000);
  } finally {
    config.MANUFACTURER_BATCH_FEE_KOBO = oldFee;
  }
});

test("first-admin bootstrap requires explicit promotion and preserves registered account data", async () => {
  const email = "workflow-consumer@example.com";
  const before = await db.user.findUniqueOrThrow({
    where: { email },
    include: { wallet: true },
  });
  const sessions = await db.session.count({ where: { userId: before.id } });
  assert.ok(sessions > 0);
  await assert.rejects(bootstrapAdmin(email, false), /Explicit/);
  await assert.rejects(
    bootstrapAdmin(email, true),
    /administrator already exists/,
  );
  assert.equal(
    (await db.user.findUniqueOrThrow({ where: { email } })).role,
    "consumer",
  );
  // Change only disposable fixtures in the guarded local test database.
  await db.user.update({
    where: { id: "104290" },
    data: { role: "consumer", isSuperAdmin: false },
  });
  await bootstrapAdmin(email, true);
  const after = await db.user.findUniqueOrThrow({
    where: { email },
    include: { wallet: true },
  });
  assert.equal(after.role, "admin");
  assert.equal(after.passwordHash, before.passwordHash);
  assert.deepEqual(after.wallet, before.wallet);
  assert.equal(await db.session.count({ where: { userId: before.id } }), 0);
  await bootstrapAdmin(email, true);
  assert.equal(
    await db.auditLog.count({
      where: { targetId: before.id, action: "bootstrap.first-admin" },
    }),
    1,
  );
  await db.user.update({
    where: { id: "104290" },
    data: { role: "admin", isSuperAdmin: true },
  });
  await db.user.update({
    where: { id: before.id },
    data: { role: before.role, isSuperAdmin: false },
  });
});

test("web company evidence, rejection/resubmission, product management, QR review and reports connect across roles", async () => {
  const password = "Web-workflow-test-2026";
  const manufacturerId = "620001";
  await db.user.create({
    data: {
      id: manufacturerId,
      name: "Web workflow owner",
      email: "web-workflow@example.test",
      phone: "08062000001",
      passwordHash: await hashPassword(password),
      address: "Test address",
      role: "manufacturer",
      company: "Web Water",
      wallet: { create: {} },
      manufacturer: {
        create: { name: "Web Water", rc: "RC-WEB-WORKFLOW", category: "Water" },
      },
    },
  });
  const origin = config.CORS_ORIGINS.split(",")[0].trim();
  async function browser(email: string, secret: string) {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      remoteAddress: "198.51.100.80",
      headers: { origin, "x-app-surface": "dashboard" },
      payload: { identifier: email, password: secret },
    });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.json().token, undefined);
    const cookie = response.cookies.find((item) => item.name === "vs_session")!;
    assert.ok(cookie.httpOnly);
    return {
      cookie: `vs_session=${cookie.value}`,
      origin,
      "x-app-surface": "dashboard",
    };
  }
  const owner = await browser("web-workflow@example.test", password);
  const officer = await browser(
    "monitor@verysure.ng",
    process.env.SEED_PASSWORD!,
  );
  const administrator = await browser(
    "admin@verysure.ng",
    process.env.SEED_PASSWORD!,
  );
  assert.equal(
    (
      await app.inject({
        method: "PATCH",
        url: "/api/admin/users/104287",
        headers: administrator,
        payload: { status: "active" },
      })
    ).statusCode,
    200,
  );
  const call = (
    url: string,
    payload: unknown,
    headers = owner,
    method: "POST" | "PATCH" | "DELETE" = "POST",
  ) =>
    app.inject({
      method,
      url,
      headers,
      ...(payload === undefined
        ? {}
        : { payload: payload as Record<string, unknown> }),
    });
  async function photo(headers: Record<string, string>) {
    const sharp = (await import("sharp")).default;
    const bytes = await sharp({
      create: { width: 40, height: 40, channels: 3, background: "#247354" },
    })
      .png()
      .toBuffer();
    const boundary = randomUUID();
    const response = await app.inject({
      method: "POST",
      url: "/api/photos",
      headers: {
        ...headers,
        "content-type": `multipart/form-data; boundary=${boundary}`,
      },
      payload: Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="reference.png"\r\nContent-Type: image/png\r\n\r\n`,
        ),
        bytes,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]),
    });
    assert.equal(response.statusCode, 200, response.body);
    return response.json() as { photoId: string; url: string };
  }
  const document = await photo(owner);
  let response = await call("/api/manufacturer/application", {
    name: "Web Water",
    rc: "RC-WEB-WORKFLOW",
    category: "Water",
    documentPhotoIds: [document.photoId],
  });
  assert.equal(response.statusCode, 200, response.body);
  const pending = (
    await app.inject({ url: "/api/state", headers: administrator })
  ).json();
  const application = pending.manufacturers.find(
    (item: any) => item.id === manufacturerId,
  );
  assert.equal(application.documents.length, 1);
  const pictureLink = new URL(application.documents[0]);
  assert.equal(
    (await app.inject({ url: pictureLink.pathname + pictureLink.search }))
      .statusCode,
    200,
  );
  response = await call(
    `/api/admin/manufacturers/${manufacturerId}/review`,
    { status: "rejected", reason: "Correct company name" },
    administrator,
  );
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(
    (await call("/api/products", { name: "Blocked" })).statusCode,
    403,
  );
  response = await call("/api/manufacturer/application", {
    name: "Web Water Limited",
    rc: "RC-WEB-WORKFLOW",
    category: "Water",
    documentPhotoIds: [document.photoId],
  });
  assert.equal(response.statusCode, 200, response.body);
  response = await call(
    `/api/admin/manufacturers/${manufacturerId}/review`,
    { status: "approved" },
    administrator,
  );
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(
    (
      await call("/api/manufacturer/application", {
        name: "Changed",
        rc: "RC-WEB-WORKFLOW",
        category: "Water",
      })
    ).statusCode,
    409,
  );
  const details = {
    name: "Client test water",
    category: "Water",
    description: "Test-only bottled water",
    unit: "500 ml bottle",
    regulatory: "TEST-NAFDAC",
    sizeValue: "500",
    sizeUnit: "ml",
    country: "Nigeria",
    ingredients: [{ name: "Water", quantity: "500", unit: "ml" }],
    allergens: "None declared",
    specialChemicals: "Test declaration",
    referencePhotoIds: [document.photoId],
  };
  const foreign = await photo(auth("consumer"));
  assert.equal(
    (
      await call("/api/products", {
        ...details,
        referencePhotoIds: [foreign.photoId],
      })
    ).statusCode,
    400,
  );
  response = await call("/api/products", details);
  assert.equal(response.statusCode, 200, response.body);
  const product = response.json();
  response = await call(
    `/api/products/${product.id}`,
    { ...details, description: "Corrected before batch submission" },
    owner,
    "PATCH",
  );
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(
    (await send(`/api/products/${product.id}`, details, "foods", "PATCH"))
      .statusCode,
    404,
  );
  assert.equal(
    (await call(`/api/products/${product.id}`, details, administrator, "PATCH"))
      .statusCode,
    403,
  );
  const draft = (
    await call("/api/products", { ...details, name: "Draft to delete" })
  ).json();
  assert.equal(
    (await call(`/api/products/${draft.id}`, undefined, owner, "DELETE"))
      .statusCode,
    200,
  );
  assert.equal(
    (
      await call(
        `/api/admin/products/${product.id}/review`,
        { status: "approved" },
        administrator,
      )
    ).statusCode,
    200,
  );
  response = await call("/api/batches", {
    productId: product.id,
    number: "WEB-WORKFLOW-BATCH",
    quantity: 2,
    manufactured: "2026-11-01",
    expires: "2028-11-01",
  });
  assert.equal(response.statusCode, 200, response.body);
  const batch = response.json();
  // This test deliberately exempts its own fixture from billing; payment behaviour is unchanged.
  await db.batch.update({
    where: { id: batch.id },
    data: { activationFeeKobo: 0 },
  });
  await submitAndApproveBatch(batch.id, owner);
  const code = await db.productCode.findFirstOrThrow({
    where: { batchId: batch.id },
  });
  response = await send("/api/verify", {
    code: code.value,
    idempotencyKey: randomUUID(),
  });
  assert.equal(response.json().verdict, "GENUINE");
  assert.equal(
    (await call(`/api/products/${product.id}`, details, owner, "PATCH"))
      .statusCode,
    409,
  );
  assert.equal(
    (await call(`/api/products/${product.id}`, undefined, owner, "DELETE"))
      .statusCode,
    409,
  );
  assert.equal(
    (
      await call(
        `/api/monitor/batches/${batch.id}/review`,
        { status: "approved" },
        administrator,
      )
    ).statusCode,
    403,
  );
  response = await call(
    `/api/monitor/batches/${batch.id}/review`,
    { status: "approved" },
    officer,
  );
  assert.equal(response.statusCode, 410, response.body);
  for (const role of ["consumer", "retailer", "wholesaler"]) {
    const login = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      remoteAddress: "198.51.100.81",
      headers: { "x-app-surface": "mobile", "x-client-type": "native" },
      payload: {
        identifier: `${role}@verysure.ng`,
        password: process.env.SEED_PASSWORD,
      },
    });
    assert.equal(login.statusCode, 200, login.body);
    tokens[role] = login.json().token;
    response = await send(
      "/api/verify",
      { code: code.value, idempotencyKey: randomUUID() },
      role,
    );
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.json().verdict, "GENUINE");
    assert.equal(response.json().chargedKobo, 0);
    assert.equal(response.json().details.product.country, "Nigeria");
    assert.equal(
      response.json().details.product.ingredients[0].quantity,
      "500",
    );
    assert.equal(response.json().details.product.referencePhotos.length, 1);
    assert.equal(response.json().details.product.manufacturer, undefined);
    const history = (
      await app.inject({ url: "/api/history", headers: auth(role) })
    ).json();
    assert.equal(
      history.items.find((item: any) => item.id === response.json().id).details
        .product.country,
      "Nigeria",
    );
  }
  response = await send("/api/reports", {
    product: details.name,
    code: code.value,
    description: "The bottle seal looks broken.",
    photoId: foreign.photoId,
  });
  assert.equal(response.statusCode, 200, response.body);
  const reportId = response.json().id;
  const inbox = (
    await app.inject({ url: "/api/state", headers: administrator })
  ).json();
  assert.ok(inbox.reports.find((item: any) => item.id === reportId).photo);
  response = await call(
    `/api/reports/${reportId}/status`,
    {
      status: "investigating",
      note: "Internal evidence assessment",
      assignedToId: "104289",
    },
    administrator,
    "PATCH",
  );
  assert.equal(response.statusCode, 200, response.body);
  const privateHistory = (
    await app.inject({
      url: `/api/reports/${reportId}/history`,
      headers: administrator,
    })
  ).json();
  assert.equal(privateHistory.items[0].note, "Internal evidence assessment");
  const publicHistory = (
    await app.inject({
      url: `/api/reports/${reportId}/history`,
      headers: auth("consumer"),
    })
  ).json();
  assert.equal(publicHistory.items[0].note, undefined);
  assert.equal(publicHistory.items[0].assignedToId, undefined);
  assert.equal(
    (
      await app.inject({
        url: `/api/reports/${reportId}/history`,
        headers: owner,
      })
    ).statusCode,
    404,
  );
  assert.equal(
    (
      await call(
        `/api/reports/${reportId}/status`,
        { status: "investigating", assignedToId: "104286" },
        administrator,
        "PATCH",
      )
    ).statusCode,
    400,
  );
  assert.equal(
    (
      await call(
        `/api/reports/${reportId}/status`,
        { status: "resolved" },
        administrator,
        "PATCH",
      )
    ).statusCode,
    200,
  );
  assert.equal(
    (
      await call(
        `/api/reports/${reportId}/status`,
        {
          status: "investigating",
          expectedStatus: "investigating",
          note: "Stale update must not reopen the case",
        },
        administrator,
        "PATCH",
      )
    ).statusCode,
    409,
  );
  const buyerState = (
    await app.inject({ url: "/api/state", headers: auth("consumer") })
  ).json();
  assert.equal(
    buyerState.reports.find((item: any) => item.id === reportId).status,
    "resolved",
  );
  assert.equal(
    buyerState.manufacturers.find((item: any) => item.id === manufacturerId)
      .documents,
    undefined,
  );
  assert.ok(
    buyerState.notifications.some(
      (item: any) => item.title === "Report status updated",
    ),
  );
  const analytics = await app.inject({
    url: "/api/analytics?days=30",
    headers: owner,
  });
  assert.equal(analytics.statusCode, 200, analytics.body);
  assert.equal(analytics.json().scans, 4);
  assert.equal(analytics.json().products, 1);
  assert.deepEqual(analytics.json().reports, []);
  assert.equal(
    analytics
      .json()
      .daily.reduce((sum: number, day: any) => sum + day.count, 0),
    4,
  );
  assert.equal(
    (await app.inject({ url: "/api/analytics", headers: auth("consumer") }))
      .statusCode,
    403,
  );
  assert.equal(
    (await app.inject({ url: "/api/admin/audit", headers: officer }))
      .statusCode,
    403,
  );
  const audit = await app.inject({
    url: "/api/admin/audit?search=manufacturer.resubmit",
    headers: administrator,
  });
  assert.equal(audit.statusCode, 200, audit.body);
  assert.ok(
    audit.json().items.some((item: any) => item.targetId === manufacturerId),
  );
  const directory = await app.inject({
    url: "/api/admin/users?search=web-workflow&role=manufacturer",
    headers: administrator,
  });
  assert.equal(directory.statusCode, 200, directory.body);
  assert.equal(directory.json().total, 1);
  assert.equal(directory.json().items[0].passwordHash, undefined);
  const suspendedDirectory = await app.inject({
    url: "/api/admin/users?search=web-workflow&status=suspended",
    headers: administrator,
  });
  assert.equal(suspendedDirectory.statusCode, 200, suspendedDirectory.body);
  assert.equal(suspendedDirectory.json().total, 0);
  assert.equal(
    (
      await call(
        `/api/admin/users/${manufacturerId}`,
        { status: "suspended" },
        administrator,
        "PATCH",
      )
    ).statusCode,
    200,
  );
  const filteredDirectory = (
    await app.inject({
      url: "/api/admin/users?search=web-workflow&role=manufacturer&status=suspended",
      headers: administrator,
    })
  ).json();
  assert.equal(filteredDirectory.total, 1);
  assert.equal(filteredDirectory.items[0].status, "suspended");
  assert.equal(
    (
      await call(
        `/api/admin/users/${manufacturerId}`,
        { status: "active" },
        administrator,
        "PATCH",
      )
    ).statusCode,
    200,
  );
  assert.equal(
    (await app.inject({ url: "/api/state", headers: owner })).statusCode,
    401,
    "Suspension revokes the old browser session even after reactivation",
  );
  Object.assign(owner, await browser("web-workflow@example.test", password));
  const retiredDirectory = await app.inject({
    url: "/api/admin/users?search=legacy-officer@example.test&role=monitor",
    headers: administrator,
  });
  assert.equal(retiredDirectory.statusCode, 200, retiredDirectory.body);
  assert.equal(retiredDirectory.json().total, 0);
  assert.equal(
    (
      await app.inject({
        url: "/api/admin/users?status=unknown",
        headers: administrator,
      })
    ).statusCode,
    400,
  );
  assert.equal(
    (await app.inject({ url: "/api/admin/users", headers: owner })).statusCode,
    403,
  );
  assert.equal(
    (
      await app.inject({
        url: "/api/photos/" + document.photoId + "/link",
        headers: auth("consumer"),
      })
    ).statusCode,
    404,
  );
  assert.equal(
    (
      await app.inject({
        url: "/api/photos/" + document.photoId + "/link",
        headers: owner,
      })
    ).statusCode,
    200,
  );
  const directoryFixtures = Array.from({ length: 55 }, (_, i) => ({
    id: String(630000 + i),
    name: `Directory pagination ${i}`,
    email: `directory-page-${i}@example.test`,
    phone: `0806300${String(i).padStart(4, "0")}`,
    passwordHash: "unused-test-fixture",
    address: "Test fixture",
    role: "consumer" as const,
  }));
  await db.user.createMany({ data: directoryFixtures });
  const page1 = (
    await app.inject({
      url: "/api/admin/users?search=directory-page-",
      headers: administrator,
    })
  ).json();
  assert.equal(page1.total, 55);
  assert.equal(page1.items.length, 50);
  assert.ok(page1.nextCursor);
  const page2 = (
    await app.inject({
      url: `/api/admin/users?search=directory-page-&cursor=${page1.nextCursor}`,
      headers: administrator,
    })
  ).json();
  assert.equal(page2.items.length, 5);
  assert.equal(page2.nextCursor, null);
  assert.equal(
    new Set([...page1.items, ...page2.items].map((item) => item.id)).size,
    55,
  );
  await db.user.deleteMany({
    where: { id: { in: directoryFixtures.map((item) => item.id) } },
  });
});

test("Admin screens provision a real officer and connect company review, scans, reports, adverts and audit", async () => {
  const origin = config.CORS_ORIGINS.split(",")[0].trim();
  async function browser(
    identifier: string,
    password: string,
    surface = "dashboard",
  ) {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      remoteAddress: "198.51.100.151",
      headers: { "x-app-surface": surface, origin },
      payload: { identifier, password },
    });
    assert.equal(response.statusCode, 200, response.body);
    return {
      cookie: `vs_session=${response.cookies.find((item) => item.name === "vs_session")!.value}`,
      origin,
      "x-app-surface": surface,
    };
  }
  const admin = await browser(
    "admin@verysure.ng",
    process.env.SEED_PASSWORD!,
    "admin",
  );
  const command = (
    url: string,
    payload: unknown,
    headers = admin,
    method: "POST" | "PATCH" = "POST",
  ) =>
    app.inject({
      method,
      url,
      headers,
      payload: payload as Record<string, unknown>,
    });
  for (const endpoint of [
    "overview",
    "manufacturers",
    "verifications",
    "reports",
    "adverts",
  ]) {
    const response = await app.inject({
      url: `/api/admin/${endpoint}`,
      headers: admin,
    });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(
      (
        await app.inject({
          url: `/api/admin/${endpoint}`,
          headers: auth("consumer"),
        })
      ).statusCode,
      403,
    );
  }
  const overview = (
    await app.inject({ url: "/api/admin/overview", headers: admin })
  ).json();
  assert.equal(overview.counts.users, await db.user.count());
  const officerPassword = "Officer-workflow-2026";
  const created = await command("/api/admin/monitor-users", {
    name: "Operational Reviewer",
    email: "operational-officer@example.test",
    phone: "08067770001",
    address: "Test review office",
    password: officerPassword,
  });
  assert.equal(created.statusCode, 200, created.body);
  assert.match(created.json().id, /^\d{6}$/);
  assert.equal(created.json().role, "monitor");
  assert.equal(created.json().organization, "NAFDAC");
  assert.equal(created.json().passwordHash, undefined);
  const officer = await browser(
    "operational-officer@example.test",
    officerPassword,
  );
  assert.equal(
    (
      await command(
        "/api/auth/change-password",
        {
          currentPassword: officerPassword,
          newPassword: "Operational-private-2026",
          confirmPassword: "Operational-private-2026",
        },
        officer,
      )
    ).statusCode,
    200,
  );
  const originalOtp = config.OTP_PROVIDER;
  config.OTP_PROVIDER = "demo";
  let company: { cookie: string; origin: string; "x-app-surface": string };
  let companyId: string;
  try {
    const registration = await app.inject({
      method: "POST",
      url: "/api/auth/request-code",
      remoteAddress: "198.51.100.152",
      headers: { "x-app-surface": "dashboard" },
      payload: {
        name: "Operational Company Owner",
        email: "operational-company@example.test",
        phone: "08067770002",
        password: "Company-workflow-2026",
        address: "Test company address",
        role: "manufacturer",
        company: "Operational Water Company",
        rc: "RC-OPERATIONAL-TEST",
        category: "Water",
        agency: "NAFDAC",
      },
    });
    assert.equal(registration.statusCode, 200, registration.body);
    const registered = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      headers: { "x-app-surface": "dashboard", origin },
      payload: {
        challengeId: registration.json().challengeId,
        code: registration.json().demoCode,
      },
    });
    assert.equal(registered.statusCode, 200, registered.body);
    companyId = registered.json().userId;
    company = {
      cookie: `vs_session=${registered.cookies.find((item) => item.name === "vs_session")!.value}`,
      origin,
      "x-app-surface": "dashboard",
    };
  } finally {
    config.OTP_PROVIDER = originalOtp;
  }
  const companies = (
    await app.inject({
      url: "/api/admin/manufacturers?search=Operational&status=pending",
      headers: admin,
    })
  ).json();
  assert.equal(companies.total, 1);
  assert.equal(
    companies.items[0].user.email,
    "operational-company@example.test",
  );
  assert.equal(companies.items[0].user.passwordHash, undefined);
  assert.equal(
    (
      await command(
        `/api/admin/manufacturers/${companyId!}/review`,
        { status: "approved" },
        admin,
      )
    ).statusCode,
    200,
  );
  const product = await command(
    "/api/products",
    {
      name: "Operational water product",
      category: "Water",
      unit: "500 ml",
      regulatory: "TEST-OPERATIONAL",
      sizeValue: "500",
      sizeUnit: "ml",
      country: "Nigeria",
    },
    company!,
  );
  assert.equal(product.statusCode, 200, product.body);
  assert.equal(
    (
      await command(
        `/api/admin/products/${product.json().id}/review`,
        { status: "approved" },
        admin,
      )
    ).statusCode,
    200,
  );
  const batch = await command(
    "/api/batches",
    {
      productId: product.json().id,
      number: "OPERATIONAL-BATCH-TEST",
      quantity: 1,
      manufactured: "2026-11-01",
      expires: "2028-11-01",
    },
    company!,
  );
  assert.equal(batch.statusCode, 200, batch.body);
  // Fee-exempt fixture: this verifies the non-payment journey only.
  await db.batch.update({
    where: { id: batch.json().id },
    data: { activationFeeKobo: 0 },
  });
  assert.equal(
    (
      await command(
        `/api/monitor/batches/${batch.json().id}/review`,
        { status: "approved" },
        officer,
      )
    ).statusCode,
    410,
  );
  await submitAndApproveBatch(batch.json().id, company!);
  const code = await db.productCode.findFirstOrThrow({
    where: { batchId: batch.json().id },
  });
  assert.equal(
    (
      await send("/api/verify", {
        code: code.value,
        idempotencyKey: randomUUID(),
      })
    ).json().verdict,
    "GENUINE",
  );
  const scans = await app.inject({
    url: "/api/admin/verifications?search=Operational&verdict=GENUINE",
    headers: admin,
  });
  assert.equal(scans.statusCode, 200, scans.body);
  assert.equal(scans.json().total, 1);
  assert.equal(scans.json().items[0].user.name, "Ada Okafor");
  const submitted = await send("/api/reports", {
    product: "Operational product concern",
    code: code.value,
    description: "The seal appears damaged on the supplied bottle.",
  });
  assert.equal(submitted.statusCode, 200, submitted.body);
  const reports = (
    await app.inject({
      url: "/api/admin/reports?search=Operational&status=open",
      headers: admin,
    })
  ).json();
  assert.equal(reports.total, 1);
  assert.equal(reports.items[0].user.name, "Ada Okafor");
  assert.equal(
    (
      await command(
        `/api/reports/${submitted.json().id}/status`,
        {
          status: "investigating",
          expectedStatus: "open",
          assignedToId: created.json().id,
          note: "Reviewing the submitted concern",
        },
        admin,
        "PATCH",
      )
    ).statusCode,
    200,
  );
  const investigator = (
    await app.inject({ url: "/api/state", headers: officer })
  ).json();
  assert.ok(
    investigator.notifications.some(
      (item: any) => item.title === "Product report assigned",
    ),
  );
  const advert = await command("/api/admin/adverts", {
    title: "Operational announcement",
    body: "Inspect the product record before purchase.",
  });
  assert.equal(advert.statusCode, 200, advert.body);
  assert.equal(
    (
      await command(
        `/api/admin/adverts/${advert.json().id}`,
        {
          title: "Operational edited announcement",
          body: "Updated message",
          active: false,
        },
        admin,
        "PATCH",
      )
    ).statusCode,
    200,
  );
  const adverts = (
    await app.inject({
      url: "/api/admin/adverts?search=Operational&status=inactive",
      headers: admin,
    })
  ).json();
  assert.equal(adverts.total, 1);
  assert.equal(adverts.items[0].body, "Updated message");
  assert.ok(
    !(await app.inject({ url: "/api/state", headers: auth("consumer") }))
      .json()
      .adverts.some((item: any) => item.id === advert.json().id),
  );
  const audits = (
    await app.inject({
      url: "/api/admin/audit?search=advert.update",
      headers: admin,
    })
  ).json();
  assert.ok(
    audits.items.some((item: any) => item.targetId === advert.json().id),
  );
  for (const endpoint of [
    "manufacturers?status=invalid",
    "reports?status=invalid",
    "verifications?verdict=invalid",
    "adverts?status=invalid",
  ])
    assert.equal(
      (await app.inject({ url: `/api/admin/${endpoint}`, headers: admin }))
        .statusCode,
      400,
    );
});

test("NAFDAC first login requires password setup, blocks workspace access and revokes other sessions", async () => {
  const origin = config.CORS_ORIGINS.split(",")[0].trim();
  const initial = "Temporary-officer-2026";
  const created = await send(
    "/api/admin/monitor-users",
    {
      name: "Password Setup Officer",
      email: "password-officer@example.test",
      phone: "08067770081",
      address: "Test office",
      password: initial,
    },
    "admin",
  );
  assert.equal(created.statusCode, 200, created.body);
  assert.equal(created.json().mustChangePassword, true);
  async function login(password: string) {
    return app.inject({
      method: "POST",
      url: "/api/auth/login",
      remoteAddress: "198.51.100.180",
      headers: { origin, "x-app-surface": "dashboard" },
      payload: { identifier: "password-officer@example.test", password },
    });
  }
  function session(response: Awaited<ReturnType<typeof login>>) {
    return {
      origin,
      cookie: `vs_session=${response.cookies.find((item) => item.name === "vs_session")!.value}`,
      "x-app-surface": "dashboard",
    };
  }
  const firstLogin = await login(initial),
    secondLogin = await login(initial);
  assert.equal(firstLogin.statusCode, 200, firstLogin.body);
  assert.equal(secondLogin.statusCode, 200, secondLogin.body);
  const first = session(firstLogin),
    second = session(secondLogin);
  const before = await app.inject({ url: "/api/state", headers: first });
  assert.equal(before.statusCode, 200, before.body);
  assert.equal(before.json().users.length, 1);
  assert.equal(before.json().users[0].mustChangePassword, true);
  assert.equal(before.json().users[0].passwordHash, undefined);
  assert.deepEqual(before.json().manufacturers, []);
  assert.deepEqual(before.json().reports, []);
  for (const url of [
    "/api/history",
    "/api/workspace/products",
    "/api/reports/assignees",
    "/api/workspace/overview",
    "/api/workspace/products",
    "/api/workspace/batches",
    "/api/monitor/manufacturers",
    "/api/monitor/reports",
  ]) {
    const restricted = await app.inject({ url, headers: first });
    assert.equal(restricted.statusCode, 403, restricted.body);
    assert.equal(restricted.json().code, "PASSWORD_CHANGE_REQUIRED");
  }
  const update = (
    currentPassword: string,
    newPassword: string,
    confirmPassword = newPassword,
  ) =>
    app.inject({
      method: "POST",
      url: "/api/auth/change-password",
      remoteAddress: "198.51.100.180",
      headers: first,
      payload: { currentPassword, newPassword, confirmPassword },
    });
  assert.equal(
    (await update("wrong-current-password", "Officer-private-2026")).statusCode,
    403,
  );
  assert.equal((await update(initial, "short")).statusCode, 400);
  assert.equal(
    (await update(initial, "Officer-private-2026", "Officer-mismatch-2026"))
      .statusCode,
    400,
  );
  assert.equal((await update(initial, initial)).statusCode, 400);
  const changed = await update(initial, "Officer-private-2026");
  assert.equal(changed.statusCode, 200, changed.body);
  assert.equal(
    (await app.inject({ url: "/api/state", headers: second })).statusCode,
    401,
  );
  const unlocked = await app.inject({ url: "/api/state", headers: first });
  assert.equal(unlocked.statusCode, 200, unlocked.body);
  assert.equal(
    unlocked.json().users.find((user: any) => user.id === created.json().id)
      .mustChangePassword,
    false,
  );
  assert.equal(
    (await app.inject({ url: "/api/workspace/products", headers: first }))
      .statusCode,
    200,
  );
  assert.equal((await login(initial)).statusCode, 401);
  const newLogin = await login("Officer-private-2026");
  assert.equal(newLogin.statusCode, 200, newLogin.body);
  const later = await update("Officer-private-2026", "Officer-private-2027");
  assert.equal(later.statusCode, 200, later.body);
  assert.equal(
    (await app.inject({ url: "/api/state", headers: session(newLogin) }))
      .statusCode,
    401,
  );
  const raced = await Promise.all([
    update("Officer-private-2027", "Officer-final-a-2028"),
    update("Officer-private-2027", "Officer-final-b-2028"),
  ]);
  assert.deepEqual(
    raced.map((response) => response.statusCode).sort(),
    [200, 403],
  );
  const audits = await db.auditLog.findMany({
    where: { actorId: created.json().id, action: "password.change" },
  });
  assert.equal(audits.length, 3);
  assert.ok(audits.every((item) => item.details === null));
});

test("login limits isolate accounts sharing a network while keeping an IP-wide cap", async () => {
  for (let attempt = 0; attempt < 10; attempt++) {
    const result = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      remoteAddress: "198.51.100.20",
      payload: {
        identifier: "limited@example.com",
        password: "Incorrect-password",
      },
    });
    assert.equal(result.statusCode, 401, result.body);
  }
  const blocked = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    remoteAddress: "198.51.100.20",
    payload: {
      identifier: " LIMITED@example.com ",
      password: "Incorrect-password",
    },
  });
  assert.equal(blocked.statusCode, 429);
  const other = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    remoteAddress: "198.51.100.20",
    headers: { "x-client-type": "native" },
    payload: {
      identifier: "manufacturer@verysure.ng",
      password: process.env.SEED_PASSWORD,
    },
  });
  assert.equal(other.statusCode, 200, other.body);
  for (let attempt = 0; attempt < 61; attempt++) {
    const result = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      remoteAddress: "198.51.100.21",
      payload: {
        identifier: `ip-limit-${attempt}@example.com`,
        password: "Incorrect-password",
      },
    });
    assert.equal(result.statusCode, attempt === 60 ? 429 : 401, result.body);
  }
});

test("partner dashboards use paginated, role-scoped records and database totals", async () => {
  const maker = await db.user.findUniqueOrThrow({
    where: { email: "manufacturer@verysure.ng" },
  });
  const other = await db.user.findUniqueOrThrow({
    where: { email: "foods@verysure.ng" },
  });
  const stamp = randomUUID();
  await db.product.createMany({
    data: Array.from({ length: 52 }, (_, index) => ({
      name: `Partner paging ${stamp} ${String(index).padStart(2, "0")}`,
      manufacturerId: maker.id,
      category: "Water",
      description: "Paging test",
      unit: "50 cl",
      regulatory: "NAFDAC-TEST",
    })),
  });
  const foreign = await db.product.create({
    data: {
      name: `Partner paging ${stamp} foreign`,
      manufacturerId: other.id,
      category: "Food",
      description: "Other owner",
      unit: "1 kg",
      regulatory: "NAFDAC-OTHER",
    },
  });
  const foreignBatch = await db.batch.create({
    data: {
      productId: foreign.id,
      number: `PRIVATE-${stamp}`,
      quantity: 1,
      manufactured: new Date("2026-11-01"),
      expires: new Date("2028-11-01"),
      agency: "NAFDAC",
    },
  });
  const first = await app.inject({
    url: `/api/workspace/products?search=${encodeURIComponent(stamp)}`,
    headers: auth("manufacturer"),
  });
  assert.equal(first.statusCode, 200, first.body);
  assert.equal(first.json().total, 52);
  assert.equal(first.json().items.length, 50);
  assert.ok(first.json().nextCursor);
  assert.ok(
    first
      .json()
      .items.every(
        (item: { manufacturerId: string }) => item.manufacturerId === maker.id,
      ),
  );
  const second = await app.inject({
    url: `/api/workspace/products?search=${encodeURIComponent(stamp)}&cursor=${first.json().nextCursor}`,
    headers: auth("manufacturer"),
  });
  assert.equal(second.json().items.length, 2);
  assert.equal(second.json().nextCursor, null);
  const officer = await app.inject({
    url: `/api/workspace/products?search=${encodeURIComponent(stamp)}`,
    headers: auth("monitor"),
  });
  assert.equal(officer.json().total, 53);
  const ownSummary = await app.inject({
    url: "/api/workspace/overview",
    headers: auth("manufacturer"),
  });
  assert.equal(ownSummary.statusCode, 200, ownSummary.body);
  assert.equal(
    ownSummary.json().counts.products,
    await db.product.count({ where: { manufacturerId: maker.id } }),
  );
  const teamSummary = await app.inject({
    url: "/api/workspace/overview",
    headers: auth("monitor"),
  });
  assert.equal(teamSummary.statusCode, 200, teamSummary.body);
  assert.equal(
    teamSummary.json().counts.pendingCompanies,
    await db.manufacturer.count({
      where: { status: "pending", agency: "NAFDAC" },
    }),
  );
  for (const path of [
    "/api/workspace/overview",
    "/api/workspace/products",
    "/api/workspace/batches",
    "/api/monitor/manufacturers",
    "/api/monitor/reports",
    "/api/manufacturer/messages",
  ]) {
    assert.equal(
      (await app.inject({ url: path, headers: auth("consumer") })).statusCode,
      403,
      path,
    );
  }
  for (const path of ["/api/monitor/manufacturers", "/api/monitor/reports"]) {
    assert.equal(
      (await app.inject({ url: path, headers: auth("manufacturer") }))
        .statusCode,
      403,
      path,
    );
    assert.equal(
      (await app.inject({ url: path, headers: auth("monitor") })).statusCode,
      200,
      path,
    );
  }
  const ownBatches = await app.inject({
    url: "/api/workspace/batches",
    headers: auth("manufacturer"),
  });
  assert.equal(ownBatches.statusCode, 200, ownBatches.body);
  assert.ok(
    ownBatches
      .json()
      .items.every(
        (item: { product: { manufacturerId: string } }) =>
          item.product.manufacturerId === maker.id,
      ),
  );
  assert.ok(
    !ownBatches
      .json()
      .items.some(
        (item: { productId: string }) => item.productId === foreign.id,
      ),
  );
  const foreignSearch = await app.inject({
    url: `/api/workspace/batches?search=${encodeURIComponent(foreignBatch.number)}`,
    headers: auth("manufacturer"),
  });
  assert.equal(foreignSearch.json().total, 0);
  const officerSearch = await app.inject({
    url: `/api/workspace/batches?search=${encodeURIComponent(foreignBatch.number)}`,
    headers: auth("monitor"),
  });
  assert.equal(officerSearch.json().total, 1);
  const ownMessage = await db.message.create({
    data: {
      userId: maker.id,
      manufacturerId: maker.id,
      subject: `Partner message ${stamp}`,
      body: "Testing company-only message visibility",
    },
  });
  await db.message.create({
    data: {
      userId: maker.id,
      manufacturerId: other.id,
      subject: `Partner message ${stamp}`,
      body: "Private other-company message",
    },
  });
  const inbox = await app.inject({
    url: `/api/manufacturer/messages?search=${stamp}&status=unanswered`,
    headers: auth("manufacturer"),
  });
  assert.equal(inbox.statusCode, 200, inbox.body);
  assert.equal(inbox.json().total, 1);
  assert.equal(inbox.json().items[0].id, ownMessage.id);
  const reply = await send(
    `/api/messages/${ownMessage.id}/reply`,
    { reply: "We have received your enquiry." },
    "manufacturer",
  );
  assert.equal(reply.statusCode, 200, reply.body);
  assert.equal(
    (
      await app.inject({
        url: `/api/manufacturer/messages?search=${stamp}&status=replied`,
        headers: auth("manufacturer"),
      })
    ).json().total,
    1,
  );
  assert.equal(
    (
      await app.inject({
        url: "/api/workspace/batches?status=invalid",
        headers: auth("monitor"),
      })
    ).statusCode,
    400,
  );
});

test("native consumer and retailer journeys connect free scans, evidence, reports and manufacturer replies", async () => {
  const originalOtp = config.OTP_PROVIDER;
  config.OTP_PROVIDER = "demo";
  const password = "Mobile-client-password-2026";
  const stamp = randomUUID();
  const product = await send(
    "/api/products",
    {
      name: `Mobile water ${stamp}`,
      category: "Water",
      unit: "50 cl",
      regulatory: "MOBILE-NAFDAC-TEST",
    },
    "manufacturer",
  );
  assert.equal(product.statusCode, 200, product.body);
  assert.equal(
    (
      await send(
        `/api/admin/products/${product.json().id}/review`,
        { status: "approved" },
        "admin",
      )
    ).statusCode,
    200,
  );
  const qrValue = `https://labels.example.test/mobile/${stamp}/${"x".repeat(160)}`;
  const image = await uploadQr(qrValue, tokens.manufacturer);
  const batch = await send(
    "/api/batches",
    {
      productId: product.json().id,
      number: `MOBILE-${stamp}`,
      quantity: 1,
      manufactured: "2026-11-01",
      expires: "2029-11-01",
      type: "qr",
      qrImageIds: [image.photoId],
    },
    "manufacturer",
  );
  assert.equal(batch.statusCode, 200, batch.body);
  assert.equal(
    (
      await send(
        `/api/monitor/batches/${batch.json().id}/review`,
        { status: "approved" },
        "monitor",
      )
    ).statusCode,
    410,
  );
  // Only isolated fixture funds exercise the existing activation requirement.
  await db.wallet.update({
    where: { userId: "104288" },
    data: { balanceKobo: 1000000 },
  });
  assert.equal(
    (
      await send(
        `/api/manufacturer/batches/${batch.json().id}/pay`,
        {},
        "manufacturer",
      )
    ).statusCode,
    200,
  );
  await submitAndApproveBatch(batch.json().id);
  const actors: { id: string; headers: Record<string, string> }[] = [];
  const nativeApp = await buildApp({ logger: false });
  try {
    for (const [index, role] of (["consumer", "retailer"] as const).entries()) {
      const email = `mobile-${role}@example.test`;
      const headers = { "x-app-surface": "mobile", "x-client-type": "native" };
      const requested = await nativeApp.inject({
        method: "POST",
        url: "/api/auth/request-code",
        remoteAddress: `198.51.100.${210 + index}`,
        headers,
        payload: {
          name: `Mobile ${role}`,
          email,
          phone: `0807333300${index}`,
          password,
          address: "Mobile test address",
          role,
          ...(role === "retailer" ? { company: "Mobile client shop" } : {}),
        },
      });
      assert.equal(requested.statusCode, 200, requested.body);
      const registered = await nativeApp.inject({
        method: "POST",
        url: "/api/auth/register",
        headers,
        payload: {
          challengeId: requested.json().challengeId,
          code: requested.json().demoCode,
        },
      });
      assert.equal(registered.statusCode, 200, registered.body);
      assert.ok(registered.json().token);
      const native = {
        ...headers,
        authorization: `Bearer ${registered.json().token}`,
      };
      const snapshot = (
        await nativeApp.inject({ url: "/api/state", headers: native })
      ).json();
      const actor = { id: snapshot.actorId as string, headers: native };
      actors.push(actor);
      assert.equal(snapshot.users[0].role, role);
      assert.equal(snapshot.wallets[actor.id].balanceKobo, 0);
      const location = { latitude: 6.45, longitude: 3.39 };
      if (role === "retailer")
        assert.equal(
          (
            await nativeApp.inject({
              method: "PATCH",
              url: "/api/profile",
              headers: native,
              payload: {
                name: `Mobile ${role}`,
                phone: `0807333300${index}`,
                address: "Mobile test address",
                locationEnabled: true,
              },
            })
          ).statusCode,
          200,
        );
      const scanKey = randomUUID();
      const scan = await nativeApp.inject({
        method: "POST",
        url: "/api/verify",
        headers: native,
        payload: { code: qrValue, idempotencyKey: scanKey, location },
      });
      assert.equal(scan.statusCode, 200, scan.body);
      assert.equal(scan.json().verdict, "GENUINE");
      assert.equal(scan.json().chargedKobo, 0);
      assert.equal(!!scan.json().location, role === "retailer");
      assert.equal(scan.json().details.product.id, product.json().id);
      const repeated = await nativeApp.inject({
        method: "POST",
        url: "/api/verify",
        headers: native,
        payload: { code: qrValue, idempotencyKey: scanKey, location },
      });
      assert.equal(repeated.json().id, scan.json().id);
      const sharp = (await import("sharp")).default;
      const photoBytes = await sharp({
        create: { width: 30, height: 30, channels: 3, background: "#24764D" },
      })
        .png()
        .toBuffer();
      const boundary = `mobile-${randomUUID()}`;
      const uploaded = await nativeApp.inject({
        method: "POST",
        url: "/api/photos",
        headers: {
          ...native,
          "content-type": `multipart/form-data; boundary=${boundary}`,
        },
        payload: Buffer.concat([
          Buffer.from(
            `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="evidence.png"\r\nContent-Type: image/png\r\n\r\n`,
          ),
          photoBytes,
          Buffer.from(`\r\n--${boundary}--\r\n`),
        ]),
      });
      assert.equal(uploaded.statusCode, 200, uploaded.body);
      const reportPayload = {
        product: `Mobile concern ${role} ${stamp}`,
        code: qrValue,
        description: "The bottle seal looks broken on this product.",
        photoId: uploaded.json().photoId,
        location,
        idempotencyKey: randomUUID(),
      };
      const submissions = await Promise.all(
        [1, 2].map(() =>
          nativeApp.inject({
            method: "POST",
            url: "/api/reports",
            headers: native,
            payload: reportPayload,
          }),
        ),
      );
      assert.ok(
        submissions.every((item) => item.statusCode === 200),
        submissions.map((item) => item.body).join("\n"),
      );
      assert.equal(submissions[0].json().id, submissions[1].json().id);
      const reportId = submissions[0].json().id;
      assert.equal(await db.report.count({ where: { id: reportId } }), 1);
      assert.equal(
        (
          await nativeApp.inject({
            method: "POST",
            url: "/api/reports",
            headers: native,
            payload: {
              ...reportPayload,
              description:
                "A changed request must not reuse the same submission key.",
            },
          })
        ).statusCode,
        409,
      );
      const oversight = await nativeApp.inject({
        url: `/api/monitor/reports?search=${encodeURIComponent(reportPayload.product)}`,
        headers: auth("monitor"),
      });
      assert.equal(oversight.json().items[0].id, reportId);
      assert.ok(oversight.json().items[0].photo);
      assert.equal(
        (
          await nativeApp.inject({
            url:
              new URL(oversight.json().items[0].photo).pathname +
              new URL(oversight.json().items[0].photo).search,
          })
        ).statusCode,
        200,
      );
      assert.equal(
        (
          await send(
            `/api/reports/${reportId}/status`,
            {
              status: "investigating",
              expectedStatus: "open",
              note: "Private investigator findings",
              assignedToId: "104289",
            },
            "admin",
            "PATCH",
          )
        ).statusCode,
        200,
      );
      const ownReports = (
        await nativeApp.inject({ url: "/api/mobile/reports", headers: native })
      ).json();
      assert.equal(ownReports.items[0].status, "investigating");
      assert.equal(ownReports.items[0].assignedToId, undefined);
      const history = await nativeApp.inject({
        url: `/api/reports/${reportId}/history`,
        headers: native,
      });
      assert.equal(history.statusCode, 200, history.body);
      assert.ok(
        history
          .json()
          .items.every(
            (item: { note?: string; actorId?: string }) =>
              item.note === undefined && item.actorId === undefined,
          ),
      );
      const messagePayload = {
        manufacturerId: "104288",
        subject: `Mobile enquiry ${role} ${stamp}`,
        body: "Please confirm the packaging used for this bottle.",
        idempotencyKey: randomUUID(),
      };
      const messages = await Promise.all(
        [1, 2].map(() =>
          nativeApp.inject({
            method: "POST",
            url: "/api/messages",
            headers: native,
            payload: messagePayload,
          }),
        ),
      );
      assert.ok(messages.every((item) => item.statusCode === 200));
      assert.equal(messages[0].json().id, messages[1].json().id);
      assert.equal(
        (
          await send(
            `/api/messages/${messages[0].json().id}/reply`,
            { reply: "Please send the batch details so we can investigate." },
            "manufacturer",
          )
        ).statusCode,
        200,
      );
      const mobileMessages = (
        await nativeApp.inject({ url: "/api/mobile/messages", headers: native })
      ).json();
      assert.equal(
        mobileMessages.items[0].reply,
        "Please send the batch details so we can investigate.",
      );
      assert.ok(mobileMessages.items[0].manufacturerName);
      assert.ok(
        (
          await nativeApp.inject({
            url: "/api/mobile/notifications",
            headers: native,
          })
        )
          .json()
          .items.some(
            (item: { title: string }) =>
              item.title === "A manufacturer replied",
          ),
      );
      assert.equal(
        (await nativeApp.inject({ url: "/api/admin/users", headers: native }))
          .statusCode,
        403,
      );
      const relogin = await nativeApp.inject({
        method: "POST",
        url: "/api/auth/login",
        headers,
        remoteAddress: `198.51.100.${220 + index}`,
        payload: { identifier: email, password },
      });
      assert.equal(relogin.statusCode, 200, relogin.body);
      assert.ok(relogin.json().token);
      assert.equal(
        (await db.wallet.findUniqueOrThrow({ where: { userId: actor.id } }))
          .balanceKobo,
        0,
      );
    }
    const [consumer, retailer] = actors;
    assert.ok(
      (
        await nativeApp.inject({
          url: "/api/mobile/reports",
          headers: consumer.headers,
        })
      )
        .json()
        .items.every((item: { userId: string }) => item.userId === consumer.id),
    );
    const retailerReport = await db.report.findFirstOrThrow({
      where: { userId: retailer.id },
    });
    assert.equal(
      (
        await nativeApp.inject({
          url: `/api/reports/${retailerReport.id}/history`,
          headers: consumer.headers,
        })
      ).statusCode,
      404,
    );
    await db.verification.createMany({
      data: Array.from({ length: 105 }, (_, index) => ({
        userId: consumer.id,
        code: `MOBILE-HISTORY-${index}`,
        idempotencyKey: randomUUID(),
        verdict: "GENUINE" as const,
        reason: "Fixture record",
        chargedKobo: 0,
        productId: product.json().id,
        batchId: batch.json().id,
        createdAt: new Date(Date.now() - 100000 - index * 1000),
      })),
    });
    const first = (
      await nativeApp.inject({
        url: `/api/history?search=${encodeURIComponent(product.json().name)}&verdict=GENUINE`,
        headers: consumer.headers,
      })
    ).json();
    assert.equal(first.items.length, 50);
    assert.ok(first.nextCursor);
    assert.equal(first.items[0].details.product.name, product.json().name);
    const second = (
      await nativeApp.inject({
        url: `/api/history?search=${encodeURIComponent(product.json().name)}&verdict=GENUINE&cursor=${first.nextCursor}`,
        headers: consumer.headers,
      })
    ).json();
    assert.equal(second.items.length, 50);
    assert.ok(
      !second.items.some((item: { id: string }) =>
        first.items.some((row: { id: string }) => row.id === item.id),
      ),
    );
    const third = (
      await nativeApp.inject({
        url: `/api/history?search=${encodeURIComponent(product.json().name)}&verdict=GENUINE&cursor=${second.nextCursor}`,
        headers: consumer.headers,
      })
    ).json();
    assert.equal(third.items.length, 6);
    assert.equal(third.nextCursor, null);
    assert.equal(
      (
        await nativeApp.inject({ url: "/api/state", headers: consumer.headers })
      ).json().stats.checks,
      106,
    );
    assert.equal(
      (
        await nativeApp.inject({
          url: "/api/history?cursor=invalid",
          headers: consumer.headers,
        })
      ).statusCode,
      400,
    );
    await db.batch.update({
      where: { id: batch.json().id },
      data: {
        manufactured: new Date("2019-01-01"),
        expires: new Date("2020-01-01"),
      },
    });
    const expired = await nativeApp.inject({
      method: "POST",
      url: "/api/verify",
      headers: consumer.headers,
      payload: { code: qrValue, idempotencyKey: randomUUID() },
    });
    assert.equal(expired.json().verdict, "UNKNOWN");
    assert.match(expired.json().reason, /expired/i);
    assert.equal(expired.json().chargedKobo, 0);
    await db.batch.update({
      where: { id: batch.json().id },
      data: {
        manufactured: new Date("2038-01-01"),
        expires: new Date("2039-01-01"),
      },
    });
    const future = await nativeApp.inject({
      method: "POST",
      url: "/api/verify",
      headers: consumer.headers,
      payload: { code: qrValue, idempotencyKey: randomUUID() },
    });
    assert.equal(future.json().verdict, "UNKNOWN");
    assert.match(future.json().reason, /future/i);
    await db.batch.update({
      where: { id: batch.json().id },
      data: {
        manufactured: new Date("2026-11-01"),
        expires: new Date("2029-11-01"),
      },
    });
  } finally {
    await nativeApp.close();
    config.OTP_PROVIDER = originalOtp;
  }
});

test("Admin broadcasts target roles once and advert pictures publish, replace and remove privately", async () => {
  const communicationApp = await buildApp({ logger: false });
  const invoke = (options: InjectOptions) => communicationApp.inject(options);
  try {
    const adminHeaders = auth("admin");
    const sendBroadcast = (payload: object) =>
      invoke({
        method: "POST",
        url: "/api/admin/notifications/send",
        headers: adminHeaders,
        payload,
      });
    for (const path of [
      "/api/admin/notifications/sent",
      "/api/admin/adverts",
    ]) {
      assert.equal(
        (await invoke({ url: path, headers: auth("consumer") })).statusCode,
        403,
      );
    }
    assert.equal(
      (
        await invoke({
          method: "POST",
          url: "/api/admin/notifications/send",
          headers: auth("retailer"),
          payload: {},
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await invoke({
          method: "POST",
          url: "/api/admin/notifications/preview",
          headers: adminHeaders,
          payload: { allUsers: false, roles: [] },
        })
      ).statusCode,
      400,
    );
    const preview = await invoke({
      method: "POST",
      url: "/api/admin/notifications/preview",
      headers: adminHeaders,
      payload: { allUsers: false, roles: ["retailer", "wholesaler"] },
    });
    assert.equal(preview.statusCode, 200, preview.body);
    const expected = await db.user.count({
      where: { status: "active", role: { in: ["retailer", "wholesaler"] } },
    });
    assert.equal(preview.json().recipientCount, expected);
    const payload = {
      allUsers: false,
      roles: ["retailer", "wholesaler"],
      title: "Stock safety update",
      body: "Review the packaging and product batch before accepting deliveries.",
      idempotencyKey: randomUUID(),
    };
    const sends = await Promise.all([
      sendBroadcast(payload),
      sendBroadcast(payload),
    ]);
    assert.ok(
      sends.every((item) => item.statusCode === 200),
      sends.map((item) => item.body).join("\n"),
    );
    const campaign = sends[0].json();
    assert.equal(campaign.id, sends[1].json().id);
    assert.equal(campaign.recipientCount, expected);
    const deliveries = await db.notification.findMany({
      where: { broadcastId: campaign.id },
      include: { user: { select: { role: true } } },
    });
    assert.equal(deliveries.length, expected);
    assert.ok(
      deliveries.every((item) =>
        ["retailer", "wholesaler"].includes(item.user.role),
      ),
    );
    assert.equal(
      (
        await sendBroadcast({
          ...payload,
          body: "Changed content under the same request key must fail.",
        })
      ).statusCode,
      409,
    );
    const retailer = deliveries.find(
      (item) => item.user.role === "retailer" && item.userId === "104287",
    )!;
    const mobile = await invoke({
      url: "/api/mobile/notifications",
      headers: auth("retailer"),
    });
    assert.equal(mobile.statusCode, 200, mobile.body);
    assert.ok(
      mobile
        .json()
        .items.some((item: { id: string }) => item.id === retailer.id),
    );
    assert.equal(
      (
        await invoke({
          method: "POST",
          url: "/api/notifications/read",
          headers: auth("retailer"),
          payload: { id: retailer.id },
        })
      ).statusCode,
      200,
    );
    const sent = await invoke({
      url: "/api/admin/notifications/sent?search=Stock%20safety",
      headers: adminHeaders,
    });
    assert.equal(sent.statusCode, 200, sent.body);
    assert.equal(sent.json().items[0].readCount, 1);
    assert.equal(sent.json().items[0].idempotencyKey, undefined);
    const all = await sendBroadcast({
      allUsers: true,
      roles: [],
      title: "Platform notice",
      body: "A new platform notice for every active user category.",
      idempotencyKey: randomUUID(),
    });
    assert.equal(all.statusCode, 200, all.body);
    const allExpected = await db.user.count({
      where: {
        status: "active",
        OR: [
          { role: { not: "monitor" } },
          { role: "monitor", organization: "NAFDAC" },
        ],
      },
    });
    assert.equal(all.json().recipientCount, allExpected);
    for (const role of [
      "consumer",
      "retailer",
      "wholesaler",
      "manufacturer",
      "monitor",
      "admin",
    ]) {
      const inbox = await invoke({
        url: "/api/notifications",
        headers: auth(role),
      });
      assert.equal(inbox.statusCode, 200, inbox.body);
      assert.ok(
        inbox
          .json()
          .items.some(
            (item: { broadcastId?: string }) =>
              item.broadcastId === all.json().id,
          ),
      );
      const actor = await db.user.findUniqueOrThrow({
        where: { email: `${role}@verysure.ng` },
      });
      assert.ok(
        inbox
          .json()
          .items.every((item: { userId: string }) => item.userId === actor.id),
      );
    }
    assert.equal(
      await db.notification.count({ where: { broadcastId: all.json().id } }),
      allExpected,
    );
    assert.equal(
      await db.auditLog.count({
        where: { action: "notification.broadcast", targetId: campaign.id },
      }),
      1,
    );
    const sharp = (await import("sharp")).default;
    async function picture(headers: Record<string, string>, color: string) {
      const bytes = await sharp({
        create: { width: 100, height: 60, channels: 3, background: color },
      })
        .png()
        .toBuffer();
      const boundary = `advert-${randomUUID()}`;
      const response = await invoke({
        method: "POST",
        url: "/api/photos",
        headers: {
          ...headers,
          "content-type": `multipart/form-data; boundary=${boundary}`,
        },
        payload: Buffer.concat([
          Buffer.from(
            `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="advert.png"\r\nContent-Type: image/png\r\n\r\n`,
          ),
          bytes,
          Buffer.from(`\r\n--${boundary}--\r\n`),
        ]),
      });
      assert.equal(response.statusCode, 200, response.body);
      return response.json().photoId as string;
    }
    const firstPhoto = await picture(adminHeaders, "#C42121");
    const secondPhoto = await picture(adminHeaders, "#F0EADF");
    const foreignPhoto = await picture(auth("consumer"), "#24764D");
    const created = await invoke({
      method: "POST",
      url: "/api/admin/adverts",
      headers: adminHeaders,
      payload: {
        title: "Picture advert",
        body: "A product announcement with an optional image.",
        photoId: firstPhoto,
      },
    });
    assert.equal(created.statusCode, 200, created.body);
    const advertId = created.json().id;
    assert.equal(
      (
        await invoke({
          method: "POST",
          url: "/api/admin/adverts",
          headers: adminHeaders,
          payload: {
            title: "Forbidden photo",
            body: "This must not use another user's private picture.",
            photoId: foreignPhoto,
          },
        })
      ).statusCode,
      400,
    );
    const buyerState = await invoke({
      url: "/api/state",
      headers: auth("consumer"),
    });
    const advert = buyerState
      .json()
      .adverts.find((item: { id: string }) => item.id === advertId);
    assert.ok(advert.photo);
    assert.equal(
      (
        await invoke({
          url: `/api/photos/${firstPhoto}/link`,
          headers: auth("consumer"),
        })
      ).statusCode,
      200,
    );
    const parsed = new URL(advert.photo);
    assert.equal(
      (await invoke({ url: parsed.pathname + parsed.search })).statusCode,
      200,
    );
    const edited = await invoke({
      method: "PATCH",
      url: `/api/admin/adverts/${advertId}`,
      headers: adminHeaders,
      payload: { photoId: secondPhoto },
    });
    assert.equal(edited.statusCode, 200, edited.body);
    const listing = await invoke({
      url: "/api/admin/adverts?search=Picture",
      headers: adminHeaders,
    });
    assert.equal(listing.json().items[0].photoId, secondPhoto);
    assert.ok(listing.json().items[0].photo);
    assert.equal(
      (
        await invoke({
          method: "PATCH",
          url: `/api/admin/adverts/${advertId}`,
          headers: adminHeaders,
          payload: { photoId: null },
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (await invoke({ url: "/api/state", headers: auth("consumer") }))
        .json()
        .adverts.find((item: { id: string }) => item.id === advertId).photo,
      undefined,
    );
    assert.equal(
      (
        await invoke({
          method: "PATCH",
          url: `/api/admin/adverts/${advertId}`,
          headers: adminHeaders,
          payload: { photoId: secondPhoto, active: false },
        })
      ).statusCode,
      200,
    );
    assert.ok(
      !(await invoke({ url: "/api/state", headers: auth("consumer") }))
        .json()
        .adverts.some((item: { id: string }) => item.id === advertId),
    );
    assert.equal(
      (
        await invoke({
          url: `/api/photos/${secondPhoto}/link`,
          headers: auth("consumer"),
        })
      ).statusCode,
      404,
    );
  } finally {
    await communicationApp.close();
  }
});

test("SON and added certifying bodies support scoped registration, approvals, reports and officer access", async () => {
  const bodyApp = await buildApp({ logger: false });
  const call = (
    url: string,
    payload?: Record<string, unknown>,
    headers: Record<string, string> = auth("admin"),
    method = payload ? "POST" : "GET",
  ) =>
    bodyApp.inject({
      method: method as "GET" | "POST" | "PATCH",
      url,
      headers,
      payload,
    });
  const login = async (email: string, password: string) => {
    const response = await call(
      "/api/auth/login",
      { identifier: email, password },
      { "x-client-type": "native", "x-app-surface": "dashboard" },
    );
    assert.equal(response.statusCode, 200, response.body);
    return { authorization: `Bearer ${response.json().token}` };
  };
  const initial = "Certify-first-2026";
  const customCode = `QA${randomUUID().slice(0, 8).toUpperCase()}`;
  const provider = config.OTP_PROVIDER;
  try {
    assert.ok(
      (await call("/api/certifying-bodies", undefined, {}))
        .json()
        .items.some((body: { code: string }) => body.code === "SON"),
    );
    assert.equal(
      (await call("/api/admin/certifying-bodies", undefined, auth("consumer")))
        .statusCode,
      403,
    );
    assert.equal(
      (
        await call("/api/admin/certifying-bodies", {
          code: customCode,
          name: "Quality Review Authority",
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (
        await call("/api/admin/certifying-bodies", {
          code: customCode,
          name: "Duplicate",
        })
      ).statusCode,
      409,
    );
    const officerResponse = await call("/api/admin/monitor-users", {
      id: "780001",
      name: "SON Integration Officer",
      email: "son-integration@example.test",
      phone: "08099117801",
      address: "SON office",
      password: initial,
      organization: "SON",
    });
    assert.equal(officerResponse.statusCode, 200, officerResponse.body);
    const son = await login("son-integration@example.test", initial);
    assert.equal(
      (await call("/api/workspace/overview", undefined, son)).statusCode,
      403,
    );
    assert.equal(
      (
        await call(
          "/api/auth/change-password",
          {
            currentPassword: initial,
            newPassword: "SON-private-2026",
            confirmPassword: "SON-private-2026",
          },
          son,
        )
      ).statusCode,
      200,
    );
    assert.equal(
      (await call("/api/workspace/overview", undefined, son)).statusCode,
      200,
    );
    const customOfficer = await call("/api/admin/monitor-users", {
      id: "780002",
      name: "Quality Officer",
      email: "qa-integration@example.test",
      phone: "08099117802",
      address: "QA office",
      password: initial,
      organization: customCode,
    });
    assert.equal(customOfficer.statusCode, 200, customOfficer.body);
    const qa = await login("qa-integration@example.test", initial);
    assert.equal(
      (
        await call(
          "/api/auth/change-password",
          {
            currentPassword: initial,
            newPassword: "QA-private-2026",
            confirmPassword: "QA-private-2026",
          },
          qa,
        )
      ).statusCode,
      200,
    );
    config.OTP_PROVIDER = "demo";
    const challenge = await call(
      "/api/auth/request-code",
      {
        name: "SON Manufacturer",
        email: "son-maker@example.test",
        phone: "08099117803",
        password: "Manufacturer-private-2026",
        address: "Factory",
        role: "manufacturer",
        company: "SON Manufacturing",
        rc: "SON-INTEGRATION",
        category: "Electrical goods",
        agency: "SON",
      },
      {},
    );
    assert.equal(challenge.statusCode, 200, challenge.body);
    const registration = await call(
      "/api/auth/register",
      {
        challengeId: challenge.json().challengeId,
        code: challenge.json().demoCode,
      },
      { "x-client-type": "native" },
    );
    assert.equal(registration.statusCode, 200, registration.body);
    const maker = { authorization: `Bearer ${registration.json().token}` };
    const state = (await call("/api/state", undefined, maker)).json();
    const makerId = state.actorId;
    assert.equal(
      state.manufacturers.find((item: { id: string }) => item.id === makerId)
        .agency,
      "SON",
    );
    const jpeg = await (
      await import("sharp")
    )
      .default({
        create: { width: 2, height: 2, channels: 3, background: "#ffffff" },
      })
      .jpeg()
      .toBuffer();
    const document = await db.photo.create({
      data: {
        userId: makerId,
        storageKey: `son-document-${randomUUID()}`,
        data: new Uint8Array(jpeg),
      },
    });
    await db.manufacturer.update({
      where: { id: makerId },
      data: { documentPhotoIds: [document.id] },
    });
    assert.equal(
      (await call(`/api/photos/${document.id}/link`, undefined, son))
        .statusCode,
      404,
    );
    assert.equal(
      (
        await call(
          `/api/photos/${document.id}/link`,
          undefined,
          auth("monitor"),
        )
      ).statusCode,
      404,
    );
    const sonCompanies = (
      await call("/api/monitor/manufacturers", undefined, son)
    ).json();
    assert.ok(
      sonCompanies.items.some((item: { id: string }) => item.id === makerId),
    );
    assert.ok(
      !(await call("/api/monitor/manufacturers", undefined, auth("monitor")))
        .json()
        .items.some((item: { id: string }) => item.id === makerId),
    );
    assert.equal(
      (
        await call(
          `/api/admin/manufacturers/${makerId}/review`,
          { status: "approved" },
          auth("monitor"),
        )
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await call(
          `/api/admin/manufacturers/${makerId}/review`,
          { status: "approved" },
          auth("admin"),
        )
      ).statusCode,
      200,
    );
    const product = await call(
      "/api/products",
      {
        name: "SON reviewed cable",
        category: "Electrical",
        unit: "1 roll",
        regulatory: "SON TEST",
      },
      maker,
    );
    assert.equal(product.statusCode, 200, product.body);
    assert.equal(
      (
        await call(
          `/api/admin/products/${product.json().id}/review`,
          { status: "approved" },
          auth("monitor"),
        )
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await call(
          `/api/admin/products/${product.json().id}/review`,
          { status: "approved" },
          auth("admin"),
        )
      ).statusCode,
      200,
    );
    const batch = await call(
      "/api/batches",
      {
        productId: product.json().id,
        number: "INTEGRATION-CABLE",
        quantity: 2,
        manufactured: "2026-01-01",
        expires: "2030-01-01",
        type: "qr",
      },
      maker,
    );
    assert.equal(batch.statusCode, 200, batch.body);
    const batchId = batch.json().id;
    assert.equal(
      (
        await call(
          `/api/monitor/batches/${batchId}/review`,
          { status: "approved" },
          auth("monitor"),
        )
      ).statusCode,
      410,
    );
    assert.equal(
      (
        await call(
          `/api/monitor/batches/${batchId}/review`,
          { status: "approved" },
          son,
        )
      ).statusCode,
      410,
    );
    assert.equal(
      (
        await call(
          `/api/monitor/batches/${batchId}/codes`,
          undefined,
          auth("monitor"),
        )
      ).statusCode,
      403,
    );
    const code = (await db.productCode.findFirstOrThrow({ where: { batchId } }))
      .value;
    const evidence = await db.photo.create({
      data: {
        userId: "104286",
        storageKey: `son-report-${randomUUID()}`,
        data: new Uint8Array(jpeg),
      },
    });
    const report = await call(
      "/api/reports",
      {
        product: "SON reviewed cable",
        code,
        photoId: evidence.id,
        description: "The cable packaging appears damaged.",
      },
      auth("consumer"),
    );
    assert.equal(report.statusCode, 200, report.body);
    assert.equal(report.json().agency, "SON");
    const reportId = report.json().id;
    const sonReports = await call("/api/monitor/reports", undefined, son);
    const sonCase = sonReports.json().items.find((item: any) => item.id === reportId);
    assert.equal(sonCase.registration.number, "SON TEST");
    assert.equal(sonCase.registration.agency, "SON");
    assert.equal(sonCase.date, new Date(report.json().createdAt).toISOString());
    assert.equal(
      (await call(`/api/photos/${evidence.id}/link`, undefined, son))
        .statusCode,
      200,
    );
    assert.equal(
      (
        await call(
          `/api/photos/${evidence.id}/link`,
          undefined,
          auth("monitor"),
        )
      ).statusCode,
      404,
    );
    assert.ok(
      (await call("/api/monitor/reports", undefined, son))
        .json()
        .items.some((item: { id: string }) => item.id === reportId),
    );
    assert.ok(
      !(await call("/api/monitor/reports", undefined, auth("monitor")))
        .json()
        .items.some((item: { id: string }) => item.id === reportId),
    );
    assert.equal(
      (
        await call(
          `/api/reports/${reportId}/history`,
          undefined,
          auth("monitor"),
        )
      ).statusCode,
      404,
    );
    assert.equal(
      (
        await call(
          `/api/reports/${reportId}/status`,
          { status: "resolved" },
          auth("monitor"),
          "PATCH",
        )
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await call(
          `/api/reports/${reportId}/status`,
          { status: "resolved", note: "SON inspection completed" },
          auth("admin"),
          "PATCH",
        )
      ).statusCode,
      200,
    );
    assert.equal(
      (await call("/api/analytics", undefined, son)).statusCode,
      403,
    );
    const nafState = (
      await call("/api/state", undefined, auth("monitor"))
    ).json();
    assert.ok(
      !nafState.products.some(
        (item: { id: string }) => item.id === product.json().id,
      ),
    );
    assert.ok(
      !nafState.reports.some((item: { id: string }) => item.id === reportId),
    );
    assert.equal(
      (
        await call(
          `/api/admin/certifying-bodies/${customCode}`,
          { name: "Quality Review Authority", active: false },
          auth("admin"),
          "PATCH",
        )
      ).statusCode,
      200,
    );
    assert.equal((await call("/api/state", undefined, qa)).statusCode, 401);
    assert.ok(
      !(await call("/api/certifying-bodies", undefined, {}))
        .json()
        .items.some((body: { code: string }) => body.code === customCode),
    );
    assert.equal(
      (
        await call("/api/admin/monitor-users", {
          name: "Blocked body officer",
          email: "blocked-qa@example.test",
          phone: "08099117804",
          address: "Office",
          password: initial,
          organization: customCode,
        })
      ).statusCode,
      400,
    );
  } finally {
    config.OTP_PROVIDER = provider;
    await bodyApp.close();
  }
});

test("Super Admin email invitations grant only intended access, expire, revoke and accept once", async () => {
  const inviteApp = await buildApp({ logger: false });
  const original = { ...config };
  Object.assign(config, {
    EMAIL_PROVIDER: "zoho",
    ZOHO_CPAAS_API_KEY: "test-only-zoho-key",
    ZOHO_FROM: "Verysure <mailer@example.test>",
  });
  const messages: { to?: unknown; html?: unknown }[] = [];
  let fail = false;
  const request = mock.method(
    globalThis,
    "fetch",
    async (_input: string | URL | Request, init?: RequestInit) => {
      if (fail)
        return new Response("Sensitive Zoho error test-only-zoho-key", {
          status: 503,
        });
      const email = JSON.parse(String(init?.body)) as {
        To: string;
        HtmlBody: string;
      };
      messages.push({ to: email.To, html: email.HtmlBody });
      return new Response(JSON.stringify({ status: "success" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  );
  const call = (
    url: string,
    payload?: Record<string, unknown>,
    headers: Record<string, string> = auth("admin"),
    method = payload ? "POST" : "GET",
  ) =>
    inviteApp.inject({
      url,
      method: method as "GET" | "POST" | "PATCH",
      headers,
      payload,
    });
  const tokenFromMail = () => {
    const token = String(messages.at(-1)?.html).match(
      /#token=([a-f0-9]{64})/,
    )?.[1];
    assert.ok(token);
    return token;
  };
  const accept = (token: string, phone: string) =>
    call(
      "/api/auth/invitations/accept",
      {
        token,
        phone,
        address: "Verysure test office",
        password: "My-private-admin-2026",
        confirmPassword: "My-private-admin-2026",
      },
      {},
    );
  try {
    assert.equal(
      (await db.user.findUniqueOrThrow({ where: { id: "104290" } }))
        .isSuperAdmin,
      true,
    );
    const response = await call("/api/admin/invitations", {
      name: "Invited Administrator",
      email: "invited-admin@example.test",
      role: "admin",
    });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.json().sent, true);
    assert.ok(!response.body.includes("token"));
    const token = tokenFromMail();
    const stored = await db.accountInvitation.findUniqueOrThrow({
      where: { id: response.json().id },
    });
    assert.notEqual(stored.tokenHash, token);
    assert.equal(stored.deliveryStatus, "sent");
    assert.equal(await db.user.count({ where: { email: stored.email } }), 0);
    assert.match(String(messages.at(-1)?.html), /Accept invitation/);
    assert.match(String(messages.at(-1)?.html), /#C42121/);
    assert.ok(!String(messages.at(-1)?.html).includes("My-private-admin-2026"));
    const preview = await call("/api/auth/invitations/inspect", { token }, {});
    assert.equal(preview.statusCode, 200, preview.body);
    assert.equal(preview.json().role, "admin");
    const results = await Promise.all([
      accept(token, "08099118701"),
      accept(token, "08099118701"),
    ]);
    assert.deepEqual(results.map((item) => item.statusCode).sort(), [200, 410]);
    assert.equal(
      (await call("/api/auth/invitations/inspect", { token }, {})).statusCode,
      410,
    );
    const admin = await db.user.findUniqueOrThrow({
      where: { email: stored.email },
      include: { wallet: true },
    });
    assert.equal(admin.isSuperAdmin, false);
    assert.equal(admin.mustChangePassword, false);
    assert.equal(admin.wallet?.balanceKobo, 0);
    assert.ok(await checkPassword("My-private-admin-2026", admin.passwordHash));
    const login = await call(
      "/api/auth/login",
      { identifier: admin.email, password: "My-private-admin-2026" },
      { "x-client-type": "native", "x-app-surface": "admin" },
    );
    assert.equal(login.statusCode, 200, login.body);
    const regular = { authorization: "Bearer " + login.json().token };
    assert.equal(
      (await call("/api/admin/overview", undefined, regular)).statusCode,
      200,
    );
    assert.equal(
      (
        await call(
          "/api/admin/invitations",
          {
            name: "Privilege escalation",
            email: "escalation@example.test",
            role: "admin",
          },
          regular,
        )
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await call(
          "/api/admin/users/104290",
          { status: "suspended" },
          regular,
          "PATCH",
        )
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await call("/api/admin/invitations", {
          name: "Privilege escalation",
          email: "escalation@example.test",
          role: "admin",
          isSuperAdmin: true,
        })
      ).statusCode,
      400,
    );
    assert.equal(
      (
        await call("/api/admin/invitations", {
          name: "Existing consumer",
          email: "consumer@verysure.ng",
          role: "admin",
        })
      ).statusCode,
      409,
    );
    assert.equal(
      (
        await call(
          "/api/admin/invitations",
          { name: "Cannot send", email: "nobody@example.test", role: "admin" },
          auth("consumer"),
        )
      ).statusCode,
      403,
    );
    const officerInvite = await call(
      "/api/admin/invitations",
      {
        name: "SON Invited Officer",
        email: "invited-son@example.test",
        role: "monitor",
        organization: "SON",
      },
      regular,
    );
    assert.equal(officerInvite.statusCode, 200, officerInvite.body);
    const officerToken = tokenFromMail();
    assert.equal((await accept(officerToken, "08099118702")).statusCode, 200);
    const officer = await db.user.findUniqueOrThrow({
      where: { email: "invited-son@example.test" },
    });
    assert.equal(officer.role, "monitor");
    assert.equal(officer.organization, "SON");
    assert.equal(officer.isSuperAdmin, false);
    const list = (
      await call("/api/admin/invitations", undefined, regular)
    ).json();
    assert.ok(
      list.items.every((item: { role: string }) => item.role === "monitor"),
    );
    assert.ok(!JSON.stringify(list).includes("tokenHash"));
    assert.equal(
      (
        await call(
          "/api/admin/invitations/" + response.json().id + "/resend",
          {},
          regular,
        )
      ).statusCode,
      403,
    );
    const pending = await call("/api/admin/invitations", {
      name: "Pending Officer",
      email: "pending-officer@example.test",
      role: "monitor",
      organization: "SON",
    });
    assert.equal(pending.statusCode, 200, pending.body);
    const oldToken = tokenFromMail();
    await db.accountInvitation.update({
      where: { id: pending.json().id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    assert.equal(
      (await call("/api/auth/invitations/inspect", { token: oldToken }, {}))
        .statusCode,
      410,
    );
    assert.equal(
      (
        await call(
          "/api/admin/invitations/" + pending.json().id + "/resend",
          {},
        )
      ).statusCode,
      200,
    );
    const freshToken = tokenFromMail();
    assert.notEqual(freshToken, oldToken);
    assert.equal(
      (await call("/api/auth/invitations/inspect", { token: oldToken }, {}))
        .statusCode,
      410,
    );
    assert.equal(
      (
        await call(
          "/api/admin/invitations/" + pending.json().id + "/revoke",
          {},
        )
      ).statusCode,
      200,
    );
    assert.equal((await accept(freshToken, "08099118703")).statusCode, 410);
    fail = true;
    const failed = await call("/api/admin/invitations", {
      name: "Delivery Retry",
      email: "retry-invite@example.test",
      role: "admin",
    });
    assert.equal(failed.statusCode, 502, failed.body);
    assert.ok(!failed.body.includes("private-fixture-password"));
    const failedRow = await db.accountInvitation.findUniqueOrThrow({
      where: { email: "retry-invite@example.test" },
    });
    assert.equal(failedRow.deliveryStatus, "failed");
    assert.equal(failedRow.tokenHash, null);
    assert.equal(await db.user.count({ where: { email: failedRow.email } }), 0);
    fail = false;
    assert.equal(
      (await call("/api/admin/invitations/" + failedRow.id + "/resend", {}))
        .statusCode,
      200,
    );
    assert.equal(
      (await accept(tokenFromMail(), "08099118704")).statusCode,
      200,
    );
    const management = await call(
      "/api/admin/users/" + admin.id,
      { status: "suspended" },
      auth("admin"),
      "PATCH",
    );
    assert.equal(management.statusCode, 200, management.body);
    assert.equal(
      (await call("/api/admin/overview", undefined, regular)).statusCode,
      401,
    );
    assert.equal(
      (await db.user.findUniqueOrThrow({ where: { id: "104290" } })).status,
      "active",
    );
  } finally {
    request.mock.restore();
    Object.assign(config, original);
    await inviteApp.close();
  }
});

test("manufacturer-only funding and consumer/retailer-only optional services are enforced", async () => {
  const policyApp = await buildApp({ logger: false });
  try {
    for (const role of [
      "consumer",
      "retailer",
      "wholesaler",
      "manufacturer",
      "monitor",
      "admin",
    ]) {
      const catalog = await policyApp.inject({
        url: "/api/services/catalog",
        headers: auth(role),
      });
      assert.equal(
        catalog.statusCode,
        ["consumer", "retailer"].includes(role) ? 200 : 403,
        catalog.body,
      );
      if (catalog.statusCode === 200) {
        assert.equal(catalog.json().scanningIsFree, true);
        assert.equal(catalog.json().billingModel, "subscription");
        assert.equal(catalog.json().subscription.amountKobo, 500000);
        assert.equal(catalog.json().subscription.interval, "month");
        assert.equal(catalog.json().subscription.available, false);
        assert.equal(catalog.json().services.length, 2);
        assert.ok(
          catalog
            .json()
            .services.every(
              (service: { available: boolean; priceKobo: number | null }) =>
                service.priceKobo === null,
            ),
        );
      }
      if (role !== "manufacturer") {
        const payment = await policyApp.inject({
          method: "POST",
          url: "/api/payments",
          headers: auth(role),
          payload: {
            amountKobo: 10000,
            method: "Paystack checkout",
            idempotencyKey: randomUUID(),
          },
        });
        assert.equal(payment.statusCode, 403, payment.body);
      }
      const transfer = await policyApp.inject({
        method: "POST",
        url: "/api/wallet/transfer",
        headers: auth(role),
        payload: {
          recipientId: "104287",
          amountKobo: 10000,
          idempotencyKey: randomUUID(),
        },
      });
      assert.equal(transfer.statusCode, 410);
    }
  } finally {
    await policyApp.close();
  }
});

test("customer subscriptions verify payments once, restrict access and match manufacturer declarations", async () => {
  await db.user.update({
    where: { id: "104286" },
    data: { serviceTrialUsed: 3 },
  });
  const original = { ...config };
  Object.assign(config, {
    PAYMENT_PROVIDER: "paystack",
    PAYSTACK_SECRET_KEY: "sk_test_subscriptionFixture",
    ALLOW_DEMO_PAYMENTS: false,
  });
  let amount = 500000;
  let status = "pending";
  let initialized = 0;
  const fetchMock = mock.method(
    globalThis,
    "fetch",
    async (url: string | URL | Request, init?: RequestInit) => {
      const address = String(url);
      if (address.endsWith("/initialize")) {
        initialized++;
        const body = JSON.parse(String(init?.body));
        assert.equal(body.amount, "500000");
        assert.ok(body.callback_url.endsWith("/api/services/callback"));
        return new Response(
          JSON.stringify({
            status: true,
            data: {
              reference: body.reference,
              authorization_url:
                "https://checkout.paystack.com/subscription-fixture",
            },
          }),
        );
      }
      return new Response(
        JSON.stringify({
          status: true,
          data: {
            reference: address.split("/").pop(),
            status,
            amount,
            currency: "NGN",
            domain: "test",
          },
        }),
      );
    },
  );
  try {
    const check = {
      code: "SUB-ALLERGY-TEST",
      concerns: ["milk", "peanuts", "soy"],
    };
    assert.equal((await send("/api/services/check", check)).statusCode, 403);
    assert.equal(
      (
        await send(
          "/api/services/checkout",
          { idempotencyKey: randomUUID() },
          "wholesaler",
        )
      ).statusCode,
      403,
    );
    const input = {
      idempotencyKey: `mobile-${Date.now().toString(36)}-abcdefgh`,
    };
    const [payment, retry] = await Promise.all([
      send("/api/services/checkout", input),
      send("/api/services/checkout", input),
    ]);
    assert.equal(payment.statusCode, 200, payment.body);
    assert.equal(retry.statusCode, 200, retry.body);
    const id = payment.json().id;
    assert.equal(retry.json().id, id);
    assert.equal(initialized, 1);
    assert.equal((await send("/api/services/checkout", input)).json().id, id);
    assert.equal(
      (await send(`/api/services/orders/${id}/verify`, {}, "retailer"))
        .statusCode,
      404,
    );
    assert.equal(
      (await send(`/api/services/orders/${id}/verify`, {})).json().status,
      "pending",
    );
    status = "success";
    amount = 1;
    assert.equal(
      (await send(`/api/services/orders/${id}/verify`, {})).statusCode,
      409,
    );
    amount = 500000;
    const verified = await send(`/api/services/orders/${id}/verify`, {});
    assert.equal(verified.statusCode, 200, verified.body);
    const membership = await db.serviceMembership.findUniqueOrThrow({
      where: { userId: "104286" },
    });
    assert.ok(membership.expiresAt > new Date());
    const raw = JSON.stringify({
      event: "charge.success",
      data: { reference: id, status, amount, currency: "NGN", domain: "test" },
    });
    const webhook = await app.inject({
      method: "POST",
      url: "/api/payments/paystack/webhook",
      headers: {
        "content-type": "application/json",
        "x-paystack-signature": createHmac(
          "sha512",
          config.PAYSTACK_SECRET_KEY!,
        )
          .update(raw)
          .digest("hex"),
      },
      payload: raw,
    });
    assert.equal(webhook.statusCode, 200, webhook.body);
    assert.equal(
      (
        await db.serviceMembership.findUniqueOrThrow({
          where: { userId: "104286" },
        })
      ).expiresAt.toISOString(),
      membership.expiresAt.toISOString(),
    );
    const product = await db.product.create({
      data: {
        manufacturerId: "104288",
        name: "Subscription fixture",
        registrationStatus: "approved",
        category: "Food",
        description: "Test only",
        unit: "pack",
        regulatory: "TEST",
        ingredients: [
          { name: "Whey", quantity: "10%" },
          { name: "Groundnut", quantity: "20%" },
        ],
        allergens: "Milk, peanut",
        batches: {
          create: {
            number: "SUB-FIXTURE-BATCH",
            quantity: 1,
            manufactured: new Date("2026-01-01"),
            expires: new Date("2030-01-01"),
            approvalStatus: "approved",
            paidAt: new Date(),
            codes: { create: { value: check.code, type: "qr" } },
          },
        },
      },
    });
    const result = await send("/api/services/check", check);
    assert.equal(result.statusCode, 200, result.body);
    assert.deepEqual(result.json().matches, ["milk", "peanuts"]);
    assert.equal(
      (await send("/api/services/check", { ...check, code: "UNKNOWN" }))
        .statusCode,
      404,
    );
    const renewal = await send("/api/services/checkout", {
      idempotencyKey: randomUUID(),
    });
    assert.equal(renewal.statusCode, 200, renewal.body);
    assert.equal(
      (await send(`/api/services/orders/${renewal.json().id}/verify`, {}))
        .statusCode,
      200,
    );
    const extended = await db.serviceMembership.findUniqueOrThrow({
      where: { userId: "104286" },
    });
    assert.ok(extended.expiresAt > membership.expiresAt);
    const retailerOrder = await send(
      "/api/services/checkout",
      { idempotencyKey: randomUUID() },
      "retailer",
    );
    assert.equal(retailerOrder.statusCode, 200, retailerOrder.body);
    assert.equal(
      (
        await send(
          `/api/services/orders/${retailerOrder.json().id}/verify`,
          {},
          "retailer",
        )
      ).statusCode,
      200,
    );
    assert.equal(
      (await send("/api/services/check", check, "retailer")).statusCode,
      200,
    );
    await db.serviceMembership.update({
      where: { userId: "104286" },
      data: { expiresAt: new Date(0) },
    });
    assert.equal((await send("/api/services/check", check)).statusCode, 403);
    assert.ok(product.id);
  } finally {
    fetchMock.mock.restore();
    Object.assign(config, original);
  }
});

test("registration edits require Admin recheck and zero-fee imported batches still need Admin review", async () => {
  const details = {
    name: "Revision check product",
    regulatory: "REVISION-001",
    category: "Food",
    unit: "1 pack",
  };
  const response = await send("/api/products", details, "manufacturer");
  assert.equal(response.statusCode, 200, response.body);
  const product = response.json();
  assert.equal(
    (
      await send(
        `/api/admin/products/${product.id}/review`,
        { status: "approved" },
        "admin",
      )
    ).statusCode,
    200,
  );
  const edited = await send(
    `/api/products/${product.id}`,
    { ...details, regulatory: "REVISION-002" },
    "manufacturer",
    "PATCH",
  );
  assert.equal(edited.statusCode, 200, edited.body);
  const afterEdit = await db.product.findUniqueOrThrow({
    where: { id: product.id },
  });
  assert.equal(afterEdit.registrationStatus, "pending");
  assert.equal(afterEdit.registrationReviewedAt, null);
  const input = {
    productId: product.id,
    number: "REVISION-IMPORT-BATCH",
    quantity: 1,
    manufactured: "2026-01-01",
    expires: "2030-01-01",
  };
  assert.equal(
    (await send("/api/batches", input, "manufacturer")).statusCode,
    409,
  );
  assert.equal(
    (
      await send(
        `/api/admin/products/${product.id}/review`,
        { status: "approved" },
        "admin",
      )
    ).statusCode,
    200,
  );
  const oldFee = config.MANUFACTURER_BATCH_FEE_KOBO;
  config.MANUFACTURER_BATCH_FEE_KOBO = 0;
  try {
    const image = await uploadQr(
      `https://labels.example.test/revision/${randomUUID()}`,
      tokens.manufacturer,
    );
    const batch = await send(
      "/api/batches",
      { ...input, qrImageIds: [image.photoId] },
      "manufacturer",
    );
    assert.equal(batch.statusCode, 200, batch.body);
    assert.equal(batch.json().approvalStatus, "pending");
    assert.ok(batch.json().paidAt);
    await submitAndApproveBatch(batch.json().id);
    for (const role of ["consumer", "retailer", "wholesaler"]) {
      const scan = await send(
        "/api/verify",
        { code: image.value, idempotencyKey: randomUUID() },
        role,
      );
      assert.equal(scan.statusCode, 200, scan.body);
      assert.equal(scan.json().verdict, "GENUINE");
      assert.equal(scan.json().chargedKobo, 0);
    }
    await db.productCode.update({
      where: { value: image.value },
      data: { blocked: true },
    });
    assert.equal(
      (
        await send("/api/verify", {
          code: image.value,
          idempotencyKey: randomUUID(),
        })
      ).json().verdict,
      "FAKE",
    );
    await db.productCode.update({
      where: { value: image.value },
      data: { blocked: false },
    });
    await db.batch.update({
      where: { id: batch.json().id },
      data: { status: "recalled" },
    });
    assert.equal(
      (
        await send("/api/verify", {
          code: image.value,
          idempotencyKey: randomUUID(),
        })
      ).json().verdict,
      "FAKE",
    );
  } finally {
    config.MANUFACTURER_BATCH_FEE_KOBO = oldFee;
  }
});

test("product registration does not auto-approve pending, rejected or recalled batches", async () => {
  const product = await db.product.create({
    data: {
      manufacturerId: "104288",
      name: "Legacy registration fixture",
      category: "Food",
      description: "Test only",
      unit: "pack",
      regulatory: "LEGACY-REG-001",
    },
  });
  const make = (
    id: string,
    approvalStatus: "pending" | "rejected",
    status: "active" | "recalled",
  ) =>
    db.batch.create({
      data: {
        id,
        productId: product.id,
        number: id,
        quantity: 1,
        manufactured: new Date("2026-01-01"),
        expires: new Date("2030-01-01"),
        activationFeeKobo: 0,
        approvalStatus,
        status,
        codes: {
          create: {
            value: id + "-code",
            type: "qr",
            blocked: status === "recalled",
          },
        },
      },
    });
  const pending = await make("legacy-pending-one-time", "pending", "active");
  const rejected = await make("legacy-rejected-one-time", "rejected", "active");
  const recalled = await make(
    "legacy-recalled-one-time",
    "pending",
    "recalled",
  );
  assert.equal(
    (
      await send(
        `/api/manufacturer/batches/${pending.id}/pay`,
        {},
        "manufacturer",
      )
    ).statusCode,
    409,
  );
  assert.equal(
    (
      await send(
        `/api/admin/products/${product.id}/review`,
        { status: "approved" },
        "admin",
      )
    ).statusCode,
    200,
  );
  assert.equal(
    (await db.batch.findUniqueOrThrow({ where: { id: pending.id } }))
      .approvalStatus,
    "pending",
  );
  assert.equal(
    (await db.batch.findUniqueOrThrow({ where: { id: rejected.id } }))
      .approvalStatus,
    "rejected",
  );
  assert.equal(
    (await db.batch.findUniqueOrThrow({ where: { id: recalled.id } })).status,
    "recalled",
  );
  assert.equal(
    (
      await db.productCode.findUniqueOrThrow({
        where: { value: recalled.id + "-code" },
      })
    ).blocked,
    true,
  );
  assert.equal(
    (
      await send(
        `/api/manufacturer/batches/${rejected.id}/pay`,
        {},
        "manufacturer",
      )
    ).statusCode,
    409,
  );
  assert.equal(
    (
      await send(
        `/api/manufacturer/batches/${recalled.id}/pay`,
        {},
        "manufacturer",
      )
    ).statusCode,
    409,
  );
  assert.equal(
    (
      await send("/api/verify", {
        code: pending.id + "-code",
        idempotencyKey: randomUUID(),
      })
    ).json().verdict,
    "UNKNOWN",
  );
});

test("existing printed QR values register unchanged and scan without replacement labels", async () => {
  // Give this scenario its own client IP so unrelated scenarios do not exhaust
  // the production rate limiter before the import journey is exercised.
  const send = (url: string, payload: unknown, account = "consumer") =>
    app.inject({
      method: "POST",
      url,
      remoteAddress: "198.51.100.120",
      headers: auth(account),
      payload: payload as Record<string, unknown>,
    });

  const values = [
    "0000000123456789",
    "https://labels.example.test/Existing/AbC?lot=old&unit=01",
    " BRAND-X-0007 ",
  ];
  const input = {
    productId: "sample-p1",
    number: "PREPRINTED-QR-VALUES",
    quantity: values.length,
    manufactured: "2026-01-01",
    expires: "2030-01-01",
    existingCodes: values,
  };
  const created = await send("/api/batches", input, "manufacturer");
  assert.equal(created.statusCode, 200, created.body);
  const batch = created.json();
  assert.equal(batch.approvalStatus, "pending");
  const stored = await db.productCode.findMany({
    where: { batchId: batch.id },
  });
  assert.deepEqual(stored.map((c) => c.value).sort(), [...values].sort());
  assert.ok(stored.every((c) => c.type === "qr" && c.photoId === null));
  assert.equal(
    (
      await send("/api/verify", {
        code: values[0],
        idempotencyKey: randomUUID(),
      })
    ).json().verdict,
    "UNKNOWN",
  );
  await db.wallet.update({
    where: { userId: "104288" },
    data: { balanceKobo: 1000000 },
  });
  assert.equal(
    (
      await send(
        `/api/manufacturer/batches/${batch.id}/pay`,
        {},
        "manufacturer",
      )
    ).statusCode,
    200,
  );
  await submitAndApproveBatch(batch.id);
  for (const role of ["consumer", "retailer", "wholesaler"])
    for (const code of values) {
      const scanned = await send(
        "/api/verify",
        { code, idempotencyKey: randomUUID() },
        role,
      );
      assert.equal(scanned.statusCode, 200, scanned.body);
      assert.equal(scanned.json().verdict, "GENUINE");
      assert.equal(scanned.json().code, code);
      assert.equal(scanned.json().chargedKobo, 0);
    }
  assert.equal(
    (
      await send("/api/verify", {
        code: values[1].toLowerCase(),
        idempotencyKey: randomUUID(),
      })
    ).json().verdict,
    "UNKNOWN",
  );
  const before = await db.batch.count();
  for (const invalid of [
    {
      ...input,
      number: "PREPRINTED-DUPLICATES",
      quantity: 2,
      existingCodes: ["duplicate-new", "duplicate-new"],
    },
    { ...input, number: "PREPRINTED-MISMATCH", quantity: 1 },
    { ...input, number: "PREPRINTED-EMPTY", existingCodes: [] },
    { ...input, number: "PREPRINTED-TWO-SOURCES", qrImageIds: [randomUUID()] },
    {
      ...input,
      number: "PREPRINTED-NUMBER",
      quantity: 1,
      existingCodes: [123456],
    },
    {
      ...input,
      number: "PREPRINTED-CONTROL",
      quantity: 1,
      existingCodes: ["bad\ncode"],
    },
  ])
    assert.equal(
      (await send("/api/batches", invalid, "manufacturer")).statusCode,
      400,
    );
  assert.equal(await db.batch.count(), before);
  const conflict = await send(
    "/api/batches",
    {
      ...input,
      number: "PREPRINTED-CONFLICT",
      quantity: 2,
      existingCodes: [values[0], "must-not-create-on-conflict"],
    },
    "manufacturer",
  );
  assert.equal(conflict.statusCode, 409, conflict.body);
  assert.equal(
    await db.productCode.count({
      where: { value: "must-not-create-on-conflict" },
    }),
    0,
  );
  assert.equal(await db.batch.count(), before);
  assert.equal(
    (await db.productCode.findUniqueOrThrow({ where: { value: values[0] } }))
      .batchId,
    batch.id,
  );
  const contested = "PREPRINTED-RACE-" + randomUUID();
  const raced = await Promise.all(
    [1, 2].map((n) =>
      send(
        "/api/batches",
        {
          ...input,
          number: `PREPRINTED-RACE-${n}`,
          quantity: 1,
          existingCodes: [contested],
        },
        "manufacturer",
      ),
    ),
  );
  assert.deepEqual(raced.map((r) => r.statusCode).sort(), [200, 409]);
  assert.equal(await db.productCode.count({ where: { value: contested } }), 1);
  const report = await send("/api/reports", {
    product: "Preprinted QR product",
    code: values[2],
    description: "The label appears damaged; please investigate.",
  });
  assert.equal(report.statusCode, 200, report.body);
  assert.equal(
    (await db.report.findUniqueOrThrow({ where: { id: report.json().id } }))
      .code,
    values[2],
  );
  const audit = await db.auditLog.findFirstOrThrow({
    where: { targetId: batch.id, action: "batch.create" },
  });
  assert.equal(
    (audit.details as { codeSource: string }).codeSource,
    "existing-values",
  );
});

test("mobile report history searches and filters 23 own reports across compact pages", async () => {
  const stamp = randomUUID();
  const statuses = ["open", "investigating", "resolved"] as const;
  await db.report.createMany({
    data: Array.from({ length: 23 }, (_, i) => ({
      userId: "104286",
      product: `Compact-${stamp} product ${i}`,
      code: `COMPACT-${stamp}-${i}`,
      description: `Unique detail phrase ${i}; investigate this packaging.`,
      status: statuses[i % 3],
      createdAt: new Date(Date.UTC(2026, 11, 1, 0, 0, i)),
    })),
  });
  await db.report.create({
    data: {
      userId: "104287",
      product: `Compact-${stamp} private retailer report`,
      code: "PRIVATE-OTHER-USER",
      description: "This report must not appear in another user's report list.",
    },
  });
  const get = (query: string) =>
    app.inject({
      url: `/api/mobile/reports?${query}`,
      headers: auth("consumer"),
      remoteAddress: "198.51.100.121",
    });
  const params = new URLSearchParams({ search: `Compact-${stamp}` });
  const first = await get(String(params));
  assert.equal(first.statusCode, 200, first.body);
  assert.equal(first.json().total, 23);
  assert.equal(first.json().items.length, 10);
  assert.ok(first.json().nextCursor);
  assert.ok(
    first
      .json()
      .items.every(
        (item: { userId: string; assignedToId?: string }) =>
          item.userId === "104286" && item.assignedToId === undefined,
      ),
  );
  params.set("cursor", first.json().nextCursor);
  const second = await get(String(params));
  assert.equal(second.json().total, 23);
  assert.equal(second.json().items.length, 10);
  params.set("cursor", second.json().nextCursor);
  const third = await get(String(params));
  assert.equal(third.json().items.length, 3);
  assert.equal(third.json().nextCursor, null);
  assert.equal(
    new Set(
      [
        ...first.json().items,
        ...second.json().items,
        ...third.json().items,
      ].map((item) => item.id),
    ).size,
    23,
  );
  params.delete("cursor");
  for (const [status, expected] of [
    ["open", 8],
    ["investigating", 8],
    ["resolved", 7],
  ] as const) {
    params.set("status", status);
    const filtered = await get(String(params));
    assert.equal(filtered.statusCode, 200, filtered.body);
    assert.equal(filtered.json().total, expected);
    assert.ok(
      filtered
        .json()
        .items.every((item: { status: string }) => item.status === status),
    );
  }
  params.delete("status");
  params.set("search", `COMPACT-${stamp}-21`);
  assert.equal((await get(String(params))).json().total, 1);
  params.set("search", "Unique detail phrase 17");
  assert.equal((await get(String(params))).json().total, 1);
  params.set("search", `no-match-${stamp}`);
  const empty = await get(String(params));
  assert.equal(empty.json().total, 0);
  assert.deepEqual(empty.json().items, []);
  assert.equal((await get("status=invalid")).statusCode, 400);
  assert.equal((await get("limit=51")).statusCode, 400);
});

test("Zoho signup delivers private codes for mobile buyers and web manufacturers", async () => {
  const original = { ...config };
  Object.assign(config, {
    OTP_PROVIDER: "zoho",
    ZOHO_CPAAS_API_KEY: "test-only-zoho-key",
    ZOHO_FROM: "Verysure <sender@example.test>",
  });
  let code = "";
  let recipient = "";
  let reject = false;
  let requests = 0;
  const request = mock.method(
    globalThis,
    "fetch",
    async (_input: string | URL | Request, init?: RequestInit) => {
      requests++;
      if (reject) return new Response("Provider unavailable", { status: 503 });
      const email = JSON.parse(String(init?.body)) as {
        To: string;
        HtmlBody: string;
      };
      recipient = email.To;
      code = email.HtmlBody.match(/font-size:36px[^>]*>(\d{6})<\/div>/)?.[1]
        ?? "";
      assert.ok(code);
      assert.ok(email.HtmlBody.includes(code));
      return new Response(JSON.stringify({ status: "success" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  );
  try {
    const stamp = randomUUID();
    for (const [index, role] of (
      ["consumer", "retailer", "manufacturer"] as const
    ).entries()) {
      const surface = role === "manufacturer" ? "dashboard" : "mobile";
      const headers = {
        "x-app-surface": surface,
        ...(surface === "mobile"
          ? { "x-client-type": "native" }
          : { origin: "http://localhost:8081" }),
      };
      const email = `zoho-${role}-${stamp}@example.test`;
      const payload = {
        name: `Zoho ${role}`,
        email,
        phone: `0809555000${index}`,
        password: "Zoho-signup-password-2026",
        address: "Signup test address",
        role,
        ...(role !== "consumer" ? { company: `Zoho ${role}` } : {}),
        ...(role === "manufacturer"
          ? { rc: "RC-ZOHO", category: "Food & beverages", agency: "NAFDAC" }
          : {}),
      };
      const requested = await app.inject({
        method: "POST",
        url: "/api/auth/request-code",
        remoteAddress: `198.51.100.${210 + index}`,
        headers,
        payload,
      });
      assert.equal(requested.statusCode, 200, requested.body);
      assert.equal(requested.json().demoCode, undefined);
      assert.equal(recipient, email);
      assert.equal(await db.user.findUnique({ where: { email } }), null);
      const activated = await app.inject({
        method: "POST",
        url: "/api/auth/register",
        remoteAddress: `198.51.100.${210 + index}`,
        headers,
        payload: { challengeId: requested.json().challengeId, code },
      });
      assert.equal(activated.statusCode, 200, activated.body);
      assert.equal(
        (await db.user.findUniqueOrThrow({ where: { email } })).role,
        role,
      );
    }
    reject = true;
    const email = `zoho-failure-${stamp}@example.test`;
    const failed = await app.inject({
      method: "POST",
      url: "/api/auth/request-code",
      remoteAddress: "198.51.100.219",
      headers: { "x-app-surface": "mobile", "x-client-type": "native" },
      payload: {
        name: "Delivery failure",
        email,
        phone: "08095550009",
        password: "Zoho-signup-password-2026",
        address: "Signup test address",
        role: "consumer",
      },
    });
    assert.equal(failed.statusCode, 502, failed.body);
    assert.equal(await db.user.findUnique({ where: { email } }), null);
    assert.equal(
      (await db.otpChallenge.findFirstOrThrow({ where: { email } })).consumed,
      true,
    );
    assert.equal(requests, 4);
  } finally {
    request.mock.restore();
    Object.assign(config, original);
  }
});

test("manufacturer signup, private documents, Admin review and paid batch drafts connect end to end", async () => {
  const app = await buildApp({ logger: false });

  const send = (url: string, payload: object, account = "consumer") =>
    app.inject({ method: "POST", url, headers: auth(account), payload });
  const originalOtp = config.OTP_PROVIDER;
  config.OTP_PROVIDER = "demo";
  const stamp = randomUUID();
  const email = `onboarding-${stamp}@example.test`;
  const headers = { "x-app-surface": "dashboard", "x-client-type": "native" };
  try {
    const requested = await app.inject({
      method: "POST",
      url: "/api/auth/request-code",
      remoteAddress: "198.51.100.231",
      headers,
      payload: {
        name: "New company owner",
        email,
        phone: "08095550991",
        password: "Onboarding-password-2026",
        address: "Lagos, Nigeria",
        role: "manufacturer",
        company: "New onboarding company",
        rc: `RC-${stamp}`,
        category: "Water",
      },
    });
    assert.equal(requested.statusCode, 200, requested.body);
    const registered = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      remoteAddress: "198.51.100.231",
      headers,
      payload: {
        challengeId: requested.json().challengeId,
        code: requested.json().demoCode,
      },
    });
    assert.equal(registered.statusCode, 200, registered.body);
    const makerId = registered.json().userId;
    const token = registered.json().token;
    assert.ok(token);
    const command = (url: string, payload: object) =>
      app.inject({
        method: "POST",
        url,
        headers: { authorization: `Bearer ${token}` },
        payload,
      });
    assert.equal(
      (await command("/api/products", { name: "Not allowed yet" })).statusCode,
      403,
    );
    const bytes = Buffer.from(
      "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n",
    );
    const boundary = "doc-" + stamp;
    const upload = (who: string, content = bytes) =>
      app.inject({
        method: "POST",
        url: "/api/manufacturer/documents",
        headers: {
          authorization: `Bearer ${who}`,
          "content-type": `multipart/form-data; boundary=${boundary}`,
        },
        payload: Buffer.concat([
          Buffer.from(
            `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="company-registration.pdf"\r\nContent-Type: application/pdf\r\n\r\n`,
          ),
          content,
          Buffer.from(`\r\n--${boundary}--\r\n`),
        ]),
      });
    assert.equal((await upload(tokens.consumer)).statusCode, 403);
    assert.equal(
      (await upload(token, Buffer.from("not a pdf"))).statusCode,
      400,
    );
    const document = await upload(token);
    assert.equal(document.statusCode, 200, document.body);
    const file = await db.photo.findUniqueOrThrow({
      where: { id: document.json().photoId },
    });
    assert.equal(file.kind, "document");
    assert.equal(file.mimeType, "application/pdf");
    const link = new URL(document.json().url);
    const downloaded = await app.inject({ url: link.pathname + link.search });
    assert.equal(downloaded.statusCode, 200);
    assert.match(
      String(downloaded.headers["content-type"]),
      /application\/pdf/,
    );
    assert.deepEqual(downloaded.rawPayload, bytes);
    assert.equal(
      (
        await app.inject({
          url: `/api/photos/${file.id}/link`,
          headers: auth("monitor"),
        })
      ).statusCode,
      404,
    );
    assert.equal(
      (
        await app.inject({
          url: `/api/photos/${file.id}/link`,
          headers: auth("admin"),
        })
      ).statusCode,
      404,
    );
    assert.equal(
      (
        await command("/api/manufacturer/application", {
          name: "New onboarding company",
          rc: `RC-${stamp}`,
          category: "Water",
          documentPhotoIds: [file.id],
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (
        await app.inject({
          url: `/api/photos/${file.id}/link`,
          headers: auth("admin"),
        })
      ).statusCode,
      200,
    );
    assert.equal(
      (
        await send(
          `/api/admin/manufacturers/${makerId}/review`,
          { status: "approved" },
          "monitor",
        )
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await send(
          `/api/admin/manufacturers/${makerId}/review`,
          { status: "approved" },
          "admin",
        )
      ).statusCode,
      200,
    );
    const details = {
      name: "Onboarding water",
      category: "Water",
      unit: "500 ml",
      regulatory: `TEST-${stamp}`,
    };
    assert.equal(
      (
        await command("/api/products", {
          ...details,
          referencePhotoIds: [file.id],
        })
      ).statusCode,
      400,
    );
    const product = await command("/api/products", details);
    assert.equal(product.statusCode, 200, product.body);
    assert.equal(
      (
        await send(
          `/api/admin/products/${product.json().id}/review`,
          { status: "approved" },
          "monitor",
        )
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await send(
          `/api/admin/products/${product.json().id}/review`,
          { status: "approved" },
          "admin",
        )
      ).statusCode,
      200,
    );
    const value = `https://labels.example.test/onboarding/${stamp}`;
    const created = await command("/api/batches", {
      productId: product.json().id,
      number: `DRAFT-${stamp}`,
      quantity: 1,
      manufactured: "2026-12-01",
      expires: "2028-12-01",
      existingCodes: [value],
    });
    assert.equal(created.statusCode, 200, created.body);
    const batch = created.json();
    assert.equal(batch.submissionStatus, "draft");
    assert.equal(batch.approvalStatus, "pending");
    assert.equal(batch.paidAt, null);
    const editDraft = () =>
      app.inject({
        method: "PATCH",
        url: `/api/manufacturer/batches/${batch.id}/draft`,
        headers: { authorization: `Bearer ${token}` },
        payload: {
          number: `CORRECTED-${stamp}`,
          manufactured: "2026-12-02",
          expires: "2028-12-02",
        },
      });
    const edited = await editDraft();
    assert.equal(edited.statusCode, 200, edited.body);
    assert.equal(
      (await db.batch.findUniqueOrThrow({ where: { id: batch.id } })).number,
      `CORRECTED-${stamp}`,
    );

    const scan = () =>
      send("/api/verify", { code: value, idempotencyKey: randomUUID() });
    assert.equal((await scan()).json().verdict, "UNKNOWN");
    assert.equal(
      (await command(`/api/manufacturer/batches/${batch.id}/submit`, {}))
        .statusCode,
      402,
    );
    assert.equal(
      (await db.batch.findUniqueOrThrow({ where: { id: batch.id } }))
        .submissionStatus,
      "draft",
    );
    assert.equal(
      (
        await send(
          `/api/admin/batches/${batch.id}/review`,
          { status: "approved" },
          "admin",
        )
      ).statusCode,
      409,
    );
    const funding = await command("/api/payments", {
      amountKobo: batch.activationFeeKobo,
      method: "International card",
      idempotencyKey: randomUUID(),
    });
    assert.equal(funding.statusCode, 200, funding.body);
    assert.equal(
      (await command(`/api/payments/${funding.json().id}/confirm-demo`, {}))
        .statusCode,
      200,
    );
    const submissions = await Promise.all(
      [1, 2, 3].map(() =>
        command(`/api/manufacturer/batches/${batch.id}/submit`, {}),
      ),
    );
    assert.equal((await editDraft()).statusCode, 409);
    assert.ok(
      submissions.every((response) => response.statusCode === 200),
      submissions.map((response) => response.body).join("\n"),
    );
    assert.equal(
      await db.walletTransaction.count({
        where: { reference: batch.id, type: "charge" },
      }),
      1,
    );
    assert.equal((await scan()).json().verdict, "UNKNOWN");
    assert.equal(
      (
        await send(
          `/api/admin/batches/${batch.id}/review`,
          { status: "approved" },
          "monitor",
        )
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await send(
          `/api/admin/batches/${batch.id}/review`,
          {
            status: "rejected",
            reason: "Please check the supplied batch details.",
          },
          "admin",
        )
      ).statusCode,
      200,
    );
    assert.equal((await editDraft()).statusCode, 200);
    assert.equal(
      (await command(`/api/manufacturer/batches/${batch.id}/submit`, {}))
        .statusCode,
      200,
    );
    assert.equal(
      await db.walletTransaction.count({
        where: { reference: batch.id, type: "charge" },
      }),
      1,
    );
    assert.equal(
      (
        await send(
          `/api/admin/batches/${batch.id}/review`,
          { status: "approved" },
          "admin",
        )
      ).statusCode,
      200,
    );
    assert.equal((await scan()).json().verdict, "GENUINE");
    assert.equal(
      (await app.inject({ url: "/api/analytics", headers: auth("monitor") }))
        .statusCode,
      403,
    );
    assert.equal(
      (
        await app.inject({
          url: "/api/monitor/verifications",
          headers: auth("monitor"),
        })
      ).statusCode,
      403,
    );
  } finally {
    config.OTP_PROVIDER = originalOtp;
    await app.close();
  }
});

test("consumer and retailer each get three persistent successful ingredient checks before subscribing", async () => {
  const trialApp = await buildApp({ logger: false });
  const stamp = randomUUID();
  const password = "Trial-check-password-2026";
  const passwordHash = await hashPassword(password);
  const product = await db.product.create({
    data: {
      manufacturerId: "104288",
      name: "Trial milk declaration",
      category: "Food",
      description: "Isolated test fixture",
      unit: "250 ml",
      regulatory: "LOCAL-TRIAL",
      registrationStatus: "approved",
      ingredients: [{ name: "Milk", quantity: "100", unit: "ml" }],
      allergens: "Milk",
    },
  });
  const batch = await db.batch.create({
    data: {
      productId: product.id,
      number: `TRIAL-${stamp}`,
      quantity: 1,
      manufactured: new Date("2026-01-01"),
      expires: new Date("2031-01-01"),
      agency: "NAFDAC",
      approvalStatus: "approved",
      activationFeeKobo: 0,
      paidAt: new Date(),
    },
  });
  const value = `VS-TRIAL-${stamp}`;
  await db.productCode.create({
    data: { value, batchId: batch.id, type: "qr" },
  });
  try {
    for (const [index, role] of (["consumer", "retailer"] as const).entries()) {
      const id = String(730101 + index);
      const email = `trial-${role}-${stamp}@example.test`;
      await db.user.create({
        data: {
          id,
          email,
          name: `Trial ${role}`,
          phone: `0807301010${index}`,
          address: "Test address",
          passwordHash,
          role,
          wallet: { create: {} },
        },
      });
      let token = "";
      const login = async () => {
        const response = await trialApp.inject({
          method: "POST",
          url: "/api/auth/login",
          headers: { "x-client-type": "native", "x-app-surface": "mobile" },
          payload: { identifier: email, password },
        });
        assert.equal(response.statusCode, 200, response.body);
        token = response.json().token;
      };
      await login();
      const catalog = () =>
        trialApp.inject({
          url: "/api/services/catalog",
          headers: { authorization: `Bearer ${token}` },
        });
      const check = (payload: object) =>
        trialApp.inject({
          method: "POST",
          url: "/api/services/check",
          headers: { authorization: `Bearer ${token}` },
          payload,
        });
      assert.equal((await catalog()).json().trial.remaining, 3);
      assert.equal(
        (
          await check({
            code: "MISSING-TRIAL-CODE",
            concerns: ["milk"],
            idempotencyKey: randomUUID(),
          })
        ).statusCode,
        404,
      );
      assert.equal(
        (
          await check({
            code: value,
            concerns: [],
            idempotencyKey: randomUUID(),
          })
        ).statusCode,
        400,
      );
      assert.equal((await catalog()).json().trial.remaining, 3);
      const first = {
        code: value,
        concerns: ["milk"],
        idempotencyKey: randomUUID(),
      };
      const duplicates = await Promise.all([check(first), check(first)]);
      assert.ok(duplicates.every((response) => response.statusCode === 200));
      assert.equal(
        duplicates[0].json().checkedAt,
        duplicates[1].json().checkedAt,
      );
      assert.deepEqual(duplicates[0].json().matches, ["milk"]);
      assert.equal((await catalog()).json().trial.remaining, 2);
      assert.equal(
        (await check({ ...first, concerns: ["sugar"] })).statusCode,
        409,
      );
      assert.equal(
        (
          await trialApp.inject({
            method: "POST",
            url: "/api/auth/logout",
            headers: { authorization: `Bearer ${token}` },
            payload: {},
          })
        ).statusCode,
        200,
      );
      await login();
      assert.equal((await catalog()).json().trial.remaining, 2);
      for (const remaining of [1, 0]) {
        const response = await check({
          code: value,
          concerns: ["milk"],
          idempotencyKey: randomUUID(),
        });
        assert.equal(response.statusCode, 200, response.body);
        assert.equal(response.json().trial.remaining, remaining);
      }
      const fourth = await check({
        code: value,
        concerns: ["milk"],
        idempotencyKey: randomUUID(),
      });
      assert.equal(fourth.statusCode, 403, fourth.body);
      assert.equal(fourth.json().code, "SUBSCRIPTION_REQUIRED");
      assert.equal(await db.serviceCheck.count({ where: { userId: id } }), 3);
      assert.equal(
        (await db.user.findUniqueOrThrow({ where: { id } })).serviceTrialUsed,
        3,
      );
      const scan = await trialApp.inject({
        method: "POST",
        url: "/api/verify",
        headers: { authorization: `Bearer ${token}` },
        payload: { code: value, idempotencyKey: randomUUID() },
      });
      assert.equal(scan.statusCode, 200, scan.body);
      assert.equal(scan.json().chargedKobo, 0);
      await db.serviceMembership.create({
        data: { userId: id, expiresAt: new Date(Date.now() + 86400000) },
      });
      const subscribed = await check({
        code: value,
        concerns: ["milk"],
        idempotencyKey: randomUUID(),
      });
      assert.equal(subscribed.statusCode, 200, subscribed.body);
      assert.equal(subscribed.json().membership.active, true);
      assert.equal(
        (await db.user.findUniqueOrThrow({ where: { id } })).serviceTrialUsed,
        3,
      );
    }
  } finally {
    await trialApp.close();
  }
});

test("concurrent trial requests cannot exceed three checks and invalid products do not consume one", async () => {
  const trialApp = await buildApp({ logger: false });
  try {
    const id = "730103";
    const password = "Trial-race-password-2026";
    await db.user.create({
      data: {
        id,
        name: "Trial concurrency",
        email: "trial-race@example.test",
        phone: "08073010300",
        address: "Test address",
        role: "consumer",
        passwordHash: await hashPassword(password),
        wallet: { create: {} },
      },
    });
    const login = await trialApp.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-client-type": "native", "x-app-surface": "mobile" },
      payload: { identifier: "trial-race@example.test", password },
    });
    assert.equal(login.statusCode, 200, login.body);
    const headers = { authorization: `Bearer ${login.json().token}` };
    const eligible = await db.productCode.findFirstOrThrow({
      where: { batch: { number: { startsWith: "TRIAL-" } } },
    });
    const check = () =>
      trialApp.inject({
        method: "POST",
        url: "/api/services/check",
        headers,
        payload: {
          code: eligible.value,
          concerns: ["milk"],
          idempotencyKey: randomUUID(),
        },
      });
    await db.productCode.update({
      where: { value: eligible.value },
      data: { blocked: true },
    });
    assert.equal((await check()).statusCode, 404);
    assert.equal(
      (await db.user.findUniqueOrThrow({ where: { id } })).serviceTrialUsed,
      0,
    );
    await db.productCode.update({
      where: { value: eligible.value },
      data: { blocked: false },
    });
    const responses = await Promise.all(Array.from({ length: 10 }, check));
    assert.equal(
      responses.filter((response) => response.statusCode === 200).length,
      3,
    );
    assert.equal(
      responses.filter((response) => response.statusCode === 403).length,
      7,
    );
    assert.equal(
      (await db.user.findUniqueOrThrow({ where: { id } })).serviceTrialUsed,
      3,
    );
    assert.equal(await db.serviceCheck.count({ where: { userId: id } }), 3);
  } finally {
    await trialApp.close();
  }
});


test("partial batch drafts recover, remain private and cannot reappear after deletion", async () => {
  const draftId = randomUUID();
  const data = { source: "upload", form: { number: "Only started typing", quantity: "10", manufactured: "", expires: "" }, imported: [], existingCodes: [], rawCodes: "" };
  const path = `/api/manufacturer/batch-drafts/${draftId}`;
  let response = await send(path, data, "consumer", "PATCH");
  assert.equal(response.statusCode, 403);
  response = await send(path, data, "manufacturer", "PATCH");
  assert.equal(response.statusCode, 200, response.body);
  const stored = await db.batchDraft.findUniqueOrThrow({ where: { id: draftId } });
  assert.equal((stored.data as any).form.number, data.form.number);
  const listing = await app.inject({ url: "/api/manufacturer/batch-drafts", headers: auth("manufacturer") });
  assert.ok(listing.json().items.some((v: any) => v.id === draftId));
  const foreign = await app.inject({ url: "/api/manufacturer/batch-drafts", headers: auth("foods") });
  assert.equal(foreign.statusCode, 200, foreign.body);
  assert.ok(!foreign.json().items.some((v: any) => v.id === draftId));
  assert.equal((await send(path, data, "foods", "PATCH")).statusCode, 404);
  assert.equal((await app.inject({ method: "DELETE", url: path, headers: auth("foods") })).statusCode, 404);
  assert.equal((await app.inject({ method: "DELETE", url: path, headers: auth("manufacturer") })).statusCode, 200);
  assert.equal((await send(path, data, "manufacturer", "PATCH")).statusCode, 409);
  const deleted = await app.inject({ url: "/api/manufacturer/batch-drafts", headers: auth("manufacturer") });
  assert.ok(!deleted.json().items.some((v: any) => v.id === draftId));
  assert.ok(deleted.json().closedIds.includes(draftId));
});

test("Next creates one unpaid batch, wallet payment settles once and only unpaid drafts can be deleted", async () => {
  const draftId = randomUUID();
  const number = `AUTOSAVE-${randomUUID()}`;
  const data = { product: { id: "sample-p1", name: "Paracetamol", unit: "20 tablets" }, source: "generate", form: { number, quantity: "2", manufactured: "2026-01-01", expires: "2029-01-01" }, imported: [], existingCodes: [], rawCodes: "" };
  const path = `/api/manufacturer/batch-drafts/${draftId}`;
  const oldWallet = await db.wallet.findUniqueOrThrow({ where: { userId: "104288" } });
  let batchId: string | undefined;
  try {
    assert.equal((await send(path, data, "manufacturer", "PATCH")).statusCode, 200);
    const input = { draftId, productId: "sample-p1", number, quantity: 2, manufactured: "2026-01-01", expires: "2029-01-01", type: "qr" };
    const responses = await Promise.all([send("/api/batches", input, "manufacturer"), send("/api/batches", input, "manufacturer")]);
    for(const r of responses) assert.equal(r.statusCode, 200, r.body);
    batchId = responses[0].json().id;
    assert.equal(responses[1].json().id, batchId);
    assert.equal(await db.batch.count({ where: { number } }), 1);
    const batch = await db.batch.findUniqueOrThrow({ where: { id: batchId } });
    assert.equal(batch.submissionStatus, "draft");
    assert.equal(batch.paidAt, null);
    assert.equal((await db.wallet.findUniqueOrThrow({ where: { userId: "104288" } })).balanceKobo, oldWallet.balanceKobo);
    // A late autosave cannot undo Next or recreate an unfinished entry.
    assert.equal((await send(path, { ...data, form: { ...data.form, number: "STALE" } }, "manufacturer", "PATCH")).statusCode, 200);
    assert.equal((await db.batch.findUniqueOrThrow({ where: { id: batchId } })).number, number);
    await db.wallet.update({ where: { userId: "104288" }, data: { balanceKobo: 0 } });
    const insufficient = await send(`/api/manufacturer/batches/${batchId}/submit`, {}, "manufacturer");
    assert.equal(insufficient.statusCode, 402, insufficient.body);
    assert.equal((await db.batch.findUniqueOrThrow({ where: { id: batchId } })).submissionStatus, "draft");
    await db.wallet.update({ where: { userId: "104288" }, data: { balanceKobo: batch.activationFeeKobo + 50000 } });
    const paid = await Promise.all([send(`/api/manufacturer/batches/${batchId}/submit`, {}, "manufacturer"), send(`/api/manufacturer/batches/${batchId}/submit`, {}, "manufacturer")]);
    for(const r of paid) assert.equal(r.statusCode, 200, r.body);
    assert.equal((await db.wallet.findUniqueOrThrow({ where: { userId: "104288" } })).balanceKobo, 50000);
    assert.equal(await db.walletTransaction.count({ where: { userId: "104288", reference: batchId, type: "charge" } }), 1);
    const locked = await app.inject({ method: "DELETE", url: `/api/manufacturer/batches/${batchId}/draft`, headers: auth("manufacturer") });
    assert.equal(locked.statusCode, 409, locked.body);
    const second = await send("/api/batches", { ...input, draftId: undefined, number: number + "-DELETE" }, "manufacturer");
    assert.equal(second.statusCode, 200, second.body);
    const otherId = second.json().id;
    const denied = await app.inject({ method: "DELETE", url: `/api/manufacturer/batches/${otherId}/draft`, headers: auth("foods") });
    assert.equal(denied.statusCode, 404);
    const removed = await app.inject({ method: "DELETE", url: `/api/manufacturer/batches/${otherId}/draft`, headers: auth("manufacturer") });
    assert.equal(removed.statusCode, 200, removed.body);
    assert.equal(await db.productCode.count({ where: { batchId: otherId } }), 0);
    assert.equal(await db.batch.count({ where: { id: otherId } }), 0);
  } finally {
    await db.wallet.update({ where: { userId: "104288" }, data: { balanceKobo: oldWallet.balanceKobo } });
    if(batchId) {
      await db.walletTransaction.deleteMany({ where: { reference: batchId } });
      await db.productCode.deleteMany({ where: { batchId } });
      await db.batch.deleteMany({ where: { id: batchId } });
    }
  }
});


test("registration numbers are required and product reports show linked registration details with original submission time", async () => {
  const base = { name: "Registration required", category: "Medicines", unit: "20 tablets" };
  for(const input of [base, { ...base, regulatory: "   " }]) {
    const response = await send("/api/products", input, "manufacturer");
    assert.equal(response.statusCode, 400, response.body);
  }
  const registered = await db.product.findUniqueOrThrow({ where: { id: "sample-p1" }, include: { manufacturer: true } });
  const marker = `registration-report-${randomUUID()}`;
  const before = Date.now();
  const known = await send("/api/reports", { product: marker, code: "VS-EMZR-2026-0001", description: "The printed label appears different from the original." });
  assert.equal(known.statusCode, 200, known.body);
  const unknown = await send("/api/reports", { product: registered.name, code: marker, description: "A product with a similar name but an unregistered code." });
  assert.equal(unknown.statusCode, 200, unknown.body);
  const ids = [known.json().id, unknown.json().id];
  try {
    for(const [endpoint, account] of [["/api/admin/reports", "admin"], ["/api/monitor/reports", "monitor"]]) {
      const response = await app.inject({ url: endpoint, headers: auth(account) });
      assert.equal(response.statusCode, 200, response.body);
      const item = response.json().items.find((v: any) => v.id === ids[0]);
      assert.ok(item);
      assert.deepEqual(item.registration, { number: registered.regulatory, agency: "NAFDAC", productName: registered.name, manufacturer: registered.manufacturer.name, batchNumber: "NAFDAC-202610-00042" });
      assert.equal(item.date, new Date(known.json().createdAt).toISOString());
      assert.ok(Date.parse(item.date) >= before);
      assert.equal(response.json().items.find((v: any) => v.id === ids[1]).registration, undefined);
      if(account === "monitor") assert.deepEqual(item.user, { name: "Customer", email: "" });
    }
    const denied = await app.inject({ url: "/api/monitor/reports", headers: auth("manufacturer") });
    assert.equal(denied.statusCode, 403);
  } finally { await db.report.deleteMany({ where: { id: { in: ids } } }); }
});


test("verification stores the product name and keeps it searchable when the product link is removed", async () => {
  const suffix = randomUUID();
  const product = await db.product.create({ data: { manufacturerId: "104288", name: `History product ${suffix}`, category: "Medicines", description: "History fixture", unit: "1 unit", regulatory: "A4-HISTORY", registrationStatus: "approved" } });
  const batch = await db.batch.create({ data: { productId: product.id, number: `HISTORY-${suffix}`, quantity: 1, manufactured: new Date("2026-01-01"), expires: new Date("2029-01-01"), approvalStatus: "approved", activationFeeKobo: 0, paidAt: new Date(), codes: {create:{value:`VS-HISTORY-${suffix}`,type:"qr"}} } });
  let checkId: string | undefined;
  try {
    const response = await send("/api/verify", { code: `VS-HISTORY-${suffix}`, idempotencyKey: randomUUID() });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.json().productName, product.name);
    checkId = response.json().id;
    await db.verification.update({ where: { id: checkId }, data: { productId: null, batchId: null } });
    await db.productCode.deleteMany({ where: { batchId: batch.id } });
    await db.batch.delete({ where: { id: batch.id } });
    await db.product.delete({ where: { id: product.id } });
    const history = await app.inject({ url: `/api/history?search=${encodeURIComponent(product.name)}`, headers: auth() });
    assert.equal(history.statusCode, 200, history.body);
    const item = history.json().items.find((value: any) => value.id === checkId);
    assert.ok(item);
    assert.equal(item.productName, product.name);
    assert.equal(item.details, undefined);
    const state = await app.inject({ url: "/api/state", headers: auth() });
    assert.equal(state.json().verifications.find((value: any) => value.id === checkId).productName, product.name);
  } finally {
    if(checkId) await db.verification.deleteMany({ where: { id: checkId } });
    await db.productCode.deleteMany({ where: { batchId: batch.id } });
    await db.batch.deleteMany({ where: { id: batch.id } });
    await db.product.deleteMany({ where: { id: product.id } });
  }
});


test("decoded barcode values and batch/carton counts connect to payments, scanning, reports and reference previews", async () => {

  const {renderSymbol} = await import("../src/product-codes.js");
  const marker = randomUUID();
  const photoCount=await db.photo.count();
  async function decode(value:string,format:string) {
    const image=await renderSymbol(value,format);
    const boundary=`decode-${randomUUID()}`;
    return app.inject({method:"POST",url:"/api/manufacturer/code-images",remoteAddress:"198.51.100.241",headers:{...auth("manufacturer"),"content-type":`multipart/form-data; boundary=${boundary}`},payload:Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="code.png"\r\nContent-Type: image/png\r\n\r\n`),image,Buffer.from(`\r\n--${boundary}--\r\n`)])});
  }
  const ean=await decode("5901234123457","ean13");
  assert.equal(ean.statusCode,200,ean.body);
  assert.equal(ean.json().value,"5901234123457");
  assert.equal(ean.json().type,"barcode");
  assert.equal(ean.json().format,"ean13");
  assert.equal(ean.json().photoId,undefined);
  const upc=await decode("036000291452","upca");
  assert.equal(upc.statusCode,200,upc.body);assert.equal(upc.json().value,"036000291452");assert.equal(upc.json().format,"upca");
  const qr=await decode(`BATCH-${marker}`,"qrcode");
  assert.equal(qr.statusCode,200,qr.body);
  assert.equal(qr.json().type,"qr");
  const linear=await decode(`CARTON-${marker.slice(0,8)}`,"code128");
  assert.equal(linear.statusCode,200,linear.body);
  assert.equal(linear.json().type,"barcode");
  // More than 30 image decodes are accepted; no uploaded code-image bytes are retained.
  for(let i=0;i<31;i++) {const r=await decode(`BC-${marker.slice(0,8)}-${i}`,"code128");assert.equal(r.statusCode,200,r.body);}
  assert.equal(await db.photo.count(),photoCount);
  const oldWallet=await db.wallet.findUniqueOrThrow({where:{userId:"104288"}});
  const created:string[]=[];
  try {
    const response=await send("/api/batches",{productId:"sample-p1",number:`SHARED-${marker}`,quantity:1,codeLevel:"batch",cartonCount:150,unitsPerCarton:24,manufactured:"2026-01-01",expires:"2029-01-01",codes:[ean.json(),qr.json(),upc.json()],type:"barcode",format:"ean13"},"manufacturer");
    assert.equal(response.statusCode,200,response.body);
    const batch=response.json();created.push(batch.id);
    assert.equal(batch.quantity,3);
    assert.equal(batch.cartonCount,150);
    assert.equal(batch.unitCount,3600);
    assert.equal(batch.codeLevel,"batch");
    assert.equal(await db.productCode.count({where:{batchId:batch.id}}),3);
    const stored=await db.productCode.findUniqueOrThrow({where:{value:ean.json().value}});
    assert.equal(stored.photoId,null);
    assert.equal(stored.format,"ean13");
    assert.equal((stored.reference as any).source,"image");
    const preview=await app.inject({url:`/api/manufacturer/code-render?value=${ean.json().value}`,headers:auth("manufacturer")});
    assert.equal(preview.statusCode,200,preview.body);
    assert.ok(preview.json().dataUrl.startsWith("data:image/png;base64,"));
    const foreign=await app.inject({url:`/api/manufacturer/code-render?value=${ean.json().value}`,headers:auth("foods")});assert.equal(foreign.statusCode,404);
    await db.wallet.update({where:{userId:"104288"},data:{balanceKobo:oldWallet.balanceKobo+batch.activationFeeKobo}});
    await submitAndApproveBatch(batch.id);
    for(let i=0;i<2;i++){const check=await send("/api/verify",{code:ean.json().value,idempotencyKey:randomUUID()});assert.equal(check.statusCode,200,check.body);assert.equal(check.json().verdict,"GENUINE");assert.equal(check.json().chargedKobo,0);assert.equal(check.json().details.batch.unitCount,undefined);assert.equal(check.json().details.batch.cartonCount,undefined);}
    const upcScan=await send("/api/verify",{code:"0036000291452",idempotencyKey:randomUUID()});assert.equal(upcScan.json().verdict,"GENUINE");
    const upcReport=await send("/api/reports",{product:"UPC alias product",code:"0036000291452",description:"The printed barcode looks unusual."});assert.equal(upcReport.statusCode,200,upcReport.body);
    const reportList=await app.inject({url:"/api/monitor/reports",headers:auth("monitor")});assert.equal(reportList.json().items.find((v:any)=>v.id===upcReport.json().id).registration.number,"A4-0123");
    const aliasConflict=await send("/api/batches",{productId:"sample-p1",number:`ALIAS-${marker}`,quantity:1,codeLevel:"batch",cartonCount:1,unitsPerCarton:1,manufactured:"2026-01-01",expires:"2029-01-01",type:"barcode",format:"ean13",existingCodes:["0036000291452"]},"manufacturer");assert.equal(aliasConflict.statusCode,409);
    const report=await send("/api/reports",{product:"Barcode product",code:ean.json().value,description:"The outer carton seal looks damaged."});assert.equal(report.statusCode,200,report.body);assert.equal(report.json().agency,"NAFDAC");
    const monitor=await app.inject({url:`/api/workspace/batches?search=${encodeURIComponent(`SHARED-${marker}`)}`,headers:auth("monitor")});
    assert.equal(monitor.statusCode,200,monitor.body);const record=monitor.json().items.find((v:any)=>v.id===batch.id);assert.ok(record);assert.equal(record.qrCount,3);assert.equal(record.unitCount,undefined);assert.equal(record.cartonCount,undefined);
    const again=await send("/api/batches",{productId:"sample-p1",number:`REUSE-${marker}`,quantity:1,codeLevel:"batch",cartonCount:2,unitsPerCarton:5,manufactured:"2026-01-01",expires:"2029-01-01",type:"barcode",format:"ean13",existingCodes:[ean.json().value]},"manufacturer");assert.equal(again.statusCode,409);
    const generated=await send("/api/batches",{productId:"sample-p1",number:`CARTONS-${marker}`,quantity:1,codeLevel:"carton",cartonCount:6001,unitsPerCarton:12,manufactured:"2026-01-01",expires:"2029-01-01",type:"barcode",format:"code128"},"manufacturer");
    assert.equal(generated.statusCode,200,generated.body);created.push(generated.json().id);assert.equal(generated.json().quantity,6001);assert.equal(generated.json().unitCount,72012);assert.equal(await db.productCode.count({where:{batchId:generated.json().id,type:"barcode"}}),6001);
    const invalid=await send("/api/batches",{productId:"sample-p1",number:`INVALID-${marker}`,quantity:1,codeLevel:"batch",cartonCount:1,unitsPerCarton:1,manufactured:"2026-01-01",expires:"2029-01-01",type:"barcode",format:"ean13",existingCodes:["5901234123458"]},"manufacturer");assert.equal(invalid.statusCode,400);
  } finally {
    await db.wallet.update({where:{userId:"104288"},data:{balanceKobo:oldWallet.balanceKobo}});
    await db.verification.deleteMany({where:{batchId:{in:created}}});
    await db.productCode.deleteMany({where:{batchId:{in:created}}});
    await db.batch.deleteMany({where:{id:{in:created}}});
    await db.walletTransaction.deleteMany({where:{reference:{in:created}}});
  }
});

test("unconfirmed history and admin filters combine unknown and blocked results without mixing users", async () => {
  const marker = `LABEL-${randomUUID()}`;
  const data = (["GENUINE", "FAKE", "UNKNOWN"] as const).map(verdict => ({
    userId: "104286", code: `${marker}-${verdict}`, idempotencyKey: randomUUID(),
    verdict, reason: "Label regression fixture", chargedKobo: 0,
  }));
  await db.verification.createMany({ data: [...data, { ...data[2], userId: "104287", idempotencyKey: randomUUID() }] });
  try {
    const own = await app.inject({ url: `/api/history?verdict=UNCONFIRMED&search=${marker}`, headers: auth() });
    assert.equal(own.statusCode, 200, own.body);
    assert.equal(own.json().items.length, 2);
    assert.deepEqual(own.json().items.map((item: any) => item.verdict).sort(), ["FAKE", "UNKNOWN"]);
    const admin = await app.inject({ url: `/api/admin/verifications?verdict=UNCONFIRMED&search=${marker}`, headers: auth("admin") });
    assert.equal(admin.statusCode, 200, admin.body);
    assert.equal(admin.json().items.length, 3);
    assert.ok(admin.json().items.every((item: any) => item.verdict !== "GENUINE"));
    const legacy = await app.inject({ url: `/api/history?verdict=FAKE&search=${marker}`, headers: auth() });
    assert.equal(legacy.statusCode, 200, legacy.body);
    assert.equal(legacy.json().items.length, 1);
  } finally {
    await db.verification.deleteMany({ where: { code: { startsWith: marker } } });
  }
});

test("saved allergies persist privately and automatically match each buyer scan exactly once", async () => {
  const preflight = await app.inject({ method: "OPTIONS", url: "/api/allergy-preferences", headers: { origin: origins[0], "access-control-request-method": "PUT", "access-control-request-headers": "content-type" } });
  assert.equal(preflight.statusCode, 204, preflight.body);
  assert.ok(String(preflight.headers["access-control-allow-methods"]).split(",").map(value => value.trim()).includes("PUT"));
  const stamp = randomUUID();
  const product = await db.product.create({ data: {
    manufacturerId: "104288", name: "Coconut drink", category: "Drinks", description: "Allergy integration fixture",
    unit: "50 cl", regulatory: "ALLERGY-SAVED", registrationStatus: "approved",
    ingredients: [{ name: "Coconut cream", quantity: "20", unit: "ml" }, { name: "Water", quantity: "30", unit: "ml" }],
    allergens: "Coconut",
  } });
  const batch = await db.batch.create({ data: {
    productId: product.id, number: `SAVED-${stamp}`, quantity: 1, manufactured: new Date("2026-01-01"),
    expires: new Date("2031-01-01"), agency: "NAFDAC", approvalStatus: "approved", paidAt: new Date(), activationFeeKobo: 0,
    codes: { create: { value: `VS-SAVED-${stamp}`, type: "qr" } },
  } });
  const code = `VS-SAVED-${stamp}`;
  const created: string[] = [];
  try {
    for (const [index, role] of (["consumer", "retailer"] as const).entries()) {
      const id = String(871101 + index); created.push(id);
      const password = "Saved-allergy-2026";
      const email = `saved-${role}-${stamp}@example.test`;
      await db.user.create({ data: { id, email, name: role, phone: `0808711010${index}`, address: "Test", passwordHash: await hashPassword(password), role, wallet: { create: {} } } });
      const login = await app.inject({ method: "POST", url: "/api/auth/login", headers: { "x-client-type": "native", "x-app-surface": "mobile" }, payload: { identifier: email, password } });
      assert.equal(login.statusCode, 200, login.body);
      const headers = { authorization: `Bearer ${login.json().token}` };
      const preferences = (allergies: string[]) => app.inject({ method: "PUT", url: "/api/allergy-preferences", headers, payload: { allergies } });
      const scan = async () => {
        const response = await app.inject({ method: "POST", url: "/api/verify", headers, payload: { code, idempotencyKey: randomUUID() } });
        assert.equal(response.statusCode, 200, response.body); assert.equal(response.json().verdict, "GENUINE"); return response.json();
      };
      const check = (verificationId: string, overrides = {}) => app.inject({ method: "POST", url: "/api/services/check", headers, payload: { code, verificationId, useSavedAllergies: true, ...overrides } });
      assert.deepEqual((await preferences([" Coconut ", "coconut", "SOY"])).json().allergies, ["coconut", "soy"]);
      assert.deepEqual((await app.inject({ url: "/api/allergy-preferences", headers })).json().allergies, ["coconut", "soy"]);
      const first = await scan();
      await db.product.update({ where: { id: product.id }, data: { ingredients: [], allergens: "" } });
      assert.equal((await check(first.id)).statusCode, 409);
      assert.equal((await db.user.findUniqueOrThrow({ where: { id } })).serviceTrialUsed, 0);
      await db.product.update({ where: { id: product.id }, data: { ingredients: [{ name: "Coconut cream", quantity: "20", unit: "ml" }, { name: "Water", quantity: "30", unit: "ml" }], allergens: "Coconut" } });
      const parallel = await Promise.all([check(first.id), check(first.id)]);
      for (const response of parallel) {
        assert.equal(response.statusCode, 200, response.body);
        assert.deepEqual(response.json().matches, ["coconut"]);
        assert.deepEqual(response.json().ingredientMatches, [{ index: 0, allergens: ["coconut"] }]);
      }
      assert.equal((await db.user.findUniqueOrThrow({ where: { id } })).serviceTrialUsed, 1);
      assert.equal((await check(first.id, { concerns: ["milk"] })).statusCode, 400);
      assert.equal((await check(randomUUID())).statusCode, 404);
      assert.equal((await app.inject({ url: "/api/services/check", method: "POST", headers: auth("consumer"), payload: { code, verificationId: first.id, useSavedAllergies: true } })).statusCode, 400);
      await preferences([]);
      assert.equal((await check(first.id)).statusCode, 400);
      await preferences(["coconut", "soy"]);
      assert.equal((await check(first.id)).statusCode, 200);
      assert.equal((await db.user.findUniqueOrThrow({ where: { id } })).serviceTrialUsed, 1);
      for (let use = 0; use < 2; use++) assert.equal((await check((await scan()).id)).statusCode, 200);
      const fourth = await scan();
      assert.equal((await check(fourth.id)).statusCode, 403);
      assert.equal((await db.user.findUniqueOrThrow({ where: { id } })).serviceTrialUsed, 3);
      await db.serviceMembership.create({ data: { userId: id, expiresAt: new Date(Date.now() + 86400000) } });
      assert.equal((await check(fourth.id)).statusCode, 200);
      assert.equal((await db.user.findUniqueOrThrow({ where: { id } })).serviceTrialUsed, 3);
      // Cached automatic matches are not served for a product that has since been recalled.
      await db.batch.update({ where: { id: batch.id }, data: { status: "recalled" } });
      assert.equal((await check(first.id)).statusCode, 404);
      await db.batch.update({ where: { id: batch.id }, data: { status: "active" } });
      const snapshot = (await app.inject({ url: "/api/state", headers: auth("admin") })).json();
      assert.ok(snapshot.users.every((user: any) => user.allergies === undefined));
    }
    for (const role of ["admin", "monitor", "manufacturer", "wholesaler"]) {
      assert.equal((await app.inject({ url: "/api/allergy-preferences", headers: auth(role) })).statusCode, 403);
    }
    assert.equal((await app.inject({ url: "/api/allergy-preferences" })).statusCode, 401);
    assert.equal((await app.inject({ method: "PUT", url: "/api/allergy-preferences", headers: auth("consumer"), payload: { allergies: ["coconut"], userId: created[1] } })).statusCode, 400);
  } finally {
    await db.verification.deleteMany({ where: { userId: { in: created } } });
    await db.wallet.deleteMany({ where: { userId: { in: created } } });
    await db.user.deleteMany({ where: { id: { in: created } } });
    await db.productCode.deleteMany({ where: { batchId: batch.id } });
    await db.batch.delete({ where: { id: batch.id } });
    await db.product.delete({ where: { id: product.id } });
  }
});
