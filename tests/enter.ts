import { expect, type Page } from "@playwright/test";
export async function enterOrder(
  p: Page,
  name: string,
  min: number,
  price: string,
  shops: number[][],
  mode = "",
) {
  const click = (name: string) =>
    p.getByRole("button", { name, exact: true }).click();
  const fill = (label: string, v: string | number) =>
    p.getByLabel(label).first().fill(String(v));
  await click("Start an order");
  await fill("Order name", name + " collective");
  await fill("Supplier or buying agent", "Stone Works");
  await fill("Base product name", name);
  await fill("Base minimum quantity", min);
  await fill("Base price per item", price);
  if (mode === "volume") {
    await p
      .getByRole("button", { name: "Add volume discount" })
      .first()
      .click();
    await p.getByLabel("Base minimum quantity").nth(1).fill("20");
    await p.getByLabel("Base price per item").nth(1).fill("7");
  }
  if (mode === "pair") {
    await p.getByLabel("Include a matching accessory").check();
    await fill("Accessory name", "Shade");
    await fill("Accessory minimum quantity", 3);
    await fill("Accessory price per item", 8);
    await p.getByRole("button", { name: "Add volume discount" }).nth(1).click();
    await p.getByLabel("Accessory minimum quantity").nth(1).fill("6");
    await p.getByLabel("Accessory price per item").nth(1).fill("5");
  }
  await click("Create order");
  await p.getByRole("link", { name: "Shops", exact: true }).click();
  for (const [i, [qty, extra, budget]] of shops.entries()) {
    await click("Add shop");
    const shop = i ? "Hill Lane" : "West End";
    await fill("Shop name", shop);
    await fill("Customers who ordered only", qty);
    if (mode === "pair") {
      await fill("Pair group 1", i ? 2 : 3);
      await fill("Maximum per pair", i ? 25 : 28);
      await fill("Maximum extra Shade", extra);
    } else await fill("Maximum extra " + name, extra);
    await fill("Combined extra-stock budget", budget);
    await fill("Total merchandise budget", 500);
    await click("Add prepared shop");
    await expect(p.getByRole("heading", { name: shop })).toBeVisible();
  }
  await p.getByRole("link", { name: "Order desk", exact: true }).click();
}
