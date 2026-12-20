import { test, expect } from "@playwright/test";
test("First visit, keyboard, narrow layouts, long text and connection recovery", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const capture = async (name: string) => {
    for (const width of [1366, 360, 390, 768, 1600]) {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 768 });
      await page.evaluate(() => scrollTo(0, 0));
      const outside = await page.evaluate(() =>
        Array.from(document.querySelectorAll("body *"))
          .filter((el) => el.getBoundingClientRect().right > innerWidth + 1)
          .map((el) => el.tagName + "." + el.className)
          .slice(0, 8),
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name + " " + width + " " + outside.join(","),
      ).toBe(true);
      if (width === 1366 || width === 390)
        await page.screenshot({
          path: "artifacts/views/" + name + "-" + width + ".png",
          fullPage: true,
        });
    }
  };
  const click = async (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const tab = async (name: string) =>
    page.getByRole("link", { name, exact: true }).click();
  await page.route("**/api/sample", async (r) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    await r.continue();
  });
  await page.goto("/");
  await expect(page.getByText("Loading orders…")).toBeVisible();
  await page.locator(".hero").waitFor();
  await capture("01-entry");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(page.locator('[data-kind="tidepool"]')).toBeFocused();
  await page.keyboard.press("Enter");
  await page.locator(".desk").waitFor();
  await capture("02-shortage");
  await click("Find a better order");
  await page.locator("#change-preview").waitFor();
  await capture("03-preview");
  await click("Review as Loop Supply");
  await page.locator("#offer-form").waitFor();
  await page.getByLabel("Maximum extra Accent kit").fill("2");
  await click("Preview my changes");
  await page.locator("#shop-preview .callout").waitFor();
  await capture("04-offer");
  await click("Save my offer");
  await expect(page.getByRole("status")).toContainText("saved");
  await click("Return to lead buyer");
  await page.locator(".ready-desk").waitFor();
  await capture("05-ready");
  await tab("Quote");
  await capture("06-quote");
  await tab("Shops");
  await capture("07-shops");
  await tab("Purchase");
  await capture("08-empty");
  await tab("Order desk");
  await click("Propose selected purchase");
  await page.locator(".watermark").waitFor();
  await capture("09-draft");
  await page.getByRole("button", { name: "Open shop" }).first().click();
  await page.locator("#decision-form").waitFor();
  await capture("10-decision");
  await page.route("**/api/orders/*", (r) => r.abort());
  await page.reload();
  await page.locator('[data-action="retry"]').waitFor();
  await capture("11-error");
  await page.unroute("**/api/orders/*");
  await click("Retry");
  await page.locator("#decision-form").waitFor();
  await tab("BeforeStock home");
  await click("Start an order");
  await capture("12-quote-editor");
  await page.getByLabel("Order name").fill("Q".repeat(80));
  await page.getByLabel("Supplier or buying agent").fill("W".repeat(80));
  await page.getByLabel("Base product name").fill("K".repeat(80));
  await page.getByLabel("Base price per item ($)").fill("1000000");
  await click("Create order");
  await page.locator(".desk").waitFor();
  await capture("13-long");
  expect(
    await page
      .locator(".product-block")
      .first()
      .evaluate((e) => e.scrollHeight <= e.clientHeight + 1),
  ).toBe(true);
  await tab("Shops");
  await click("Add shop");
  await capture("14-manual");
  await tab("BeforeStock home");
  await click("Compare Two More");
  await page.locator(".ready-desk").waitFor();
  await capture("15-compare");
  await tab("BeforeStock home");
  await click("Set up group payment");
  await page.locator(".settlement-grid").waitFor();
  await capture("16-prepare");
  await page.route("**/prepare-group", (r) => r.abort());
  await click("Prepare accounts");
  await expect(page.getByRole("status")).toContainText("interrupted");
  await capture("18-interrupted");
  await tab("Order desk");
  await expect(page.getByText("149 possible / 150")).toBeVisible();
});

test("Stock stepper to independent shop review, with reversible preview", async ({
  page,
}) => {
  await page.goto("/");
  const button = (name: string) => page.getByRole("button", { name });
  await button("Add one extra accent").click();
  await expect(page.locator(".workbench")).toContainText("$11,652");
  await page.screenshot({
    path: "artifacts/views/17-live-1366.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 360, height: 780 });
  await page.screenshot({
    path: "artifacts/views/17-live-360.png",
    fullPage: true,
  });
  await button("Remove one extra accent").click();
  await expect(page.locator(".workbench")).toContainText("18 orders");
  await button("Add one extra accent").click();
  await button("Review as Loop Supply").click();
  await expect(page.locator("#shop-preview")).toContainText("$11,652");
  await expect(page.getByLabel("Maximum extra Accent kit")).toHaveValue("2");
  await button("Return to lead buyer").click();
  await expect(page.getByText("149 possible / 150")).toBeVisible();
});
test("two shops can negotiate a minimum joint increase without editing either offer", async ({
  page,
}) => {
  const res = await page.request.post("/api/orders", {
    data: {
      quote: {
        name: "Pantry tins",
        supplier: "Harbor Metal",
        currency: "USD",
        timezone: "UTC",
        expires: new Date(Date.now() + 86400000).toISOString(),
        base: { name: "Tin", tiers: [{ min: 17, price: 375 }] },
        accent: null,
      },
    },
  });
  const order = await res.json();
  for (let i = 0; i < 2; i++) {
    const result = await page.request.post(
      "/api/orders/" + order.id + "/add-shop",
      {
        headers: { Authorization: "Bearer " + order.token },
        data: {
          version: 1 + i,
          offer: {
            name: i ? "Brook" : "Field",
            baseOnly: 7,
            bundles: [],
            extraBase: 0,
            extraAccent: 0,
            totalBudget: 3375,
            stockBudget: 750,
          },
        },
      },
    );
    expect(result.ok()).toBe(true);
  }
  await page.goto("/order/" + order.id + "#" + order.token);
  await page.getByRole("button", { name: "Find a better order" }).click();
  await expect(page.locator("#change-preview")).toContainText("3 more pieces");
  await expect(page.locator(".request-row")).toHaveCount(2);
  await page.screenshot({
    path: "artifacts/views/19-split.png",
    fullPage: true,
  });
  await page.reload();
  await expect(page.getByText("The order cannot run yet.")).toBeVisible();
});

test("touch selection keeps order private until saved", async ({ browser }) => {
  const phone = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 360, height: 780 },
  });
  try {
    const page = await phone.newPage();
    await page.goto("http://127.0.0.1:4199/");
    const step = page.getByRole("button", { name: "Add one extra accent" });
    await expect(step).toBeInViewport();
    await step.tap();
    await expect(page.locator(".workbench")).toContainText("$181");
    await page.getByRole("button", { name: "Remove one extra accent" }).tap();
    await expect(page.locator(".workbench")).toContainText("149");
    await page.reload();
    await expect(page.locator(".recent")).toHaveCount(0);
  } finally {
    await phone.close();
  }
});
