import { chromium, expect } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sample } from "../src/sample.ts";
import { solve } from "../src/domain.ts";
const env = {
  PORT: "4317",
  PILOT_DIR: mkdtempSync(join(tmpdir(), "beforestock-")),
  PILOT_KEY: randomBytes(32).toString("hex"),
  PAUSE_SETUP: "1",
};
const url = "http://127.0.0.1:4317";
let server;
async function start() {
  server = spawn(process.execPath, ["build/server.mjs"], {
    env,
    stdio: ["ignore", "pipe", "inherit"],
  });
  await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("Server stopped");
    }),
  ]);
}
const b = await chromium.launch({
  channel: process.platform === "win32" ? "msedge" : undefined,
});
try {
  await start();
  const [lead, a, other] = await Promise.all(
    [1280, 360, 1024].map((width) =>
      b.newPage({ viewport: { width, height: 850 } }),
    ),
  );
  const press = (p, op) =>
    p
      .locator('[data-pay="' + op + '"]')
      .first()
      .click({ timeout: 6000 });
  const api = async (p, data, origin = url) =>
    p.request.post(url + "/purchase", {
      data,
      headers: { origin, "X-BeforeStock": "1" },
    });
  const data = sample("journals");
  const plan = solve(data.quote, data.offers).best;
  expect(
    (
      await api(lead, { op: "create", ...data, plan }, "https://example.org")
    ).status(),
  ).toBe(403);
  expect(
    (
      await api(lead, { op: "create", ...data, plan: { ...plan, total: 1 } })
    ).ok(),
  ).toBeFalsy();
  await lead.goto(url);
  await lead.locator('[data-action="add-stock"]').click();
  await lead.locator('[data-action="review-stock"]').click();
  await press(lead, "choose");
  await press(lead, "shared");
  await expect(lead.locator("main")).toContainText("Invite each shop");
  const id = lead.url().split("/").pop();
  const base = { id, version: 1 };
  expect((await api(other, { ...base, op: "read" })).ok()).toBeFalsy();
  await press(lead, "invite");
  const input = lead.locator("#private-link");
  const old = await input.inputValue();
  await press(lead, "invite");
  await expect(input).not.toHaveValue(old);
  const fresh = await input.inputValue();
  await a.goto(old);
  await press(a, "join");
  await expect(a.locator("#feedback")).toContainText("expired");
  await a.goto(url);
  await a.goto(fresh);
  await a.reload();
  await press(a, "join");
  await expect(a.locator("main")).toContainText("joined the purchase");
  await other.goto(fresh);
  await press(other, "join");
  await expect(other.locator("#feedback")).toContainText("expired");
  for (const op of ["prepare", "submit", "invite", "approve", "reopen"])
    expect((await api(a, { ...base, op, shop: "shop1" })).ok()).toBeFalsy();
  const view = await (await api(a, { ...base, op: "read" })).json();
  expect(view.own).toEqual(["shop0"]);
  expect(view.keys).toBeUndefined();
  expect(view.group.intents).toBeUndefined();
  expect(view.owner).toBeUndefined();
  const done = once(server, "exit");
  server.kill();
  await done;
  expect(
    readFileSync(join(env.PILOT_DIR, "pilot.sqlite")).includes("Tidepool"),
  ).toBe(false);
  await start();
  await a.reload();
  await expect(a.locator("main")).toContainText("joined the purchase");
  await other.goto(url);
  await other.locator('[data-kind="journals"]').click();
  await press(other, "choose");
  await press(other, "solo");
  await expect(other.locator("#feedback")).toContainText("paused");
  await press(other, "back");
  await expect(other.locator(".insight")).toContainText("$2,400");
  console.log(
    "Isolation, origin, forged totals, one-use and replaced links, role restrictions, encrypted restart and paused setup passed",
  );
} finally {
  server?.kill();
  await b.close();
}
