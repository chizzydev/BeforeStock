import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Account,
  Asset,
  Keypair,
  Memo,
  Operation,
  Transaction,
  TransactionBuilder,
  xdr as stellarXdr,
} from "@stellar/stellar-sdk/base";
import { sample } from "../src/sample.ts";
import { solve } from "../src/domain.ts";
import {
  ASSET,
  TESTNET,
  FEE,
  centsToAsset,
  hex,
  paymentTransaction,
  snapshotFor,
  snapshotDigest,
  ticket,
  trustTransaction,
  verifyPayment,
  validateSavedAttempt,
  verifySignature,
  verifyTrust,
  type CommercialProposal,
  type PaymentAttempt,
  type Ticket,
} from "../src/payment.ts";
import {
  PaymentService,
  newGroup,
  bindingFor,
  archiveAttempt,
  type Group,
} from "../src/payment-service.ts";
import {
  StellarTestnet,
  type LedgerAccount,
  type LedgerTransaction,
  type LedgerPayment,
} from "../src/stellar.ts";

function fixture() {
  const { quote, offers } = sample("tidepool");
  offers[2].extraAccent = 2;
  const plan = solve(quote, offers).best!;
  const { group, keys } = newGroup();
  group.ready = true;
  const shops = Object.fromEntries(offers.map((o) => [o.id, Keypair.random()]));
  for (const o of offers)
    group.wallets[o.id] = {
      address: shops[o.id].publicKey(),
      ready: true,
      fundedCents: o.totalBudget,
    };
  const proposal: CommercialProposal = {
    quote,
    offers,
    plan,
    revision: 1,
    version: 4,
    created: new Date().toISOString(),
    binding: bindingFor(group, offers),
  };
  return { ctx: { id: "fixture-order", offers, proposal, group }, shops, keys };
}
function attemptFor(
  ctx: ReturnType<typeof fixture>["ctx"],
  nonce = "123456",
  expires = false,
): PaymentAttempt {
  const snapshot = snapshotFor(ctx.id, ctx.proposal, nonce);
  const now = Math.floor(Date.now() / 1000);
  const t = ticket(
    paymentTransaction(snapshot, {
      sequence: "101",
      minTime: now - (expires ? 310 : 5),
      maxTime: now + (expires ? -10 : 295),
    }),
  );
  return {
    ...t,
    id: "attempt",
    nonce,
    digest: snapshotDigest(snapshot),
    snapshot,
    status: "collecting",
    signatures: {},
    before: {},
  };
}
test("exact transaction is reconstructed; changed destination, amounts, asset, hash, fee, sequence, memo and extra operations are rejected", () => {
  const { ctx, shops } = fixture(),
    attempt = attemptFor(ctx),
    proposal = ctx.proposal,
    b = proposal.binding!;
  const verified = verifyPayment(ctx.id, proposal, attempt);
  assert.equal(verified.operations.length, 3);
  assert.deepEqual(
    proposal.plan.allocations.map((a) => centsToAsset(a.total)),
    ["14723.0000000", "14275.0000000", "11652.0000000"],
  );
  const changes = [
    "recipient",
    "issuer",
    "amount",
    "extra",
    "fee",
    "sequence",
    "memo",
    "network",
    "deadline",
  ];
  for (const change of changes) {
    const builder = new TransactionBuilder(
      new Account(b.coordinator, change === "sequence" ? "101" : "100"),
      {
        fee: change === "fee" ? "1001" : String(FEE),
        networkPassphrase:
          change === "network"
            ? "Unrelated isolated unit-test network"
            : TESTNET,
      },
    )
      .setTimebounds(
        attempt.minTime,
        attempt.maxTime + (change === "deadline" ? 1 : 0),
      )
      .addMemo(Memo.hash(change === "memo" ? "aa".repeat(32) : attempt.digest));
    for (const [i, a] of proposal.plan.allocations.entries()) {
      builder.addOperation(
        Operation.payment({
          source: b.accounts[a.id],
          destination:
            change === "recipient" && i === 0
              ? Keypair.random().publicKey()
              : b.receiver,
          asset: new Asset(
            ASSET,
            change === "issuer" && i === 0
              ? Keypair.random().publicKey()
              : b.issuer,
          ),
          amount:
            change === "amount" && i === 0
              ? "1.0000000"
              : centsToAsset(a.total),
        }),
      );
    }
    if (change === "extra")
      builder.addOperation(
        Operation.payment({
          source: b.accounts.A,
          destination: b.receiver,
          asset: new Asset(ASSET, b.issuer),
          amount: "1",
        }),
      );
    const modified = builder.build();
    assert.throws(
      () =>
        verifyPayment(ctx.id, proposal, {
          ...attempt,
          xdr: modified.toXdr(),
          hash: hex(modified.hash()),
        }),
      change,
    );
  }
  assert.throws(() =>
    verifyPayment(
      ctx.id,
      {
        ...proposal,
        quote: { ...proposal.quote, supplier: "Different supplier" },
      },
      attempt,
    ),
  );
  assert.throws(() =>
    verifyPayment(ctx.id, proposal, attemptFor(ctx, "expired", true)),
  );
  const sig = verified.getKeypairSignature(shops.A);
  assert.equal(verifySignature(shops.A.publicKey(), verified.hash(), sig), sig);
  assert.throws(() =>
    verifySignature(shops.B.publicKey(), verified.hash(), sig),
  );
  assert.throws(() =>
    verifySignature(
      shops.A.publicKey(),
      verifyPayment(ctx.id, proposal, attemptFor(ctx, "fresh-nonce")).hash(),
      sig,
    ),
  );
  const signed = new Transaction(verified.toXdr(), TESTNET);
  signed.sign(shops.A);
  assert.throws(() =>
    verifyPayment(ctx.id, proposal, { ...attempt, xdr: signed.toXdr() }),
  );
});
test("setup validates independent trustline, issuer, account threshold, fee and expiry", () => {
  const { ctx, shops } = fixture(),
    address = shops.A.publicKey(),
    issuer = ctx.group.issuer,
    now = Math.floor(Date.now() / 1000);
  const t = ticket(
    trustTransaction(address, issuer, {
      sequence: "101",
      minTime: now - 5,
      maxTime: now + 295,
    }),
  );
  assert.equal(verifyTrust(address, issuer, t).operations.length, 2);
  const funded = ticket(trustTransaction(address, issuer, t, 72535));
  assert.equal(
    verifyTrust(address, issuer, funded, 72535).operations.length,
    3,
  );
  assert.throws(() => verifyTrust(address, issuer, funded, 72534));
  assert.throws(() => verifyTrust(address, issuer, t, 72535));
  assert.throws(() => verifyTrust(shops.B.publicKey(), issuer, t));
  assert.throws(() => verifyTrust(address, Keypair.random().publicKey(), t));
  assert.throws(() =>
    verifyTrust(address, issuer, { ...t, maxTime: t.maxTime - 310 }),
  );
});
class FakeNetwork extends StellarTestnet {
  accounts = new Map<string, LedgerAccount>();
  records = new Map<string, LedgerTransaction>();
  ops = new Map<string, LedgerPayment[]>();
  submitCalls = 0;
  dropResponse = true;
  expireProof = false;
  constructor(group: Group) {
    super(async () => {
      throw Error("Unit-test network is isolated");
    });
    for (const address of [
      group.coordinator,
      group.receiver,
      group.issuer,
      ...Object.values(group.wallets).map((w) => w.address),
    ]) {
      this.accounts.set(address, {
        account_id: address,
        sequence: "100",
        signers: [{ key: address, weight: 1, type: "ed25519_public_key" }],
        thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 },
        subentry_count: 1,
        num_sponsoring: 0,
        num_sponsored: 0,
        balances: [
          { asset_type: "native", balance: "100.0000000" },
          {
            asset_type: "credit_alphanum12",
            asset_code: ASSET,
            asset_issuer: group.issuer,
            balance:
              address === group.receiver ? "0.0000000" : "100000.0000000",
            limit: "6000000.0000000",
            is_authorized: true,
          },
        ],
      });
    }
  }
  override async identify() {}
  override async account(address: string) {
    return this.accounts.get(address) ?? null;
  }
  override async ledger() {
    return {
      sequence: 10,
      closed_at: new Date().toISOString(),
      base_reserve_in_stroops: 5000000,
      base_fee_in_stroops: 100,
    };
  }
  override async expiredWithoutExecution() {
    return this.expireProof;
  }
  override async lookup(hash: string) {
    return this.records.get(hash) ?? null;
  }
  override async payments(hash: string) {
    return this.ops.get(hash) ?? [];
  }
  override async submit(xdr: string) {
    this.submitCalls++;
    const tx = new Transaction(xdr, TESTNET),
      hash = hex(tx.hash());
    assert.equal(tx.signatures.length, 4);
    const operations = tx.operations.map((op) => {
      assert.equal(op.type, "payment");
      if (op.type !== "payment") throw Error();
      return {
        type: "payment",
        transaction_hash: hash,
        transaction_successful: true,
        from: op.source!,
        to: op.destination,
        amount: op.amount,
        asset_code: op.asset.getCode(),
        asset_issuer: op.asset.getIssuer()!,
      };
    });
    this.ops.set(hash, operations);
    const result = new stellarXdr.TransactionResult({
      feeCharged: 300n,
      result: stellarXdr.TransactionResultResult.txSuccess(
        operations.map(() =>
          stellarXdr.OperationResult.opInner(
            stellarXdr.OperationResultTr.payment(
              stellarXdr.PaymentResult.paymentSuccess(),
            ),
          ),
        ),
      ),
      ext: stellarXdr.TransactionResultExt.v0(),
    });
    this.records.set(hash, {
      hash,
      successful: true,
      ledger: 11,
      created_at: new Date().toISOString(),
      fee_charged: "300",
      source_account: tx.source,
      source_account_sequence: tx.sequence,
      operation_count: operations.length,
      envelope_xdr: xdr,
      result_xdr: result.toXDR("base64"),
    });
    if (this.dropResponse)
      throw Error("Unit-test transport lost the response after acceptance.");
  }
}
test("missing signature, refusal, old signature, insufficient balance, ambiguous submission, durable recovery and idempotency", async () => {
  const { ctx, keys, shops } = fixture(),
    network = new FakeNetwork(ctx.group),
    service = new PaymentService(network);
  const states: string[] = [];
  let saved = JSON.stringify(ctx);
  const persist = () => {
    states.push(ctx.group.attempt?.status ?? "none");
    saved = JSON.stringify(ctx);
  };
  const account = network.accounts.get(shops.C.publicKey())!;
  account.balances[1].balance = "1.0000000";
  await assert.rejects(() => service.begin(ctx, persist), /insufficient/);
  account.balances[1].balance = "100000.0000000";
  await service.begin(ctx, persist);
  const old = ctx.group.attempt!;
  await assert.rejects(
    () => service.submit(ctx, keys, old.id, persist),
    /Every paying shop/,
  );
  const oldSignature = verifyPayment(
    ctx.id,
    ctx.proposal,
    old,
  ).getKeypairSignature(shops.A);
  service.sign(ctx, "A", old.id, oldSignature, persist);
  service.decline(ctx, "C", old.id, persist);
  assert.equal(ctx.group.attempt?.status, "declined");
  assert.equal(network.submitCalls, 0);
  await assert.rejects(() => service.submit(ctx, keys, old.id, persist));
  archiveAttempt(ctx.group);
  await service.begin(ctx, persist);
  const a = ctx.group.attempt!;
  assert.notEqual(a.hash, old.hash);
  assert.throws(() => service.sign(ctx, "A", a.id, oldSignature, persist));
  for (const id of ["A", "B", "C"])
    service.sign(
      ctx,
      id,
      a.id,
      verifyPayment(ctx.id, ctx.proposal, a).getKeypairSignature(shops[id]),
      persist,
    );
  await service.submit(ctx, keys, a.id, persist);
  assert.equal(a.status, "uncertain");
  assert.ok(states.includes("submitted"));
  assert.equal(network.submitCalls, 1);
  const restarted = JSON.parse(saved) as typeof ctx;
  const recovered = new PaymentService(network);
  await recovered.check(restarted, () => {});
  assert.equal(restarted.group.attempt!.status, "confirmed");
  assert.equal(restarted.group.attempt!.receipt?.totalCents, 4065000);
  const confirmed = restarted.group.attempt!;
  validateSavedAttempt(restarted.id, restarted.proposal, confirmed);
  assert.throws(() =>
    validateSavedAttempt(restarted.id, restarted.proposal, {
      ...confirmed,
      receipt: { ...confirmed.receipt!, totalCents: 1 },
    }),
  );
  assert.throws(() =>
    validateSavedAttempt(restarted.id, restarted.proposal, {
      ...confirmed,
      signedXdr: undefined,
    }),
  );
  assert.throws(() =>
    validateSavedAttempt(restarted.id, restarted.proposal, {
      ...confirmed,
      status: "collecting",
    }),
  );
  await recovered.submit(restarted, keys, a.id, () => {});
  assert.equal(network.submitCalls, 1);
  assert.throws(() => archiveAttempt(restarted.group));
});
test("expiry needs network proof; missing transaction alone remains unresolved", async () => {
  const { ctx } = fixture(),
    network = new FakeNetwork(ctx.group),
    service = new PaymentService(network);
  ctx.group.attempt = attemptFor(ctx, "expiry", true);
  ctx.group.attempt.status = "submitted";
  await service.check(ctx, () => {});
  assert.equal(ctx.group.attempt.status, "uncertain");
  network.expireProof = true;
  await service.check(ctx, () => {});
  assert.equal(ctx.group.attempt.status, "expired");
});

