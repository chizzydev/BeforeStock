import {
  Account,
  Asset,
  Keypair,
  Operation,
  Transaction,
  TransactionBuilder,
} from "@stellar/stellar-sdk/base";
import { randomBytes } from "node:crypto";
import type { Offer } from "./domain.ts";
import {
  ASSET,
  TESTNET,
  FEE,
  WINDOW,
  RECEIVER_LIMIT,
  type Binding,
  type CommercialProposal,
  type PaymentAttempt,
  type Ticket,
  centsToAsset,
  payingIds,
  paymentTransaction,
  snapshotDigest,
  snapshotFor,
  stroops,
  thresholdOperation,
  ticket,
  trustTransaction,
  validAddress,
  verifyPayment,
  verifySignature,
  verifyTrust,
  walletProof,
} from "./payment.ts";
import {
  StellarTestnet,
  accountOwnsKey,
  assetBalance,
  balanceAmount,
  receivingCapacity,
  spendableAsset,
  verifyLedgerEnvelope,
  type LedgerAccount,
} from "./stellar.ts";

type SetupIntent = Ticket & {
  source: string;
  signedXdr: string;
  state: "pending" | "confirmed" | "failed" | "expired";
};
type Wallet = {
  address: string;
  ready: boolean;
  fundedCents: number;
  trust?: Ticket;
};
export type Group = {
  issuer: string;
  receiver: string;
  coordinator: string;
  ready: boolean;
  faucetRequests: number;
  lastFaucet?: number;
  wallets: Record<string, Wallet>;
  intents: Record<string, SetupIntent>;
  attempt?: PaymentAttempt;
  history: {
    id: string;
    hash: string;
    status: string;
    detail?: string;
    version: number;
  }[];
};
export type GroupKeys = {
  issuer: string;
  receiver: string;
  coordinator: string;
};
type Context = {
  id: string;
  offers: Offer[];
  proposal: CommercialProposal | null;
  group: Group;
};
type Persist = (change: string) => void;
const seconds = () => Math.floor(Date.now() / 1000);
function timing(sequence: string, closing?: string) {
  const minTime = seconds() - 5;
  const maxTime = Math.min(
    seconds() + WINDOW,
    closing ? Math.floor(Date.parse(closing) / 1000) : Infinity,
  );
  if (maxTime <= seconds() + 15)
    throw Error(
      "There is too little time left on the quote. Reopen it and choose a later closing time.",
    );
  return { sequence: (BigInt(sequence) + 1n).toString(), minTime, maxTime };
}
function formattedStroops(value: bigint) {
  return (
    (value / 10000000n).toString() +
    "." +
    (value % 10000000n).toString().padStart(7, "0")
  );
}
export function newGroup(): { group: Group; keys: GroupKeys } {
  const issuer = Keypair.random(),
    receiver = Keypair.random(),
    coordinator = Keypair.random();
  return {
    group: {
      issuer: issuer.publicKey(),
      receiver: receiver.publicKey(),
      coordinator: coordinator.publicKey(),
      ready: false,
      faucetRequests: 0,
      wallets: {},
      intents: {},
      history: [],
    },
    keys: {
      issuer: issuer.secret(),
      receiver: receiver.secret(),
      coordinator: coordinator.secret(),
    },
  };
}
export function publicGroup(group: Group | undefined, supplier = false) {
  if (!group) return undefined;
  const { intents: _, attempt, wallets, ...rest } = group;
  const sharedAttempt = attempt
    ? {
        id: attempt.id,
        status: attempt.status,
        hash: attempt.hash,
        nonce: attempt.nonce,
        digest: attempt.digest,
        snapshot: supplier ? undefined : attempt.snapshot,
        xdr: supplier ? undefined : attempt.xdr,
        sequence: attempt.sequence,
        minTime: attempt.minTime,
        maxTime: attempt.maxTime,
        signedIds: Object.keys(attempt.signatures),
        before: attempt.before,
        after: attempt.after,
        receipt: attempt.receipt,
        detail: attempt.detail,
      }
    : undefined;
  return {
    ...rest,
    wallets: supplier
      ? {}
      : Object.fromEntries(
          Object.entries(wallets).map(([id, w]) => [
            id,
            {
              address: w.address,
              ready: w.ready,
              fundedCents: w.fundedCents,
              trust: w.trust,
            },
          ]),
        ),
    attempt:
      supplier && sharedAttempt
        ? { ...sharedAttempt, before: undefined, after: undefined }
        : sharedAttempt,
  };
}
export function attemptLocks(group?: Group) {
  return (
    group?.attempt &&
    ["collecting", "submitted", "uncertain", "confirmed"].includes(
      group.attempt.status,
    )
  );
}
export function archiveAttempt(group: Group) {
  const attempt = group.attempt;
  if (!attempt) return;
  if (attemptLocks(group))
    throw Error("The payment must be resolved before editing this purchase.");
  group.history.push({
    id: attempt.id,
    hash: attempt.hash,
    status: attempt.status,
    detail: attempt.detail,
    version: attempt.snapshot.version,
  });
  delete group.attempt;
}
export function bindingFor(group: Group, offers: Offer[]): Binding {
  if (
    !group.ready ||
    offers.some(
      (o) =>
        !group.wallets[o.id]?.ready ||
        group.wallets[o.id].fundedCents < o.totalBudget,
    )
  )
    throw Error(
      "Prepare every shop's test account for its current budget before proposing this purchase.",
    );
  return {
    network: TESTNET,
    asset: ASSET,
    issuer: group.issuer,
    receiver: group.receiver,
    coordinator: group.coordinator,
    accounts: Object.fromEntries(
      offers.map((o) => [o.id, group.wallets[o.id].address]),
    ),
  };
}
function keyFrom(secret: string, expected: string) {
  try {
    const key = Keypair.fromSecret(secret);
    if (key.publicKey() !== expected) throw Error();
    return key;
  } catch {
    throw Error("Local test coordinator data needs repair.");
  }
}
export class PaymentService {
  readonly network: StellarTestnet;
  constructor(network = new StellarTestnet()) {
    this.network = network;
  }
  private async signedSetup(
    ctx: Context,
    key: string,
    create: () => Promise<Transaction>,
    persist: Persist,
  ) {
    const g = ctx.group;
    let intent: SetupIntent | undefined = g.intents[key];
    if (intent?.state === "confirmed") return;
    if (intent?.state === "failed" || intent?.state === "expired")
      intent = undefined;
    const fresh = !intent;
    if (!intent) {
      const tx = await create(),
        t = ticket(tx);
      intent = {
        ...t,
        source: tx.source,
        signedXdr: tx.toXdr(),
        state: "pending",
      };
      g.intents[key] = intent;
      persist("Setting up payment accounts.");
    }
    let record = fresh ? null : await this.network.lookup(intent.hash);
    if (!record) {
      if (seconds() >= intent.maxTime) {
        if (await this.network.expiredWithoutExecution(intent, intent.source)) {
          intent.state = "expired";
          persist("Test account preparation expired safely.");
          throw Error(
            "Account preparation expired. Choose Prepare again to resume.",
          );
        }
        throw Error(
          "The preparation outcome is still uncertain. Check again later.",
        );
      }
      try {
        await this.network.submit(intent.signedXdr);
      } catch {
        /* only a separate lookup can settle the outcome */
      }
      record = await this.network.lookup(intent.hash);
    }
    if (!record)
      throw Error(
        "Test account preparation is awaiting network confirmation. Choose Prepare again to check the same transaction.",
      );
    verifyLedgerEnvelope(record, intent);
    if (!record.successful) {
      intent.state = "failed";
      persist("Test account preparation failed on the network.");
      throw Error(
        "A test account preparation transaction failed. Choose Prepare again to retry safely.",
      );
    }
    intent.state = "confirmed";
    persist("Test account preparation confirmed.");
  }
  private async build(
    source: string,
    operations: Parameters<TransactionBuilder["addOperation"]>[0][],
    signers: Keypair[],
  ) {
    const account = await this.network.requireAccount(source),
      t = timing(account.sequence);
    const builder = new TransactionBuilder(
      new Account(source, account.sequence),
      { fee: String(FEE), networkPassphrase: TESTNET },
    ).setTimebounds(t.minTime, t.maxTime);
    for (const op of operations) builder.addOperation(op);
    const tx = builder.build();
    tx.sign(...signers);
    return tx;
  }
  async prepareGroup(ctx: Context, keys: GroupKeys, persist: Persist) {
    const g = ctx.group;
    await this.network.identify();
    const coordinator = keyFrom(keys.coordinator, g.coordinator),
      receiver = keyFrom(keys.receiver, g.receiver);
    let coordinatorAccount = await this.network.account(g.coordinator);
    if (!coordinatorAccount) {
      if (g.ready)
        throw Error(
          "The prepared test accounts are missing. Testnet may have reset. Start a fresh testnet copy.",
        );
      if (
        g.faucetRequests >= 3 ||
        (g.lastFaucet && Date.now() - g.lastFaucet < 30000)
      )
        throw Error(
          "The test faucet is cooling down or its retry limit was reached. Check again later, or start a fresh copy after a network reset.",
        );
      g.faucetRequests++;
      g.lastFaucet = Date.now();
      persist("Setting up network fees.");
      await this.network.faucet(g.coordinator);
      coordinatorAccount = await this.network.requireAccount(g.coordinator);
    }
    // A new group can create and configure the recipient in the same ledger.
    // Continue older, partly completed setups via their original intents below.
    if (
      !g.ready &&
      (Object.keys(g.intents).length === 0 || g.intents.bootstrap)
    ) {
      await this.signedSetup(
        ctx,
        "bootstrap",
        () =>
          this.build(
            g.coordinator,
            [
              thresholdOperation(g.coordinator),
              ...[g.issuer, g.receiver].map((destination) =>
                Operation.createAccount({ destination, startingBalance: "5" }),
              ),
              thresholdOperation(g.receiver),
              Operation.changeTrust({
                source: g.receiver,
                asset: new Asset(ASSET, g.issuer),
                limit: RECEIVER_LIMIT,
              }),
            ],
            [coordinator, receiver],
          ),
        persist,
      );
      const [payer, recipient] = await Promise.all(
        [g.coordinator, g.receiver, g.issuer].map((a) =>
          this.network.requireAccount(a),
        ),
      );
      if (
        !accountOwnsKey(payer) ||
        !accountOwnsKey(recipient) ||
        !assetBalance(recipient, g.issuer)
      )
        throw Error("Account setup needs another check. Resume preparation.");
      g.ready = true;
      persist("Supplier and fee accounts are ready.");
      return;
    }
    if (!accountOwnsKey(coordinatorAccount)) {
      await this.signedSetup(
        ctx,
        "coordinator-thresholds",
        () =>
          this.build(
            g.coordinator,
            [thresholdOperation(g.coordinator)],
            [coordinator],
          ),
        persist,
      );
      coordinatorAccount = await this.network.requireAccount(g.coordinator);
      if (!accountOwnsKey(coordinatorAccount))
        throw Error("Test fee account authorization is not ready.");
    }
    const needed: string[] = [];
    for (const address of [g.issuer, g.receiver])
      if (!(await this.network.account(address))) needed.push(address);
    if (needed.length && g.ready)
      throw Error("The test network reset. Start a fresh testnet copy.");
    if (needed.length)
      await this.signedSetup(
        ctx,
        "infrastructure",
        () =>
          this.build(
            g.coordinator,
            needed.map((destination) =>
              Operation.createAccount({ destination, startingBalance: "5" }),
            ),
            [coordinator],
          ),
        persist,
      );
    await this.network.requireAccount(g.issuer);
    const receiverAccount = await this.network.requireAccount(g.receiver);
    if (
      !assetBalance(receiverAccount, g.issuer) ||
      !accountOwnsKey(receiverAccount)
    ) {
      await this.signedSetup(
        ctx,
        "receiver-trust",
        () =>
          this.build(
            g.receiver,
            [
              thresholdOperation(g.receiver),
              Operation.changeTrust({
                source: g.receiver,
                asset: new Asset(ASSET, g.issuer),
                limit: RECEIVER_LIMIT,
              }),
            ],
            [receiver],
          ),
        persist,
      );
    }
    const ready = await this.network.requireAccount(g.receiver);
    if (!assetBalance(ready, g.issuer) || !accountOwnsKey(ready))
      throw Error("The supplier test account could not be verified.");
    g.ready = true;
    persist("Supplier and test fee accounts are ready.");
  }
  async register(
    ctx: Context,
    shopId: string,
    address: unknown,
    proof: unknown,
    claim: (address: string) => void,
    persist: Persist,
  ) {
    const g = ctx.group;
    if (
      !g.ready ||
      !ctx.offers.some((o) => o.id === shopId) ||
      !validAddress(address)
    )
      throw Error("The lead buyer must prepare the test group first.");
    verifySignature(address, walletProof(ctx.id, shopId, address), proof);
    const existing = g.wallets[shopId];
    if (existing && existing.address !== address)
      throw Error(
        "This shop already has a test key. Use its original browser or start a fresh testnet copy.",
      );
    if (existing) return;
    if (
      [
        g.coordinator,
        g.issuer,
        g.receiver,
        ...Object.values(g.wallets).map((w) => w.address),
      ].includes(address)
    )
      throw Error("Each shop must use its own disposable test account.");
    await this.network.identify();
    if (await this.network.account(address))
      throw Error(
        "Use a fresh BeforeStock test key, not an existing Stellar account.",
      );
    claim(address);
    g.wallets[shopId] = { address, ready: false, fundedCents: 0 };
    persist("Shop test key registered.");
  }
  async prepareShop(
    ctx: Context,
    shopId: string,
    keys: GroupKeys,
    persist: Persist,
    signature?: unknown,
  ) {
    const g = ctx.group,
      w = g.wallets[shopId],
      offer = ctx.offers.find((s) => s.id === shopId);
    if (!g.ready || !w || !offer)
      throw Error("Create this shop's test key first.");
    await this.network.identify();
    const coordinator = keyFrom(keys.coordinator, g.coordinator);
    const issuer = keyFrom(keys.issuer, g.issuer);
    const existingAccount = await this.network.account(w.address);
    if (!existingAccount) {
      if (w.ready)
        throw Error(
          "This test account is missing. Start a fresh testnet copy.",
        );
      await this.signedSetup(
        ctx,
        "native-" + shopId,
        () =>
          this.build(
            g.coordinator,
            [
              Operation.createAccount({
                destination: w.address,
                startingBalance: "5",
              }),
            ],
            [coordinator],
          ),
        persist,
      );
    }
    let account =
      existingAccount ?? (await this.network.requireAccount(w.address));
    if (!assetBalance(account, g.issuer) || !accountOwnsKey(account)) {
      const old = g.intents["trust-" + shopId];
      if (old?.state === "pending") {
        await this.signedSetup(
          ctx,
          "trust-" + shopId,
          async () => {
            throw Error("No signed trust setup found.");
          },
          persist,
        );
      } else if (signature !== undefined) {
        if (!w.trust) throw Error("Prepare the test account first.");
        const tx = verifyTrust(w.address, g.issuer, w.trust, offer.totalBudget);
        tx.addSignature(
          w.address,
          verifySignature(w.address, tx.hash(), signature),
        );
        if (offer.totalBudget) tx.sign(issuer);
        await this.signedSetup(ctx, "trust-" + shopId, async () => tx, persist);
      } else {
        w.trust = ticket(
          trustTransaction(
            w.address,
            g.issuer,
            timing(account.sequence),
            offer.totalBudget,
          ),
        );
        persist("Authorize your account to receive its order budget.");
        return;
      }
      account = await this.network.requireAccount(w.address);
    }
    if (!assetBalance(account, g.issuer) || !accountOwnsKey(account))
      throw Error("The shop's test account authorization was not confirmed.");
    const fundingKey = "fund-" + shopId + "-" + offer.totalBudget;
    // Reconcile an earlier issuance first, even when the budget changed.
    for (const [key, intent] of Object.entries(g.intents)) {
      if (
        key.startsWith("fund-" + shopId + "-") &&
        intent.state === "pending"
      ) {
        await this.signedSetup(
          ctx,
          key,
          async () => {
            throw Error("No saved test funding transaction.");
          },
          persist,
        );
        account = await this.network.requireAccount(w.address);
      }
    }
    const target = stroops(centsToAsset(offer.totalBudget));
    const current = spendableAsset(account, g.issuer);
    if (target > current && offer.totalBudget > w.fundedCents) {
      const amount = formattedStroops(target - current);
      await this.signedSetup(
        ctx,
        fundingKey,
        () =>
          this.build(
            g.issuer,
            [
              Operation.payment({
                source: g.issuer,
                destination: w.address,
                asset: new Asset(ASSET, g.issuer),
                amount,
              }),
            ],
            [issuer],
          ),
        persist,
      );
      w.fundedCents = offer.totalBudget;
      account = await this.network.requireAccount(w.address);
    }
    if (spendableAsset(account, g.issuer) < target)
      throw Error(
        "The shop has an insufficient BSUSD balance. Start a fresh testnet copy or reduce its proposed share.",
      );
    w.ready = true;
    w.fundedCents = Math.max(w.fundedCents, offer.totalBudget);
    delete w.trust;
    persist("Shop account ready.");
  }
  private async inspectBalances(snapshot: ReturnType<typeof snapshotFor>) {
    const b = snapshot.binding,
      observations: Record<string, string> = {};
    const [coordinator, ledger, receiver, shops] = await Promise.all([
      this.network.requireAccount(b.coordinator),
      this.network.ledger(),
      this.network.requireAccount(b.receiver),
      Promise.all(
        snapshot.plan.allocations.map((a) =>
          this.network.requireAccount(b.accounts[a.id]),
        ),
      ),
    ]);
    if (!accountOwnsKey(coordinator))
      throw Error(
        "The test fee account is no longer controlled by its single expected key.",
      );

    const fee = BigInt(FEE * payingIds(snapshot).length);
    const reserve =
      BigInt(ledger.base_reserve_in_stroops) *
      BigInt(
        2 +
          coordinator.subentry_count +
          coordinator.num_sponsoring -
          coordinator.num_sponsored,
      );
    const native = coordinator.balances.find((x) => x.asset_type === "native");
    if (
      !native ||
      stroops(native.balance) -
        stroops(native.selling_liabilities ?? "0") -
        reserve <
        fee ||
      ledger.base_fee_in_stroops > FEE
    )
      throw Error(
        "Test fees or native reserve are insufficient. Retry later or start a fresh testnet copy.",
      );

    if (
      receivingCapacity(receiver, b.issuer) <
      stroops(centsToAsset(snapshot.plan.total))
    )
      throw Error("The supplier cannot receive the full test payment.");
    observations[b.receiver] = balanceAmount(receiver, b.issuer);
    for (const [index, allocation] of snapshot.plan.allocations.entries()) {
      const account = shops[index];
      if (
        !accountOwnsKey(account) ||
        spendableAsset(account, b.issuer) <
          stroops(centsToAsset(allocation.total))
      )
        throw Error(
          allocation.name +
            " has an insufficient BSUSD balance or its signer configuration changed.",
        );
      observations[account.account_id] = balanceAmount(account, b.issuer);
    }
    return { coordinator, observations };
  }
  async begin(ctx: Context, persist: Persist) {
    if (!ctx.proposal) throw Error("Propose and agree to the purchase first.");
    if (ctx.group.attempt)
      throw Error("Resolve or reopen the previous signing attempt first.");
    if (ctx.group.history.length >= 12)
      throw Error(
        "This test group has reached its signing attempt limit. Start a fresh testnet copy.",
      );
    await this.network.identify();
    const nonce = randomBytes(32).toString("hex"),
      snapshot = snapshotFor(ctx.id, ctx.proposal, nonce);
    const { coordinator, observations } = await this.inspectBalances(snapshot);
    const tx = paymentTransaction(
      snapshot,
      timing(coordinator.sequence, ctx.proposal.quote.expires),
    );
    ctx.group.attempt = {
      ...ticket(tx),
      id: randomBytes(16).toString("hex"),
      nonce,
      digest: snapshotDigest(snapshot),
      snapshot,
      status: "collecting",
      signatures: {},
      before: observations,
    };
    persist("Each shop can now sign its share.");
  }
  sign(
    ctx: Context,
    shopId: string,
    attemptId: string,
    signature: unknown,
    persist: Persist,
  ) {
    const a = ctx.group.attempt;
    if (
      !a ||
      a.id !== attemptId ||
      a.status !== "collecting" ||
      !ctx.proposal ||
      !payingIds(a.snapshot).includes(shopId)
    )
      throw Error("This signing request is no longer available.");
    const tx = verifyPayment(ctx.id, ctx.proposal, a);
    const address = a.snapshot.binding.accounts[shopId];
    a.signatures[shopId] = verifySignature(address, tx.hash(), signature);
    persist("A shop signed its share.");
  }
  decline(
    ctx: Context,
    shopId: string | null,
    attemptId: string,
    persist: Persist,
  ) {
    const a = ctx.group.attempt;
    if (
      !a ||
      a.id !== attemptId ||
      a.status !== "collecting" ||
      a.signedXdr ||
      (shopId && !payingIds(a.snapshot).includes(shopId))
    )
      throw Error(
        "This payment cannot be cancelled while its outcome is unresolved.",
      );
    a.status = "declined";
    a.detail = shopId
      ? "A shop declined. The group payment was stopped before submission."
      : "The lead buyer cancelled the payment before submission.";
    persist(a.detail);
  }
  async submit(
    ctx: Context,
    keys: GroupKeys,
    attemptId: string,
    persist: Persist,
  ) {
    let a = ctx.group.attempt;
    if (!a || a.id !== attemptId || !ctx.proposal)
      throw Error("This payment is no longer available.");
    if (
      a.status === "confirmed" ||
      a.status === "failed" ||
      a.status === "expired"
    )
      return;
    if (a.status === "submitted" || a.status === "uncertain") {
      await this.check(ctx, persist);
      a = ctx.group.attempt!;
      if (a.status !== "submitted" && a.status !== "uncertain") return;
      if (seconds() >= a.maxTime)
        throw Error(
          "The signing window closed. Check the same payment until its outcome is known.",
        );
    } else {
      if (
        a.status !== "collecting" ||
        !payingIds(a.snapshot).every((id) => a!.signatures[id])
      )
        throw Error("Every paying shop must sign before submitting.");
      await this.network.identify();
      const tx = verifyPayment(ctx.id, ctx.proposal, a);
      const { coordinator, observations } = await this.inspectBalances(
        a.snapshot,
      );
      if (BigInt(coordinator.sequence) + 1n !== BigInt(a.sequence))
        throw Error(
          "The fee account sequence changed. Cancel collection and prepare a new purchase.",
        );
      // Revalidate after the network read, then sign and persist the exact envelope before submitting.
      verifyPayment(ctx.id, ctx.proposal, a);
      for (const id of payingIds(a.snapshot))
        tx.addSignature(
          a.snapshot.binding.accounts[id],
          verifySignature(
            a.snapshot.binding.accounts[id],
            tx.hash(),
            a.signatures[id],
          ),
        );
      tx.sign(keyFrom(keys.coordinator, a.snapshot.binding.coordinator));
      a.before = observations;
      a.signedXdr = tx.toXdr();
      a.status = "submitted";
      a.detail =
        "The exact signed payment is recorded. Check the network for its outcome.";
      persist("Joint payment saved before submission.");
    }
    if (!a.signedXdr)
      throw Error(
        "Saved payment envelope is missing. Check its network reference first.",
      );
    await this.network.identify();
    try {
      await this.network.submit(a.signedXdr);
      a.detail =
        "The network accepted the submission. Check the independent ledger result.";
      a.status = "submitted";
    } catch {
      a.detail =
        "The submission response was unavailable or rejected. Check this same payment before attempting another.";
      a.status = "uncertain";
    }
    persist(a.detail);
  }
  async check(ctx: Context, persist: Persist) {
    const a = ctx.group.attempt;
    if (!a || !ctx.proposal) throw Error("There is no payment to check.");
    if (["confirmed", "failed", "expired", "declined"].includes(a.status))
      return;
    if (a.status === "collecting" && seconds() < a.maxTime) return;
    await this.network.identify();
    verifyPayment(ctx.id, ctx.proposal, a, false);
    const result = await this.network.lookup(a.hash);
    if (!result) {
      if (
        seconds() >= a.maxTime &&
        (await this.network.expiredWithoutExecution(
          a,
          a.snapshot.binding.coordinator,
        ))
      ) {
        a.status = "expired";
        a.detail =
          "The signing window closed. The latest test ledger and unchanged fee-account sequence confirm this payment did not execute.";
        persist(a.detail);
        return;
      }
      if (a.status !== "collecting") {
        a.status = "uncertain";
        a.detail = "No ledger result yet. Do not create a second payment.";
        persist(a.detail);
      }
      return;
    }
    verifyLedgerEnvelope(result, a);
    if (!result.successful) {
      a.status = "failed";
      a.detail =
        "The ledger recorded a failed transaction. No merchandise transfer succeeded; network fees may have been charged.";
      persist(a.detail);
      return;
    }
    if (
      !a.signedXdr ||
      new Transaction(result.envelope_xdr, TESTNET).toXdr() !==
        new Transaction(a.signedXdr, TESTNET).toXdr()
    )
      throw Error(
        "The independent network envelope did not match the saved signed payment. Payment remains unresolved.",
      );
    const operations = await this.network.payments(a.hash);
    const expected = [...a.snapshot.plan.allocations]
      .filter((x) => x.total > 0)
      .sort((x, y) => x.id.localeCompare(y.id));
    const b = a.snapshot.binding;
    if (
      operations.length !== expected.length ||
      operations.some(
        (op, i) =>
          op.type !== "payment" ||
          op.transaction_hash !== a.hash ||
          !op.transaction_successful ||
          op.from !== b.accounts[expected[i].id] ||
          op.to !== b.receiver ||
          op.asset_code !== ASSET ||
          op.asset_issuer !== b.issuer ||
          stroops(op.amount) !== stroops(centsToAsset(expected[i].total)),
      )
    )
      throw Error(
        "The independent network operations did not match the saved purchase. Payment remains unresolved.",
      );
    const actual = operations.reduce((n, op) => n + stroops(op.amount), 0n);
    if (actual !== stroops(centsToAsset(a.snapshot.plan.total)))
      throw Error("The network total does not match the purchase.");
    const after: Record<string, string> = {};
    for (const address of Object.keys(a.before)) {
      try {
        after[address] = balanceAmount(
          await this.network.requireAccount(address),
          b.issuer,
        );
      } catch {
        /* transaction result remains authoritative; balance observation can be missing */
      }
    }
    a.after = after;
    a.receipt = {
      hash: result.hash,
      ledger: result.ledger,
      closedAt: result.created_at,
      fee: String(result.fee_charged),
      totalCents: a.snapshot.plan.total,
      payments: operations.map((op) => ({
        source: op.from,
        destination: op.to,
        amount: op.amount,
        asset: op.asset_code,
        issuer: op.asset_issuer,
      })),
    };
    a.status = "confirmed";
    a.detail =
      "Independent Stellar testnet ledger result matches every payment and the supplier total.";
    persist(a.detail);
  }
}
