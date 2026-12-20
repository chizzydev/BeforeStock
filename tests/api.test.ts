import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { sample } from "../src/sample.ts";
import type { Offer } from "../src/domain.ts";
const dir = mkdtempSync(resolve("tests", "api-temp-"));
const db = resolve(dir, "test.sqlite"),
  port = 4198,
  url = "http://127.0.0.1:" + port;
let processChild: ChildProcess;
async function start() {
  processChild = spawn(process.execPath, ["src/server.ts"], {
    env: { ...process.env, PORT: String(port), BEFORESTOCK_DB: db },
    stdio: "ignore",
  });
  for (let i = 0; i < 250; i++) {
    if (processChild.exitCode !== null)
      throw Error("Local server exited before listening.");
    try {
      if ((await fetch(url + "/api/sample")).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 50));
  }
  throw Error("Local server did not start.");
}
async function stop() {
  if (!processChild || processChild.exitCode !== null) return;
  await new Promise<void>((r) => {
    processChild.once("exit", () => r());
    processChild.kill();
  });
}
async function fetchJson(
  path: string,
  token?: string,
  body?: unknown,
  expected = 200,
) {
  const r = await fetch(url + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await r.json();
  assert.equal(r.status, expected, JSON.stringify(data));
  return data;
}
test("durable workflow, isolated roles, stale edit, expiry, import, CSV and recovery", async () => {
  try {
    await start();
    const a = await fetchJson(
        "/api/orders",
        undefined,
        { sample: "tidepool" },
        201,
      ),
      b = await fetchJson(
        "/api/orders",
        undefined,
        { sample: "tidepool" },
        201,
      );
    const path = "/api/orders/" + a.id,
      other = "/api/orders/" + b.id;
    let o = await fetchJson(path, a.token);
    assert.equal(o.result.best, null);
    await fetchJson(other, a.token, undefined, 403);
    await fetchJson(path, undefined, undefined, 403);
    const invite = async (role: string, shopId?: string) =>
      fetchJson(path + "/invite", a.token, {
        version: o.version,
        role,
        shopId,
      });
    const loop = await invite("shop", "C"),
      harbor = await invite("shop", "A"),
      pine = await invite("shop", "B"),
      supplier = await invite("supplier");
    const v = o.version,
      offer = { ...o.offers[2], extraAccent: 2 };
    await fetchJson(path + "/offer", harbor.token, { version: v, offer }, 403);
    await fetchJson(
      path + "/offer",
      supplier.token,
      { version: v, offer },
      403,
    );
    const preview = await fetchJson(path + "/shop-preview", loop.token, {
      version: v,
      offer,
    });
    assert.equal(preview.best.total, 4065000);
    assert.equal((await fetchJson(path, a.token)).result.best, null);
    o = await fetchJson(path + "/offer", loop.token, { version: v, offer });
    assert.equal(o.result.best.total, 4065000);
    assert.equal(o.offers[2].confirmed, true);
    await fetchJson(path + "/offer", loop.token, { version: v, offer }, 409);
    await fetchJson(
      path + "/offer",
      a.token,
      { version: o.version, offer },
      403,
    );
    o = await fetchJson(path + "/propose", a.token, {
      version: o.version,
      planIndex: 0,
    });
    const proposedVersion = o.proposal.version;
    await fetchJson(
      path + "/decision",
      a.token,
      { version: o.version, decision: "agreed" },
      403,
    );
    await fetchJson(
      path + "/decision",
      supplier.token,
      { version: o.version, decision: "agreed" },
      403,
    );
    o = await fetchJson(path + "/decision", harbor.token, {
      version: o.version,
      decision: "change requested",
      note: "Please confirm stock.",
    });
    assert.equal(o.allAgreed, false);
    o = await fetchJson(path + "/decision", harbor.token, {
      version: o.version,
      decision: "agreed",
    });
    o = await fetchJson(path + "/decision", pine.token, {
      version: o.version,
      decision: "agreed",
    });
    o = await fetchJson(path + "/decision", loop.token, {
      version: o.version,
      decision: "agreed",
    });
    assert.equal(o.allAgreed, true);
    assert.equal(o.proposal.version, proposedVersion);
    const csv = await fetch(url + path + "/csv", {
      headers: { Authorization: "Bearer " + supplier.token },
    });
    const csvText = await csv.text();
    assert.equal(csv.status, 200);
    assert.match(csvText, /DRAFT PURCHASE REQUEST/);
    assert.match(csvText, /40650\.00/);
    assert.equal(
      (
        await fetch(url + path + "/csv", {
          headers: { Authorization: "Bearer " + loop.token },
        })
      ).status,
      403,
    );
    await fetchJson(path + "/pay", a.token, { version: o.version }, 404);
    await fetchJson(
      path + "/prepare-group",
      a.token,
      { version: o.version },
      404,
    );
    await fetchJson(
      path + "/test-copy",
      loop.token,
      { version: o.version },
      403,
    );
    const testCopy = await fetchJson(path + "/test-copy", a.token, {
      version: o.version,
    });
    const testPath = "/api/orders/" + testCopy.id;
    const copied = await fetchJson(testPath, testCopy.token);
    assert.equal(copied.mode, "testnet");
    assert.equal(copied.proposal, null);
    assert.equal(copied.group, undefined);
    assert.equal(copied.result.best.total, 4065000);
    assert.equal(copied.quote.expires, o.quote.expires);
    await fetchJson(testPath, a.token, undefined, 403);
    await fetchJson(
      testPath + "/propose",
      testCopy.token,
      { version: copied.version, planIndex: 0 },
      400,
    );
    const copySupplier = await fetchJson(testPath + "/invite", testCopy.token, {
      version: copied.version,
      role: "supplier",
    });
    await fetchJson(
      testPath + "/prepare-group",
      copySupplier.token,
      { version: copied.version },
      403,
    );
    assert.equal((await fetchJson(path, a.token)).mode, "practice");
    await stop();
    await start();
    o = await fetchJson(path, a.token);
    assert.equal(o.allAgreed, true);
    assert.equal(o.proposal.plan.total, 4065000);
    const duplicate = await fetchJson(path + "/duplicate", a.token, {
      version: o.version,
    });
    assert.equal(
      (await fetchJson("/api/orders/" + duplicate.id, duplicate.token))
        .proposal,
      null,
    );
    o = await fetchJson(path + "/reopen", a.token, { version: o.version });
    assert.equal(o.proposal, null);
    o = await fetchJson(path + "/quote", a.token, {
      version: o.version,
      quote: { ...o.quote, expires: "2000-01-01T00:00:00.000Z" },
    });
    assert.equal(o.expired, true);
    await fetchJson(
      path + "/propose",
      a.token,
      { version: o.version, planIndex: 0 },
      409,
    );
    await fetchJson(
      path + "/offer",
      loop.token,
      { version: o.version, offer },
      409,
    );
    o = await fetchJson(path + "/quote", a.token, {
      version: o.version,
      quote: {
        ...o.quote,
        expires: new Date(Date.now() + 86400000).toISOString(),
        supplier: "Changed supplier",
      },
    });
    assert.equal(o.quoteRevision, 3);
    await fetchJson(path + "/revoke", a.token, {
      version: o.version,
      role: "shop",
      shopId: "C",
    });
    await fetchJson(path, loop.token, undefined, 403);
    const quote = {
      ...sample("tidepool").quote,
      name: "Ceramic tiles",
      supplier: "Kiln Works",
      artwork: "neutral",
      base: {
        name: "Tile",
        tiers: [
          { min: 10, price: 2300 },
          { min: 20, price: 1900 },
        ],
      },
      accent: null,
    };
    const custom = await fetchJson("/api/orders", undefined, { quote }, 201),
      cp = "/api/orders/" + custom.id;
    const row: Offer = {
      id: "x",
      name: "=SUM(1+2)",
      baseOnly: 10,
      bundles: [],
      extraBase: 0,
      extraAccent: 0,
      stockBudget: 0,
      totalBudget: 100000,
    };
    let co = await fetchJson(cp, custom.token);
    await fetchJson(
      cp + "/import",
      custom.token,
      { version: co.version, offers: [row, { ...row, baseOnly: -1 }] },
      400,
    );
    co = await fetchJson(cp, custom.token);
    assert.equal(co.offers.length, 0);
    co = await fetchJson(cp + "/import", custom.token, {
      version: co.version,
      offers: [row, { ...row, name: "Brick Shop", baseOnly: 10 }],
    });
    assert.equal(co.result.best.total, 38000);
    co = await fetchJson(cp + "/propose", custom.token, {
      version: co.version,
      planIndex: 0,
    });
    const customCsv = await (
      await fetch(url + cp + "/csv", {
        headers: { Authorization: "Bearer " + custom.token },
      })
    ).text();
    assert.match(customCsv, /'=SUM/);
    co = await fetchJson(cp + "/reopen", custom.token, { version: co.version });
    co = await fetchJson(cp + "/offer", custom.token, {
      version: co.version,
      offer: { ...co.offers[1], baseOnly: 9 },
    });
    assert.equal(co.result.best.total, 43700);
    // Corrupt an isolated order record; fail safely without replacing it.
    const database = new DatabaseSync(db);
    database
      .prepare("UPDATE orders SET data=? WHERE id=?")
      .run("bad-json", b.id);
    database.close();
    await fetchJson(other, b.token, undefined, 503);
    assert.equal((await fetch(url + "/.git/config")).status, 404);
  } finally {
    await stop();
    rmSync(dir, { recursive: true, force: true });
  }
});
