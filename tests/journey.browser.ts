import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
const captures = "artifacts/practice/";
mkdirSync(captures, { recursive: true });
async function invite(page: Page, name: string) {
  const card = page
    .locator(".shop-card")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
  await card
    .getByRole("button", { name: "Create invitation", exact: true })
    .click();
  const url = await page.getByLabel("Invitation link").inputValue();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  return url;
}
async function noOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
}
test("test signing keys persist locally and are isolated across browser profiles", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  const first = await page.evaluate(async () => {
    const signing = await import("/payment-signing.js" as string);
    return signing.registerWallet("isolated-browser-fixture", "A");
  });
  await page.reload();
  const reopened = await page.evaluate(async (address) => {
    const signing = await import("/payment-signing.js" as string);
    const wallet = await signing.registerWallet(
      "isolated-browser-fixture",
      "A",
      address,
    );
    const distinct = await signing.registerWallet(
      "isolated-browser-fixture",
      "B",
    );
    return { address: wallet.address, second: distinct.address };
  }, first.address);
  expect(reopened.address).toBe(first.address);
  expect(reopened.second).not.toBe(first.address);
  const another = await browser.newContext();
  try {
    const independent = await another.newPage();
    await independent.goto("http://127.0.0.1:4199/");
    const rejected = await independent.evaluate(async (address) => {
      const signing = await import("/payment-signing.js" as string);
      if (await signing.hasWallet("isolated-browser-fixture", "A", address))
        return false;
      try {
        await signing.registerWallet("isolated-browser-fixture", "A", address);
        return false;
      } catch {
        return true;
      }
    }, first.address);
    expect(rejected).toBe(true);
  } finally {
    await another.close();
  }
});
test("Tidepool, independent browser contexts, stale recovery, purchase and mobile", async ({
  page,
  browser,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: "One extra kit could unlock 18 orders.",
    }),
  ).toBeVisible();
  await page.screenshot({ path: captures + "entry-desktop.png" });
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to order" })).toBeFocused();
  await page.getByRole("button", { name: "Open order" }).click();
  await expect(
    page.getByRole("heading", {
      name: "18 buyers are waiting for a lower price.",
    }),
  ).toBeVisible();
  await expect(page.getByText("149 possible / 150")).toBeVisible();
  await page.screenshot({
    path: captures + "shortage-desktop.png",
    fullPage: true,
  });
  for (const width of [360, 390, 768, 1366, 1600]) {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 768 });
    await noOverflow(page);
    if (width === 390)
      await page.screenshot({
        path: captures + "shortage-mobile.png",
        fullPage: true,
      });
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.getByRole("button", { name: "Find a better order" }).click();
  await expect(
    page.getByRole("heading", {
      name: "Loop Supply could make room for one more accent kit.",
    }),
  ).toBeVisible();
  await expect(page.getByText("Loop Supply · 1 → 2")).toBeVisible();
  await page.getByRole("button", { name: "Clear preview" }).click();
  await page.getByRole("link", { name: "Shops", exact: true }).click();
  const loopUrl = await invite(page, "Loop Supply"),
    harborUrl = await invite(page, "Harbor Keys"),
    pineUrl = await invite(page, "Pine Studio");
  const loopCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
    }),
    harborCtx = await browser.newContext(),
    pineCtx = await browser.newContext();
  const loop = await loopCtx.newPage(),
    harbor = await harborCtx.newPage(),
    pine = await pineCtx.newPage();
  await loop.goto(loopUrl);
  await harbor.goto(harborUrl);
  await pine.goto(pineUrl);
  await expect(
    loop.getByRole("heading", { name: "Your stock limits" }),
  ).toBeVisible();
  expect(new URL(loop.url()).hash).toBe("");
  await expect(
    loop.getByRole("button", { name: "Return to lead buyer" }),
  ).toHaveCount(0);
  await expect(
    harbor.getByRole("heading", { name: "Your stock limits" }),
  ).toBeVisible();
  await loop.getByLabel("Maximum extra Accent kit").fill("2");
  await loop.getByRole("button", { name: "Preview my changes" }).click();
  await expect(loop.getByText("Your share:", { exact: false })).toBeVisible();
  await expect(loop.getByText("$11,652", { exact: true })).toBeVisible();
  await loop.locator("#shop-preview").scrollIntoViewIfNeeded();
  await loop.screenshot({
    path: captures + "shop-change-mobile.png",
    fullPage: true,
  });
  await noOverflow(loop);
  await loop.getByRole("button", { name: "Save my offer" }).click();
  await expect(loop.getByRole("status")).toContainText("Your offer was saved.");
  await loop.goto("/");
  await loop.getByRole("button", { name: "Tidepool 01 · Loop Supply" }).click();
  await expect(loop.getByLabel("Maximum extra Accent kit")).toHaveValue("2");
  await harbor.getByRole("button", { name: "Save my offer" }).click();
  await expect(harbor.getByRole("status")).toContainText(
    "Someone changed this order",
  );
  await harbor.reload();
  await harbor.getByRole("button", { name: "Save my offer" }).click();
  await expect(harbor.getByRole("status")).toContainText(
    "Your offer was saved.",
  );
  await page.reload();
  await page.getByRole("link", { name: "Order desk", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "250 customers can be served." }),
  ).toBeVisible();
  await expect(page.getByText("$40,650 merchandise total")).toBeVisible();
  await page.screenshot({
    path: captures + "ready-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Propose selected purchase" }).click();
  await expect(page.locator(".watermark")).toContainText(
    "DRAFT PURCHASE REQUEST",
  );
  await loop.reload();
  await loop.getByRole("link", { name: "Purchase", exact: true }).click();
  await expect(
    loop.getByText("$11,652", { exact: true }).first(),
  ).toBeVisible();
  await loop.getByRole("button", { name: "Request a change" }).click();
  await expect(
    loop.getByRole("heading", { name: "Your change request is recorded." }),
  ).toBeVisible();
  await loop.getByRole("button", { name: "Agree to my share" }).click();
  await expect(
    loop.getByRole("heading", { name: "You agreed to this purchase." }),
  ).toBeVisible();
  for (const shop of [harbor, pine]) {
    await shop.reload();
    await shop.getByRole("link", { name: "Purchase", exact: true }).click();
    await shop.getByRole("button", { name: "Agree to my share" }).click();
    await expect(
      shop.getByRole("heading", { name: "You agreed to this purchase." }),
    ).toBeVisible();
  }
  await page.reload();
  await expect(
    page.getByText("All shops have agreed to this purchase request.", {
      exact: false,
    }),
  ).toBeVisible();
  await page.screenshot({
    path: captures + "draft-desktop.png",
    fullPage: true,
  });
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download allocation CSV" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("beforestock-draft.csv");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".watermark")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Print draft purchase" }),
  ).toBeHidden();
  await page.screenshot({ path: captures + "print-draft.png", fullPage: true });
  const pdf = await page.pdf({ format: "A4", printBackground: true });
  expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  expect(
    (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length,
  ).toBe(1);
  await page.emulateMedia({ media: "screen" });
  // Verify layouts across the required real viewports and 200% CSS zoom.
  for (const width of [360, 390, 768, 1366, 1600]) {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    await noOverflow(page);
    if (width === 390)
      await page.screenshot({
        path: captures + "draft-mobile.png",
        fullPage: true,
      });
  }
  await page.evaluate(() => (document.body.style.zoom = "2"));
  await noOverflow(page);
  await page.evaluate(() => (document.body.style.zoom = "1"));
  await page.goBack();
  await expect(
    page.getByRole("heading", { name: "250 customers can be served." }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Purchase", exact: true }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Reopen to revise" }).click();
  await expect(
    page.getByRole("heading", { name: "250 customers can be served." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Propose selected purchase" }).click();
  await expect(
    page.getByText("Awaiting separate shop decisions.", { exact: false }),
  ).toBeVisible();
  await expect(page.getByText("Review the revised purchase.")).toBeVisible();
  expect(errors).toEqual([]);
  await loopCtx.close();
  await harborCtx.close();
  await pineCtx.close();
});
test("custom quote, manual offer, failed import and corrected rows, reopen saved order", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Start an order", exact: true })
    .click();
  await page.getByLabel("Order name").fill("Cedar trays");
  await page.getByLabel("Supplier or buying agent").fill("Woodcraft Works");
  await page.getByLabel("Base product name").fill("Tray");
  await page.getByLabel("Base minimum quantity").fill("12");
  await page.getByLabel("Base price per item ($)").fill("24.50");
  await page
    .getByRole("button", { name: "Add volume discount" })
    .first()
    .click();
  await page.getByLabel("Base minimum quantity").nth(1).fill("16");
  await page.getByLabel("Base price per item ($)").nth(1).fill("20");
  await page.getByLabel("Include a matching accessory").check();
  await page.getByLabel("Accessory name").fill("Coaster");
  await page.getByLabel("Accessory minimum quantity").fill("3");
  await page.getByLabel("Accessory price per item ($)").fill("5");
  await page
    .getByRole("button", { name: "Add volume discount" })
    .nth(1)
    .click();
  await page.getByLabel("Accessory minimum quantity").nth(1).fill("6");
  await page.getByLabel("Accessory price per item ($)").nth(1).fill("4.50");
  await page.getByRole("button", { name: "Create order", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Cedar trays" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Shops", exact: true }).click();
  await page.getByRole("button", { name: "Add shop", exact: true }).click();
  await page.getByLabel("Shop name").fill("Oak Desk");
  await page.getByLabel("Customers who ordered only Tray").fill("6");
  await page.getByLabel("Pair group 1 · customers").fill("3");
  await page.getByLabel("Maximum per pair ($)").first().fill("29.50");
  await page.getByLabel("Total merchandise budget ($)").fill("300");
  await page.getByRole("button", { name: "Add prepared shop" }).click();
  await expect(page.getByRole("heading", { name: "Oak Desk" })).toBeVisible();
  const csv =
    "name,baseOnly,pair1Qty,pair1Ceiling,pair2Qty,pair2Ceiling,extraBase,extraAccent,stockBudget,totalBudget\nMaple Shop,-1,3,29.50,0,0,1,0,25,200\n";
  await page.locator("#import-file").setInputFiles({
    name: "shop.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await expect(
    page.getByRole("heading", { name: "Review 1 prepared offers" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save all prepared offers" }).click();
  await expect(page.getByRole("status")).toContainText("Row 2");
  await page.locator('[name="row-0-1"]').fill("3");
  await page.getByRole("button", { name: "Save all prepared offers" }).click();
  await expect(page.getByRole("heading", { name: "Maple Shop" })).toBeVisible();
  await page.getByRole("link", { name: "Order desk", exact: true }).click();
  await expect(page.getByText("$347 merchandise total")).toBeVisible();
  await page.getByRole("link", { name: "BeforeStock home" }).click();
  await page.getByRole("button", { name: "Cedar trays" }).click();
  await expect(page.getByText("$347 merchandise total")).toBeVisible();
});

test("guided sample seat, undo and restore, supplier and genuine alternative", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Open order" }).click();
  await page.getByRole("button", { name: "Find a better order" }).click();
  await page.getByRole("button", { name: "Review as Loop Supply" }).click();
  await expect(
    page.getByRole("heading", { name: "Your stock limits" }),
  ).toBeVisible();
  await page.getByLabel("Maximum extra Accent kit").fill("2");
  await page.getByRole("button", { name: "Preview my changes" }).click();
  await expect(page.getByText("$11,652", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save my offer" }).click();
  await page.getByRole("button", { name: "Return to lead buyer" }).click();
  await expect(
    page.getByRole("heading", { name: "250 customers can be served." }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Shops", exact: true }).click();
  const loop = page.locator(".shop-card").filter({
    has: page.getByRole("heading", { name: "Loop Supply", exact: true }),
  });
  await loop.getByRole("button", { name: "Open shop" }).click();
  await page.getByLabel("Maximum extra Accent kit").fill("1");
  await page.getByRole("button", { name: "Save my offer" }).click();
  await page.getByRole("button", { name: "Return to lead buyer" }).click();
  await expect(
    page.getByRole("heading", {
      name: "18 buyers are waiting for a lower price.",
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Find a better order" }).click();
  await page.getByRole("button", { name: "Review as Loop Supply" }).click();
  await page.getByLabel("Maximum extra Accent kit").fill("2");
  await page.getByRole("button", { name: "Save my offer" }).click();
  await page.getByRole("button", { name: "Return to lead buyer" }).click();
  await page.getByRole("button", { name: "Propose selected purchase" }).click();
  for (const name of ["Harbor Keys", "Pine Studio", "Loop Supply"]) {
    await page
      .locator(".stat-line")
      .filter({ hasText: name })
      .getByRole("button", { name: "Open shop" })
      .click();
    await page.getByRole("button", { name: "Agree to my share" }).click();
    await page.getByRole("button", { name: "Return to lead buyer" }).click();
    await page.getByRole("link", { name: "Purchase", exact: true }).click();
  }
  await expect(
    page.getByText("All shops have agreed to this purchase request.", {
      exact: false,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Create supplier invitation" })
    .click();
  const supplierUrl = await page.getByLabel("Invitation link").inputValue();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  const supplierCtx = await browser.newContext();
  const supplier = await supplierCtx.newPage();
  await supplier.goto(supplierUrl);
  await expect(supplier.locator(".watermark")).toBeVisible();
  await expect(
    supplier.getByRole("button", { name: "Reopen to revise" }),
  ).toHaveCount(0);
  await supplierCtx.close();
  await page.getByRole("link", { name: "BeforeStock home" }).click();
  await page.getByRole("button", { name: "Compare Two More" }).click();
  await expect(
    page.getByRole("heading", { name: "499 customers can be served." }),
  ).toBeVisible();
  await expect(page.getByText("$69,400 merchandise total")).toBeVisible();
  await expect(
    page.locator(".select-plan").filter({ hasText: "$75,113" }),
  ).toBeVisible();
  await expect(page.getByText("$5,713 more than suggested")).toBeVisible();
  await page.getByRole("link", { name: "Shops", exact: true }).click();
  const harbor = page.locator(".shop-card").filter({
    has: page.getByRole("heading", { name: "Harbor Keys", exact: true }),
  });
  await harbor.getByRole("button", { name: "Open shop" }).click();
  await page.getByLabel("Maximum extra Base kit").fill("0");
  await page.getByRole("button", { name: "Save my offer" }).click();
  await page.getByRole("button", { name: "Return to lead buyer" }).click();
  await expect(page.getByText("$74,265 merchandise total")).toBeVisible();
  await page.getByRole("link", { name: "Quote", exact: true }).click();
  await page.getByRole("button", { name: "Revise quote" }).click();
  await page.getByLabel("Closing date and time (UTC)").fill("2000-01-01T00:00");
  await page.getByRole("button", { name: "Save revised quote" }).click();
  await expect(
    page.getByText("This supplier quote has closed.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Order desk", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Propose selected purchase" }),
  ).toBeDisabled();
});
