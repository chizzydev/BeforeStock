import { mkdirSync } from "node:fs";
mkdirSync("artifacts", { recursive: true });
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright";
import { validateSavedAttempt } from "../src/payment.ts";
const source = process.argv[2];
if (!source || !/^data\/live-\d+\.sqlite$/.test(source))
  throw Error("Supply the isolated confirmed testnet fixture.");
const sourceDb = new DatabaseSync(source, { readOnly: true });
const records = sourceDb
  .prepare("SELECT data FROM orders")
  .all()
  .map((row) => JSON.parse(String(row.data)))
  .filter((o) => o.group?.attempt?.status === "confirmed");
sourceDb.close();
assert.ok(records.length);
const tide = records.find((o) => o.quote.name === "Tidepool 01");
assert.ok(tide);
for (const order of records)
  validateSavedAttempt(order.id, order.proposal, order.group.attempt);
// Historical read-only replay of real confirmed orders. Copy order snapshots only;
// server infrastructure secret keys are deliberately excluded from this fixture.
const dbPath = "data/history-check-" + Date.now() + ".sqlite";
const fixture = new DatabaseSync(dbPath);
fixture.exec(
  "CREATE TABLE orders(id TEXT PRIMARY KEY,data TEXT NOT NULL);CREATE TABLE access(hash TEXT PRIMARY KEY,order_id TEXT NOT NULL,role TEXT NOT NULL,shop_id TEXT);",
);
for (const order of records)
  fixture
    .prepare("INSERT INTO orders VALUES (?,?)")
    .run(order.id, JSON.stringify(order));
const token = randomBytes(32).toString("base64url");
fixture
  .prepare("INSERT INTO access VALUES (?,?,?,NULL)")
  .run(createHash("sha256").update(token).digest("hex"), tide.id, "supplier");
fixture.close();
const port = 4205,
  url = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["src/server.ts"], {
  env: { ...process.env, PORT: String(port), BEFORESTOCK_DB: dbPath },
  stdio: "ignore",
});
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
try {
  let ready = false;
  for (let i = 0; i < 250; i++) {
    try {
      if ((await fetch(url + "/api/sample")).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 60));
  }
  assert.ok(ready);
  browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : undefined,
    headless: true,
  });
  const context = await browser.newContext({
    viewport: { width: 1366, height: 768 },
  });
  const page = await context.newPage();
  await page.goto(url + "/order/" + tide.id + "#" + token);
  await page.getByRole("heading", { name: "Payment confirmed" }).waitFor();
  assert.ok(
    (await page.locator(".watermark").textContent())?.includes(
      "STELLAR TESTNET",
    ),
  );
  assert.equal(
    await page.getByRole("button", { name: "Reopen to revise" }).count(),
    0,
  );
  await page.screenshot({
    path: "artifacts/supplier-final.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await page.screenshot({
    path: "artifacts/supplier-mobile-final.png",
    fullPage: true,
  });
  await page
    .getByText("Transaction and asset details", { exact: true })
    .click();
  assert.ok(
    (await page.locator(".network-details").textContent())?.includes(
      tide.group.attempt.hash,
    ),
  );
  await page.setViewportSize({ width: 1366, height: 768 });
  const pdf = await page.pdf({ format: "A4", printBackground: true });
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || [])
    .length;
  assert.equal(pages, 1);
  const csv = await fetch(url + "/api/orders/" + tide.id + "/csv", {
    headers: { Authorization: "Bearer " + token },
  });
  assert.equal(csv.status, 200);
  const body = await csv.text();
  assert.ok(
    body.includes(tide.group.attempt.hash) && body.includes("40650.00"),
  );
  assert.ok(body.includes('"Merchandise BSUSD"'));
  assert.ok(
    body.includes('"TOTAL","250","150","0","7","","","322.00","40650.00"'),
  );
  for (const a of tide.proposal.plan.allocations) {
    const row = body
      .split("\r\n")
      .find((r) => r.startsWith('"' + a.name + '",'));
    assert.ok(row?.includes('"' + tide.proposal.binding.accounts[a.id] + '"'));
    assert.ok(row?.includes('"' + (a.total / 100).toFixed(2) + '"'));
  }
  assert.equal(
    (
      await fetch(url + "/api/orders/" + tide.id + "/submit-payment", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ attemptId: tide.group.attempt.id }),
      })
    ).status,
    403,
  );
  console.log(
    "Historical replay of",
    records.length,
    "actual confirmed records; supplier receipt, 390px layout, one-page A4 PDF, CSV and wrong-role rejection passed.",
  );
} finally {
  await browser?.close();
  server.kill();
}
