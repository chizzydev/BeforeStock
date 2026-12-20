import { test, expect } from "@playwright/test";
import { enterOrder } from "./enter.ts";
const cases: [string, number, string, number[][], string, string][] = [
  [
    "Bowl",
    10,
    "9",
    [
      [6, 0, 0],
      [5, 0, 0],
    ],
    "",
    "$99",
  ],
  [
    "Tray",
    15,
    "5",
    [
      [6, 0, 10],
      [6, 0, 10],
    ],
    "",
    "$75",
  ],
  [
    "Bottle",
    12,
    "10",
    [
      [9, 0, 0],
      [10, 1, 10],
    ],
    "volume",
    "$140",
  ],
  [
    "Lamp",
    10,
    "20",
    [
      [3, 0, 0],
      [2, 0, 10],
    ],
    "pair",
    "$230",
  ],
  [
    "Tile",
    60,
    "6",
    [
      [4, 0, 0],
      [9, 0, 0],
    ],
    "",
    "",
  ],
  [
    "Stand",
    5,
    "20",
    [
      [3, 0, 0],
      [2, 1, 10],
    ],
    "pair",
    "$230",
  ],
];
for (const [name, min, price, shops, mode, total] of cases)
  test("retailer " + name, async ({ page: p }) => {
    await p.goto("/");
    await enterOrder(p, name, min, price, shops, mode);
    if (["Tray", "Lamp", "Tile"].includes(name))
      await p.getByRole("button", { name: "Find a better order" }).click();
    if (total)
      await expect(p.getByText(total + " merchandise total")).toBeVisible();
    else await expect(p.getByRole("status")).toContainText("No improvement");
    if (name === "Bottle")
      await expect(p.locator(".insight")).toContainText("$50 less");
    if (name === "Stand") {
      await expect(
        p.locator(".select-plan").filter({ hasText: "$100" }),
      ).toContainText("fewer customers");
      await expect(p.locator(".insight")).not.toContainText("less");
    }
    await p.screenshot({
      path: "artifacts/views/" + name + ".png",
      fullPage: true,
    });
  });
test("cost comparison persists into payment", async ({ page: p }) => {
  await p.goto("/");
  await p.getByRole("button", { name: "Compare Two More" }).click();
  await expect(p.locator(".insight")).toContainText("$5,713 less");
  await p.screenshot({
    path: "artifacts/views/cost-before.png",
    fullPage: true,
  });
  await p
    .locator(".select-plan")
    .filter({ hasText: "Customer quantities only" })
    .getByRole("radio")
    .check();
  await p.reload();
  await expect(p.locator(".insight")).toContainText("$75,113");
  await p.screenshot({
    path: "artifacts/views/cost-after.png",
    fullPage: true,
  });
  await p.getByRole("button", { name: "Set up payment", exact: true }).click();
  await p.locator(".settlement-grid").waitFor();
  await p.reload();
  await expect(p.locator(".insight")).toContainText("$75,113");
});
test("shared stock and withdrawal", async ({ page: p }) => {
  await p.goto("/");
  await p.locator('[data-kind="journals"]').click();
  await expect(p.locator(".insight")).toContainText("$96");
  await expect(p.getByText("$2,400 merchandise total")).toBeVisible();
  await p.screenshot({
    path: "artifacts/views/share-before.png",
    fullPage: true,
  });
  await p.getByRole("button", { name: "Edit limit" }).first().click();
  await p.getByLabel("Combined extra-stock budget").fill("32");
  await p.getByRole("button", { name: "Save my offer" }).click();
  await expect(p.getByRole("status")).toContainText("saved");
  await p.getByRole("button", { name: "Return to lead buyer" }).click();
  await expect(p.locator(".insight")).toContainText("1 more needed");
  await p.getByRole("button", { name: "Find a better order" }).click();
  await expect(p.locator("#change-preview")).toContainText("$");
  await p.screenshot({
    path: "artifacts/views/share-after.png",
    fullPage: true,
  });
});
test("new quote survives reload and can be cleared", async ({ page: p }) => {
  await p.goto("/");
  const begin = () => p.getByRole("button", { name: "Start an order" }).click();
  await begin();
  await p.getByLabel("Order name").fill("Seed packs");
  await p.getByRole("button", { name: "Add volume discount" }).first().click();
  await p.getByLabel("Base minimum quantity").nth(1).fill("35");
  await p.reload();
  await begin();
  await expect(p.getByLabel("Order name")).toHaveValue("Seed packs");
  await expect(p.getByLabel("Base minimum quantity").nth(1)).toHaveValue("35");
  await p.getByRole("button", { name: "Start over" }).click();
  await expect(p.getByLabel("Order name")).toHaveValue("");
});
