import { enterOrder } from "./enter.ts";
import { mkdirSync } from "node:fs";
mkdirSync("artifacts", { recursive: true });
import {
  test,
  expect,
  type Page,
  type BrowserContext,
  type Browser,
} from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { writeFileSync } from "node:fs";
import { StellarTestnet, balanceAmount } from "../src/stellar.ts";
import { stroops } from "../src/payment.ts";
const testPort = process.env.BEFORESTOCK_LIVE_PORT ?? "4201";
const url = "http://127.0.0.1:" + testPort;
const captures = "artifacts/";
const db = "data/live-" + Date.now() + ".sqlite";
let server: ChildProcess;
async function start() {
  server = spawn(process.execPath, ["src/server.ts"], {
    env: { ...process.env, PORT: testPort, BEFORESTOCK_DB: db },
    stdio: "ignore",
  });
  for (let i = 0; i < 250; i++) {
    if (server.exitCode !== null)
      throw Error("Isolated test server exited before listening.");
    try {
      if ((await fetch(url + "/api/sample")).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 60));
  }
  throw Error("Isolated live server did not start.");
}
async function stop() {
  if (server && server.exitCode === null)
    await new Promise<void>((r) => {
      server.once("exit", () => r());
      server.kill();
    });
}
async function state(page: Page) {
  return page.evaluate(async () => {
    const id = location.pathname.split("/").at(-1);
    const token = sessionStorage.getItem("bs-role:" + id);
    const r = await fetch("/api/orders/" + id, {
      headers: { Authorization: "Bearer " + token },
    });
    if (!r.ok) throw Error("Could not read the local order.");
    return r.json();
  });
}
async function invite(page: Page, name: string) {
  await page.getByRole("link", { name: "Shops", exact: true }).click();
  const card = page
    .locator(".shop-card")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
  await card
    .getByRole("button", { name: "Create invitation", exact: true })
    .click();
  const invitation = await page.getByLabel("Invitation link").inputValue();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  return invitation;
}
async function paymentPage(page: Page) {
  await page.reload();
  await page.getByRole("link", { name: "Payment", exact: true }).click();
}
async function prepare(page: Page) {
  await paymentPage(page);
  await page.getByRole("button", { name: "Create my account" }).click();
  await expect(
    page.getByRole("button", { name: "Authorize account setup" }),
  ).toBeVisible({ timeout: 120000 });
  await page.getByRole("button", { name: "Authorize account setup" }).click();
  await expect(
    page.getByRole("heading", { name: "Your account is ready" }),
  ).toBeVisible({ timeout: 120000 });
}
async function agree(page: Page) {
  await page.reload();
  await page.getByRole("link", { name: "Purchase", exact: true }).click();
  await page.getByRole("button", { name: "Agree to my share" }).click();
  await expect(
    page.getByRole("heading", { name: "You agreed to this purchase." }),
  ).toBeVisible();
}
async function propose(page: Page) {
  await page.reload();
  await page.getByRole("link", { name: "Order desk", exact: true }).click();
  await page.getByRole("button", { name: "Propose selected purchase" }).click();
  await expect(page.locator(".watermark")).toContainText("STELLAR TESTNET");
}
async function prepareJoint(page: Page) {
  await paymentPage(page);
  await page.getByRole("button", { name: "Prepare joint payment" }).click();
  await expect(
    page.getByRole("button", { name: "Submit group payment" }),
  ).toBeVisible({ timeout: 120000 });
}
async function sign(page: Page) {
  await paymentPage(page);
  await page.getByRole("button", { name: "Sign my share" }).click();
  await expect(page.getByText("Your signature is recorded")).toBeVisible({
    timeout: 30000,
  });
}
async function checkUntilConfirmed(page: Page) {
  for (let i = 0; i < 3; i++) {
    if ((await state(page)).group.attempt.status === "confirmed") break;
    const response = page.waitForResponse(
      (r) => r.url().endsWith("/check-payment"),
      { timeout: 120000 },
    );
    await page
      .getByRole("button", { name: "Check payment" })
      .click({ timeout: 15000 });
    await response;
    await page.waitForTimeout(1500);
  }
  await expect(
    page.getByRole("heading", { name: "Payment confirmed" }),
  ).toBeVisible({ timeout: 30000 });
}
async function groupSetup(
  lead: Page,
  browser: Browser,
  names: string[],
  fromPractice = true,
) {
  const timer = Date.now();
  if (fromPractice)
    await lead.getByRole("button", { name: "Set up payment" }).click();
  for (let tryNumber = 0; tryNumber < 2; tryNumber++) {
    const response = lead.waitForResponse(
      (r) => r.url().endsWith("/prepare-group"),
      { timeout: 120000 },
    );
    await lead.locator('[data-action="prepare-group"]').click();
    const result = await response;
    if (result.ok()) break;
    const reason = String((await result.json()).error);
    if (
      tryNumber ||
      !/faucet|funding yet|could not be reached|HTTP 5|not found|check again/i.test(
        reason,
      )
    )
      throw Error(reason);
    console.log(
      "Preparation interrupted, checking the same group again after cooldown.",
    );
    await lead.waitForTimeout(31000);
    await lead.reload();
  }
  await expect(
    lead.getByRole("heading", {
      name: "Connect each shop",
    }),
  ).toBeVisible({ timeout: 120000 });
  const contexts: BrowserContext[] = [],
    shops: Page[] = [];
  for (const [i, name] of names.entries()) {
    const invitation = await invite(lead, name);
    const c = await browser.newContext({
      viewport:
        i === names.length - 1
          ? { width: 390, height: 844 }
          : { width: 1366, height: 768 },
    });
    const p = await c.newPage();
    await p.goto(invitation);
    await expect(
      p.getByRole("button", { name: "Return to lead buyer" }),
    ).toHaveCount(0);
    contexts.push(c);
    shops.push(p);
  }
  console.log("Group including invitations ms", Date.now() - timer);
  for (const p of shops) {
    const started = Date.now();
    await prepare(p);
    console.log("Shop setup ms", Date.now() - started);
  }
  await paymentPage(lead);
  await expect(
    lead.getByRole("heading", { name: "All shop accounts are ready" }),
  ).toBeVisible();
  return { contexts, shops };
}
async function verifyReceipt(lead: Page, expected: number) {
  const s = await state(lead),
    a = s.group.attempt,
    b = s.proposal.binding;
  expect(a.status).toBe("confirmed");
  expect(a.receipt.totalCents).toBe(expected);
  const network = new StellarTestnet();
  await network.identify();
  const record = await network.lookup(a.hash);
  expect(record?.successful).toBe(true);
  const operations = await network.payments(a.hash);
  expect(operations.length).toBe(
    s.proposal.plan.allocations.filter((v: any) => v.total > 0).length,
  );
  const sum = operations.reduce((n, op) => n + stroops(op.amount), 0n);
  expect(sum).toBe(BigInt(expected) * 100000n);
  const after = balanceAmount(
    await network.requireAccount(b.receiver),
    b.issuer,
  );
  expect(stroops(after) - stroops(a.before[b.receiver])).toBe(
    BigInt(expected) * 100000n,
  );
  for (const allocation of s.proposal.plan.allocations) {
    const address = b.accounts[allocation.id];
    const balance = balanceAmount(
      await network.requireAccount(address),
      b.issuer,
    );
    expect(stroops(a.before[address]) - stroops(balance)).toBe(
      BigInt(allocation.total) * 100000n,
    );
  }
  return {
    orderRef: s.id,
    version: s.proposal.version,
    revision: s.proposal.revision,
    asset: b.asset,
    issuer: b.issuer,
    receiver: b.receiver,
    coordinator: b.coordinator,
    hash: a.hash,
    ledger: a.receipt.ledger,
    closedAt: a.receipt.closedAt,
    fee: a.receipt.fee,
    amountCents: expected,
    operations: a.receipt.payments,
    before: a.before,
    after: a.after,
  };
}
test("actual testnet Tidepool, refusal, independent signatures, lost response, restart and supplier", async ({
  page,
  browser,
}) => {
  const started = Date.now();
  await start();
  console.log("Server ready ms", Date.now() - started);
  const opened = Date.now();
  let contexts: BrowserContext[] = [];
  try {
    await page.goto(url);
    await page.getByRole("button", { name: "Set up group payment" }).click();
    const group = await groupSetup(
      page,
      browser,
      ["Harbor Keys", "Pine Studio", "Loop Supply"],
      false,
    );
    contexts = group.contexts;
    console.log("Setup ms", Date.now() - opened);
    await page.screenshot({
      path: captures + "ready-accounts.png",
      fullPage: true,
    });
    const warm = Date.now();
    await page.getByRole("link", { name: "Order desk", exact: true }).click();
    await expect(page.getByText("149 possible / 150")).toBeVisible();
    await page.getByRole("button", { name: "Find a better order" }).click();
    const buyer = group.shops[2];
    await buyer.reload();
    await buyer.getByRole("link", { name: "My offer", exact: true }).click();
    await buyer.getByLabel("Maximum extra Accent kit").fill("2");
    await buyer.getByRole("button", { name: "Save my offer" }).click();
    await expect(buyer.getByRole("status")).toContainText("saved");
    console.log("Warm change ms", Date.now() - warm);
    await propose(page);
    for (const [index, shop] of group.shops.entries()) {
      await agree(shop);
      if (index === 0) {
        await page.reload();
        await page.screenshot({
          path: captures + "partial.png",
          fullPage: true,
        });
      }
    }
    await prepareJoint(page);
    const loop = group.shops[2];
    await paymentPage(loop);
    await loop.screenshot({
      path: captures + "mobile-signing.png",
      fullPage: true,
    });
    loop.once("dialog", (d) => d.accept());
    await loop.getByRole("button", { name: "Decline payment" }).click();
    await expect(loop.getByText("Payment was declined")).toBeVisible();
    await paymentPage(page);
    await page.screenshot({ path: captures + "refusal.png", fullPage: true });
    const refused = (await state(page)).group.attempt;
    expect(refused.status).toBe("declined");
    const network = new StellarTestnet();
    expect(await network.lookup(refused.hash)).toBeNull();
    const receiver = (await state(page)).proposal.binding.receiver;
    expect(
      balanceAmount(
        await network.requireAccount(receiver),
        (await state(page)).proposal.binding.issuer,
      ),
    ).toBe(refused.before[receiver]);
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Reopen to revise" }).click();
    await propose(page);
    for (const shop of group.shops) await agree(shop);
    await prepareJoint(page);
    for (const shop of group.shops) await sign(shop);
    await paymentPage(page);
    const prepared = await state(page);
    expect(prepared.group.attempt.signedIds.length).toBe(3);
    expect(prepared.group.attempt.hash).not.toBe(refused.hash);
    await page.screenshot({
      path: captures + "all-signed.png",
      fullPage: true,
    });
    const credentials = await page.evaluate(() => {
      const id = location.pathname.split("/").at(-1);
      return { id, token: sessionStorage.getItem("bs-role:" + id) };
    });
    let duplicateStatus = 0,
      submissionStatus = "";
    await page.route("**/submit-payment", async (route) => {
      const first = route.fetch({ timeout: 120000 });
      await new Promise((r) => setTimeout(r, 600));
      const duplicate = await page.request.post(
        url + "/api/orders/" + credentials.id + "/submit-payment",
        {
          headers: { Authorization: "Bearer " + credentials.token },
          data: {
            version: prepared.version,
            attemptId: prepared.group.attempt.id,
          },
        },
      );
      duplicateStatus = duplicate.status();
      const response = await first;
      const json = await response.json();
      if (!response.ok())
        throw Error("First joint submission did not return a saved state.");
      submissionStatus = json.group.attempt.status;
      await route.abort("connectionreset");
    });
    await page.getByRole("button", { name: "Submit group payment" }).click();
    await expect(
      page.getByText("Checking whether the payment went through", {
        exact: true,
      }),
    ).toBeVisible({ timeout: 120000 });
    expect(duplicateStatus).toBe(409);
    expect(["submitted", "uncertain"]).toContain(submissionStatus);
    await page.screenshot({
      path: captures + "unresolved.png",
      fullPage: true,
    });
    await page.unroute("**/submit-payment");
    await stop();
    await start();
    await paymentPage(page);
    expect((await state(page)).group.attempt.hash).toBe(
      prepared.group.attempt.hash,
    );
    await checkUntilConfirmed(page);
    console.log("Warm through recovery ms", Date.now() - warm);
    console.log("Confirmed including interruption ms", Date.now() - opened);
    const evidence = await verifyReceipt(page, 4065000);
    const repeated = await page.request.post(
      url + "/api/orders/" + credentials.id + "/submit-payment",
      {
        headers: { Authorization: "Bearer " + credentials.token },
        data: {
          version: prepared.version,
          attemptId: prepared.group.attempt.id,
        },
      },
    );
    expect(repeated.ok()).toBe(true);
    expect((await repeated.json()).group.attempt.receipt.hash).toBe(
      evidence.hash,
    );
    expect(evidence.operations.map((o: any) => o.amount)).toEqual([
      "14723.0000000",
      "14275.0000000",
      "11652.0000000",
    ]);
    writeFileSync(
      captures + "tidepool-evidence.json",
      JSON.stringify(
        {
          ...evidence,
          refusedHash: refused.hash,
          duplicateStatus,
          submissionStatus,
          localResponseInterrupted: true,
          restarted: true,
        },
        null,
        2,
      ),
    );
    await page.screenshot({
      path: captures + "payment-confirmed.png",
      fullPage: true,
    });
    await page.getByRole("link", { name: "View supplier purchase" }).click();
    await page
      .getByRole("button", { name: "Create supplier invitation" })
      .click();
    const supplierUrl = await page.getByLabel("Invitation link").inputValue();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    const c = await browser.newContext({
      viewport: { width: 1366, height: 768 },
    });
    contexts.push(c);
    const supplier = await c.newPage();
    await supplier.goto(supplierUrl);
    await expect(supplier.locator(".watermark")).toContainText(
      "PAYMENT CONFIRMED",
    );
    await expect(
      supplier.getByRole("heading", { name: "Payment confirmed" }),
    ).toBeVisible();
    await supplier.screenshot({
      path: captures + "supplier.png",
      fullPage: true,
    });
    const downloadPromise = supplier.waitForEvent("download");
    await supplier
      .getByRole("button", { name: "Download allocation CSV" })
      .click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("beforestock-test-purchase.csv");
    await supplier.emulateMedia({ media: "print" });
    const pdf = await supplier.pdf({ format: "A4", printBackground: true });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    await supplier.setViewportSize({ width: 390, height: 844 });
    await supplier.emulateMedia({ media: "screen" });
    await supplier.screenshot({
      path: captures + "supplier-mobile.png",
      fullPage: true,
    });
    expect(
      await supplier.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    console.log(
      "Tidepool live hash",
      evidence.hash,
      "ledger",
      evidence.ledger,
      "amount cents",
      evidence.amountCents,
    );
  } finally {
    for (const c of contexts) await c.close();
    await stop();
  }
});
test("custom order actual testnet settlement", async ({ page, browser }) => {
  await start();
  let contexts: BrowserContext[] = [];
  try {
    await page.goto(url);
    await enterOrder(page, "Mug", 20, "12.50", [
      [9, 0, 0],
      [10, 1, 13],
    ]);
    await expect(page.getByText("$250 merchandise total")).toBeVisible();
    const group = await groupSetup(page, browser, ["West End", "Hill Lane"]);
    contexts = group.contexts;
    await propose(page);
    for (const shop of group.shops) await agree(shop);
    await prepareJoint(page);
    for (const shop of group.shops) await sign(shop);
    await paymentPage(page);
    const checking = page.waitForResponse(
      (r) => r.url().endsWith("/check-payment"),
      { timeout: 120000 },
    );
    await page.getByRole("button", { name: "Submit group payment" }).click();
    await checking;
    await checkUntilConfirmed(page);
    const evidence = await verifyReceipt(page, 25000);
    writeFileSync(
      captures + "custom-evidence.json",
      JSON.stringify(evidence, null, 2),
    );
    console.log(
      "Custom live hash",
      evidence.hash,
      "ledger",
      evidence.ledger,
      "amount cents",
      evidence.amountCents,
    );
  } finally {
    for (const c of contexts) await c.close();
    await stop();
  }
});
