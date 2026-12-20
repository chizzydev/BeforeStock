import { mkdirSync } from "node:fs";
mkdirSync("artifacts", { recursive: true });
import assert from "node:assert/strict";
import {
  Account,
  Asset,
  Keypair,
  Operation,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk/base";
import { writeFileSync } from "node:fs";
import {
  TESTNET,
  ASSET,
  FEE,
  thresholdOperation,
  ticket,
} from "../src/payment.ts";
import {
  StellarTestnet,
  balanceAmount,
  verifyLedgerEnvelope,
} from "../src/stellar.ts";

const network = new StellarTestnet();
const coordinator = Keypair.random(),
  issuer = Keypair.random(),
  receiver = Keypair.random(),
  first = Keypair.random(),
  second = Keypair.random();
const keys = [coordinator, issuer, receiver, first, second];
const asset = new Asset(ASSET, issuer.publicKey());
async function build(
  source: Keypair,
  operations: Parameters<TransactionBuilder["addOperation"]>[0][],
  signers: Keypair[],
) {
  const a = await network.requireAccount(source.publicKey()),
    now = Math.floor(Date.now() / 1000);
  const builder = new TransactionBuilder(
    new Account(a.account_id, a.sequence),
    { fee: String(FEE), networkPassphrase: TESTNET },
  ).setTimebounds(now - 5, now + 295);
  operations.forEach((op) => builder.addOperation(op));
  const tx = builder.build();
  tx.sign(...signers);
  return tx;
}
async function lookup(hash: string) {
  for (let i = 0; i < 5; i++) {
    const r = await network.lookup(hash);
    if (r) return r;
    await new Promise((r) => setTimeout(r, 1800));
  }
  return null;
}
async function setup(
  source: Keypair,
  operations: Parameters<TransactionBuilder["addOperation"]>[0][],
  signers: Keypair[],
) {
  const tx = await build(source, operations, signers);
  const t = ticket(tx);
  await network.submit(tx.toXdr());
  const record = await lookup(t.hash);
  assert.ok(record?.successful);
  verifyLedgerEnvelope(record, t);
}
async function balances() {
  const entries = await Promise.all(
    [receiver, first, second].map(
      async (key) =>
        [
          key.publicKey(),
          balanceAmount(
            await network.requireAccount(key.publicKey()),
            issuer.publicKey(),
          ),
        ] as const,
    ),
  );
  return Object.fromEntries(entries);
}
await network.identify();
await network.faucet(coordinator.publicKey());
await network.requireAccount(coordinator.publicKey());
await setup(
  coordinator,
  [thresholdOperation(coordinator.publicKey())],
  [coordinator],
);
await setup(
  coordinator,
  keys.slice(1).map((k) =>
    Operation.createAccount({
      destination: k.publicKey(),
      startingBalance: "5",
    }),
  ),
  [coordinator],
);
const recipients = [receiver, first, second];
await setup(
  coordinator,
  recipients.flatMap((k) => [
    thresholdOperation(k.publicKey()),
    Operation.changeTrust({ source: k.publicKey(), asset, limit: "100" }),
  ]),
  [coordinator, ...recipients],
);
await setup(
  issuer,
  [
    Operation.payment({
      source: issuer.publicKey(),
      destination: first.publicKey(),
      asset,
      amount: "10",
    }),
    Operation.payment({
      source: issuer.publicKey(),
      destination: second.publicKey(),
      asset,
      amount: "1",
    }),
  ],
  [issuer],
);
const before = await balances();
const beforeFee = await network.requireAccount(coordinator.publicKey());
const tx = await build(
  coordinator,
  [
    Operation.payment({
      source: first.publicKey(),
      destination: receiver.publicKey(),
      asset,
      amount: "10",
    }),
    Operation.payment({
      source: second.publicKey(),
      destination: receiver.publicKey(),
      asset,
      amount: "2",
    }),
  ],
  [coordinator, first, second],
);
const attempt = ticket(tx);
let submissionError = "";
try {
  await network.submit(tx.toXdr());
} catch (e) {
  submissionError = (e as Error).message;
}
const record = await lookup(attempt.hash);
const after = await balances(),
  afterFee = await network.requireAccount(coordinator.publicKey());
assert.deepEqual(after, before);
if (!record) {
  writeFileSync(
    "artifacts/negative-evidence.json",
    JSON.stringify(
      {
        hash: attempt.hash,
        issuer: issuer.publicKey(),
        receiver: receiver.publicKey(),
        before,
        after,
        submissionError,
        observedLedgerFailure: false,
      },
      null,
      2,
    ),
  );
  throw Error(
    "Negative control did not appear in the test ledger. No ledger-failure claim can be made.",
  );
}
verifyLedgerEnvelope(record, attempt);
assert.equal(record.successful, false);
const result = xdr.TransactionResult.fromXDR(record.result_xdr, "base64");
const code = result.result.type;
assert.equal(code, "txFailed");
const operationCodes = result.result.results.map((r) =>
  r.type === "opInner" && r.tr.type === "payment"
    ? r.tr.paymentResult.type
    : r.type,
);
assert.ok(operationCodes.some((c) => c.toLowerCase().includes("underfunded")));
writeFileSync(
  "artifacts/negative-evidence.json",
  JSON.stringify(
    {
      hash: record.hash,
      ledger: record.ledger,
      closedAt: record.created_at,
      issuer: issuer.publicKey(),
      receiver: receiver.publicKey(),
      coordinator: coordinator.publicKey(),
      before,
      after,
      feeCharged: record.fee_charged,
      feeAccountSequenceBefore: beforeFee.sequence,
      feeAccountSequenceAfter: afterFee.sequence,
      feeAccountNativeBefore: beforeFee.balances.find(
        (b) => b.asset_type === "native",
      )?.balance,
      feeAccountNativeAfter: afterFee.balances.find(
        (b) => b.asset_type === "native",
      )?.balance,
      code,
      operationCodes,
      submissionError,
      observedLedgerFailure: true,
    },
    null,
    2,
  ),
);
console.log(
  "Negative control ledger",
  record.ledger,
  "hash",
  record.hash,
  "result",
  code,
  "operations",
  operationCodes.join(", "),
  "all merchandise balances unchanged",
);
