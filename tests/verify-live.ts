import { mkdirSync } from "node:fs";
mkdirSync("artifacts", { recursive: true });
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";
import {
  StellarTestnet,
  balanceAmount,
  verifyLedgerEnvelope,
} from "../src/stellar.ts";
import { PaymentService } from "../src/payment-service.ts";
import { validateSavedAttempt, stroops } from "../src/payment.ts";
const file = process.argv[2];
if (!file || !/^data\/live-\d+\.sqlite$/.test(file))
  throw Error("Provide the isolated BeforeStock live test database path.");
const db = new DatabaseSync(resolve(file), { readOnly: true });
const orders = db
  .prepare("SELECT data FROM orders")
  .all()
  .map((r) => JSON.parse(String(r.data)))
  .filter((o) =>
    ["confirmed", "uncertain", "submitted"].includes(o.group?.attempt?.status),
  );
db.close();
assert.ok(orders.length);
const network = new StellarTestnet();
await network.identify();
for (const order of orders) {
  // If a browser closed after acceptance, reconcile in memory without any
  // mutation of the fixture or resubmission of the signed envelope.
  validateSavedAttempt(order.id, order.proposal, order.group.attempt);
  if (order.group.attempt.status !== "confirmed") {
    await new PaymentService(network).check(order, () => {});
    assert.equal(order.group.attempt.status, "confirmed");
    console.log(
      "Reconciled independently in memory. Stored order was not modified.",
    );
  }
  const a = order.group.attempt,
    b = order.proposal.binding,
    record = await network.lookup(a.hash);
  assert.ok(record?.successful);
  verifyLedgerEnvelope(record, a);
  const operations = await network.payments(a.hash);
  const expected = order.proposal.plan.allocations.filter(
    (v: any) => v.total > 0,
  );
  assert.equal(operations.length, expected.length);
  for (const op of operations) {
    const share = expected.find((v: any) => b.accounts[v.id] === op.from);
    assert.ok(share);
    assert.equal(op.to, b.receiver);
    assert.equal(op.asset_code, b.asset);
    assert.equal(op.asset_issuer, b.issuer);
    assert.equal(stroops(op.amount), BigInt(share.total) * 100000n);
  }
  const observed: Record<string, string> = {};
  for (const address of Object.keys(a.before))
    observed[address] = balanceAmount(
      await network.requireAccount(address),
      b.issuer,
    );
  assert.equal(
    stroops(observed[b.receiver]) - stroops(a.before[b.receiver]),
    BigInt(order.proposal.plan.total) * 100000n,
  );
  for (const allocation of expected) {
    const address = b.accounts[allocation.id];
    assert.equal(
      stroops(a.before[address]) - stroops(observed[address]),
      BigInt(allocation.total) * 100000n,
    );
  }
  const declines = [];
  for (const previous of order.group.history.filter(
    (h: any) => h.status === "declined",
  )) {
    assert.equal(await network.lookup(previous.hash), null);
    declines.push({ hash: previous.hash, observedInLedger: false });
  }
  const evidence = {
    orderRef: order.id,
    version: order.proposal.version,
    revision: order.proposal.revision,
    asset: b.asset,
    issuer: b.issuer,
    receiver: b.receiver,
    coordinator: b.coordinator,
    hash: record.hash,
    ledger: record.ledger,
    closedAt: record.created_at,
    fee: record.fee_charged,
    amountCents: order.proposal.plan.total,
    operations: operations.map((op) => ({
      source: op.from,
      destination: op.to,
      asset: op.asset_code,
      issuer: op.asset_issuer,
      amount: op.amount,
    })),
    before: a.before,
    after: observed,
    declines,
  };
  const label = order.quote.name === "Tidepool 01" ? "tidepool" : "custom";
  writeFileSync(
    "artifacts/" + label + "-independent-lookup.json",
    JSON.stringify(evidence, null, 2),
  );
  console.log(
    "Verified",
    label,
    "hash",
    record.hash,
    "ledger",
    record.ledger,
    "cents",
    evidence.amountCents,
    "shops",
    operations.length,
  );
}