test("wrong network, reset, exhausted receiving line and fee reserve fail before signing", async () => {
  const wrong = new StellarTestnet(async () =>
    Response.json({ network_passphrase: "unknown" }),
  );
  await assert.rejects(() => wrong.identify(), /Unexpected network/);
  const { ctx } = fixture(),
    network = new FakeNetwork(ctx.group),
    service = new PaymentService(network);
  const begin = () =>
    service.begin(ctx, () => assert.fail("must not create an attempt"));
  network.accounts.get(ctx.group.coordinator)!.balances[0].balance =
    "0.0000000";
  await assert.rejects(begin, /reserve/);
  network.accounts.get(ctx.group.coordinator)!.balances[0].balance =
    "100.0000000";
  network.accounts.get(ctx.group.receiver)!.balances[1].limit = "1.0000000";
  await assert.rejects(begin, /cannot receive/);
  network.accounts.delete(ctx.group.receiver);
  await assert.rejects(begin, /reset/);
  assert.ok(!ctx.group.attempt);
  assert.equal(network.submitCalls, 0);
});

test("a transient lookup can recover once, but submissions are never automatically repeated", async () => {
  let reads = 0;
  const network = new StellarTestnet(async () => {
    if (!reads++) throw Error("connection reset");
    return new Response(null, { status: 404 });
  });
  assert.equal(await network.lookup("a".repeat(64)), null);
  assert.equal(reads, 2);
  let writes = 0;
  const blocked = new StellarTestnet(async () => {
    writes++;
    throw Error("connection reset");
  });
  const { ctx, shops } = fixture();
  const now = Math.floor(Date.now() / 1000);
  const setup = trustTransaction(shops.A.publicKey(), ctx.group.issuer, {
    sequence: "101",
    minTime: now - 5,
    maxTime: now + 180,
  });
  setup.sign(shops.A);
  await assert.rejects(() => blocked.submit(setup.toXdr()));
  assert.equal(writes, 1);
});
