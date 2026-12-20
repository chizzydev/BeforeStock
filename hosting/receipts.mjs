// Read-only reconciliation of the two public receipts. Testnet history can expire.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { StellarTestnet, verifyLedgerEnvelope } from "../src/stellar.ts";
import { Transaction } from "@stellar/stellar-sdk/base";
import { TESTNET, ASSET, ticket, stroops, hex } from "../src/payment.ts";
const network = new StellarTestnet();
await network.identify();
const readme = readFileSync("README.md", "utf8");
for (const [name, ledger, shares] of [
  ["Tidepool", 6351933, ["14723", "14275", "11652"]],
  ["Stoneware cups", 6351951, ["200.75", "164.25"]],
]) {
  const line = readme
    .split("\n")
    .find((row) => row.startsWith("| " + name + " |"));
  const hash = line.match(/transactions\/([0-9a-f]{64})/)[1];
  const result = await network.lookup(hash);
  assert(result, "No transaction in current testnet history");
  assert(result.successful && result.ledger === ledger);
  const tx = new Transaction(result.envelope_xdr, TESTNET);
  assert.equal(hex(tx.hash()), hash);
  verifyLedgerEnvelope(result, ticket(tx));
  const ops = await network.payments(hash);
  assert.equal(ops.length, shares.length);
  assert.equal(new Set(ops.map((x) => x.from)).size, shares.length);
  assert.equal(new Set(ops.map((x) => x.to)).size, 1);
  assert.equal(new Set(ops.map((x) => x.asset_issuer)).size, 1);
  assert.equal(
    new Set([
      result.source_account,
      ops[0].to,
      ops[0].asset_issuer,
      ...ops.map((x) => x.from),
    ]).size,
    shares.length + 3,
  );
  for (const [i, op] of ops.entries()) {
    assert(
      op.transaction_successful &&
        op.transaction_hash === hash &&
        op.type === "payment" &&
        op.asset_code === ASSET,
    );
    assert.equal(stroops(op.amount), stroops(shares[i]));
  }
  console.log(name, hash, ledger, shares.join(" + "), ASSET);
}
