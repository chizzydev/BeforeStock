import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
const remote = process.argv[2];
const base = remote ? new URL(remote).origin : "http://127.0.0.1:4312";
const child = remote
  ? null
  : spawn(process.execPath, ["build/server.mjs"], {
      env: { PORT: "4312" },
      stdio: ["ignore", "pipe", "inherit"],
    });
let browser;
try {
  if (child)
    await Promise.race([
      once(child.stdout, "data"),
      once(child, "exit").then(() => {
        throw Error("Could not start planner");
      }),
    ]);
  const errors = [];
  browser = await chromium.launch({
    channel: process.platform === "win32" ? "msedge" : undefined,
  });
  async function open(width) {
    const p = await browser.newPage({ viewport: { width, height: 850 } });
    p.setDefaultTimeout(5000);
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    p.on("pageerror", (e) => errors.push(e.message));
    const traffic = [];
    p.on("request", (r) => traffic.push(r.url()));
    await p.goto(base);
    await p.locator(".hero").waitFor();
    expect(traffic.sort()).toEqual(
      ["/", "/planner.js", "/styles.css"].map((path) => base + path),
    );
    traffic.length = 0;
    p.on("request", (r) => errors.push("Unexpected request " + r.url()));
    return p;
  }
  const [p, m] = await Promise.all([open(1280), open(360)]);
  const fit = async (page) =>
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const fill = (name, value, i = 0) =>
    p
      .locator('[name="' + name + '"]')
      .nth(i)
      .fill(String(value));
  const info = p.locator(".insight");
  await fit(m);
  await m.locator('[data-action="add-stock"]').press("Enter");
  await expect(m.locator(".manifest")).toContainText("$40,650");
  await expect(p.locator(".workbench")).toContainText("149");
  await m.locator('[data-action="undo-stock"]').press("Space");
  await expect(m.locator(".workbench")).toContainText("149");
  await m.locator('[data-action="add-stock"]').click();
  await m.locator('[data-action="review-stock"]').click();
  await expect(m.locator(".insight")).toContainText("$11,652");
  await fit(m);
  await m.locator('[data-action="reset"]').click();
  await expect(m.locator(".workbench")).toContainText("149");
  await m.locator('[data-kind="two-more"]').click();
  await fit(m);
  await m.locator(".impact button").first().click();
  await fit(m);
  await m.locator('a[data-view="shops"]').click();
  await m.locator('[data-action="custom"]').click();
  await fit(m);
  await p.locator('[data-kind="tidepool"]').click();
  await expect(p.locator("main")).toContainText("No purchase fits");
  await click("Reset");
  await click("Compare Two More");
  await expect(info).toContainText("$5,713 less");
  await p
    .locator(".select-plan")
    .filter({ hasText: "Customer quantities only" })
    .click();
  await expect(info).toContainText("$75,113 merchandise total");
  await click("Reset");
  await p.locator('[data-kind="journals"]').click();
  await expect(info).toContainText("$2,400 merchandise total");
  await p.locator(".impact button").first().click();
  await fill("stockBudget", 32);
  await click("Save changes");
  await expect(p.locator("main")).toContainText("No purchase fits");
  await expect(p.locator("main")).toContainText("could raise");
  await click("Start an order");
  await fill("name", "Feather group");
  await fill("supplier", "Example Supply");
  await fill("baseName", "Board");
  for (const [i, min, price] of [
    [0, 1, 11.95],
    [1, 10, 10.76],
    [2, 100, 9.56],
  ]) {
    if (i) await click("Add volume discount");
    await fill("baseMin", min, i);
    await fill("basePrice", price, i);
  }
  await click("Create order");
  async function shop(name, qty, extra, limit, edit = false) {
    if (edit) await p.locator(".impact button").first().click();
    else await click("Add shop");
    await fill("name", name);
    await fill("baseOnly", qty);
    await fill("extraBase", extra);
    await fill("stockBudget", 50);
    await fill("totalBudget", limit);
    await p.locator('button[type="submit"]').click();
  }
  await shop("A", 30, 4, 400);
  await expect(info).toContainText("$322.80 merchandise total");
  await shop("B", 30, 3, 400);
  await shop("C", 30, 3, 400);
  for (const text of [
    "$12.40 less",
    "$968.40",
    "$956 merchandise total",
    "$2.24 more",
    "$325.04",
    "$315.48",
  ])
    await expect(info).toContainText(text);
  await shop("A", 30, 4, 323, true);
  await expect(info).toContainText("$968.40 merchandise total");
  await expect(p.locator(".select-plan")).toHaveCount(0);
  await shop("A", 31, 3, 400, true);
  await expect(info).toContainText("$23.16 less");
  await click("Edit quote");
  await fill("baseMin", 1, 1);
  await click("Save revised quote");
  await expect(p.locator("#notice")).toBeVisible();
  await fill("baseMin", 10, 1);
  await click("Save revised quote");
  await expect(info).toContainText("$23.16 less");
  expect(errors).toEqual([]);
  for (const page of [p, m])
    expect(
      await page.evaluate(() => localStorage.length + sessionStorage.length),
    ).toBe(0);
  await Promise.all(
    [
      "/",
      "/planner.js",
      "/signer.js",
      "/styles.css",
      "/THIRD-PARTY-NOTICES.txt",
    ].map(async (path) => {
      const response = await fetch(base + path);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-security-policy")).toContain(
        "connect-src 'self'",
      );
      expect(
        Buffer.compare(
          Buffer.from(await response.arrayBuffer()),
          readFileSync("build" + (path === "/" ? "/index.html" : path)),
        ),
      ).toBe(0);
    }),
  );
  expect(await (await fetch(base + "/health")).text()).toBe("ok");
  for (const path of [
    "/api/sample",
    "/payment-signing.js",
    "/server.mjs",
    "/planner.js.map",
    "/data/orders4.sqlite",
    "/src/server.ts",
    "/railway.json",
    "/.env",
    "/.git/config",
  ])
    expect((await fetch(base + path)).status).toBe(404);
  expect((await fetch(base, { method: "POST" })).status).toBe(405);
  console.log(
    "Planner passed: isolated desktop and mobile, keyboard, undo, reset, examples, custom pricing, limits, input privacy, headers, routes and asset equality.",
  );
} finally {
  child?.kill();
  await browser?.close();
}
