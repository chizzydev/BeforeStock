import {
  Account,
  Asset,
  Keypair,
  Memo,
  Networks,
  Operation,
  StrKey,
  Transaction,
  TransactionBuilder,
  hash,
} from "@stellar/stellar-sdk/base";
import type { Quote, Offer, Plan } from "./domain.ts";

export const TESTNET = "Test SDF Network ; September 2015";
export const ASSET = "BSUSD";
export const FEE = 1000; // stroops per operation; capped, paid by the coordinator
export const TRUST_LIMIT = "1000000";
export const RECEIVER_LIMIT = "6000000";
export const WINDOW = 300;
if (Networks.TESTNET !== TESTNET)
  throw Error("Unexpected Stellar test network.");

export type Binding = {
  network: typeof TESTNET;
  asset: typeof ASSET;
  issuer: string;
  receiver: string;
  coordinator: string;
  accounts: Record<string, string>;
};
export type CommercialProposal = {
  quote: Quote;
  offers: Offer[];
  plan: Plan;
  revision: number;
  version: number;
  created: string;
  binding?: Binding;
};
export type Snapshot = {
  orderRef: string;
  version: number;
  revision: number;
  created: string;
  quote: Quote;
  offers: Offer[];
  plan: Plan;
  binding: Binding;
  nonce: string;
};
export type Timing = { sequence: string; minTime: number; maxTime: number };
export type Ticket = Timing & { xdr: string; hash: string };
export type PaymentAttempt = Ticket & {
  id: string;
  nonce: string;
  digest: string;
  snapshot: Snapshot;
  status:
    | "collecting"
    | "declined"
    | "submitted"
    | "uncertain"
    | "confirmed"
    | "failed"
    | "expired";
  signatures: Record<string, string>;
  signedXdr?: string;
  before: Record<string, string>;
  after?: Record<string, string>;
  receipt?: {
    hash: string;
    ledger: number;
    closedAt: string;
    fee: string;
    totalCents: number;
    payments: {
      source: string;
      destination: string;
      amount: string;
      asset: string;
      issuer: string;
    }[];
  };
  detail?: string;
};
export const hex = (b: Uint8Array) =>
  Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
export function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const object = value as Record<string, unknown>;
  return (
    "{" +
    Object.keys(object)
      .filter((k) => object[k] !== undefined)
      .sort()
      .map((k) => JSON.stringify(k) + ":" + canonical(object[k]))
      .join(",") +
    "}"
  );
}
export function centsToAsset(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0)
    throw Error("Invalid merchandise amount.");
  return (
    (BigInt(cents) / 100n).toString() +
    "." +
    (BigInt(cents) % 100n).toString().padStart(2, "0") +
    "00000"
  );
}
export function stroops(amount: string): bigint {
  if (!/^\d+(\.\d{1,7})?$/.test(amount))
    throw Error("Invalid test asset amount.");
  const [whole, fraction = ""] = amount.split(".");
  return BigInt(whole) * 10000000n + BigInt(fraction.padEnd(7, "0"));
}
export function validAddress(address: unknown): address is string {
  return typeof address === "string" && StrKey.isValidEd25519PublicKey(address);
}
export function snapshotFor(
  id: string,
  p: CommercialProposal,
  nonce: string,
): Snapshot {
  if (!p.binding) throw Error("Prepare the test group before agreeing.");
  return {
    orderRef: id,
    version: p.version,
    revision: p.revision,
    created: p.created,
    quote: p.quote,
    offers: [...p.offers].sort((a, b) => a.id.localeCompare(b.id)),
    plan: p.plan,
    binding: p.binding,
    nonce,
  };
}
export function snapshotDigest(snapshot: Snapshot): string {
  return hex(hash(canonical(snapshot)));
}
export function validateBinding(
  binding: Binding,
  proposal: CommercialProposal,
) {
  if (binding.network !== TESTNET || binding.asset !== ASSET)
    throw Error("Unexpected test network or asset.");
  const addresses = [
    binding.issuer,
    binding.receiver,
    binding.coordinator,
    ...Object.values(binding.accounts),
  ];
  if (
    addresses.some((a) => !validAddress(a)) ||
    new Set(addresses).size !== addresses.length
  )
    throw Error("The test accounts must be separate.");
  if (
    Object.keys(binding.accounts).length !== proposal.offers.length ||
    proposal.offers.some((o) => !binding.accounts[o.id])
  )
    throw Error("Every shop needs its own test account.");
  if (
    proposal.plan.allocations.reduce((n, a) => n + a.total, 0) !==
    proposal.plan.total
  )
    throw Error("Purchase shares do not reconcile.");
}
function validateTiming(timing: Timing, closing?: string) {
  if (
    !/^\d+$/.test(timing.sequence) ||
    BigInt(timing.sequence) < 1n ||
    !Number.isSafeInteger(timing.minTime) ||
    !Number.isSafeInteger(timing.maxTime) ||
    timing.maxTime <= timing.minTime ||
    timing.maxTime - timing.minTime > WINDOW + 10 ||
    (closing && timing.maxTime > Math.floor(Date.parse(closing) / 1000))
  )
    throw Error("Invalid payment sequence or signing window.");
}
export function paymentTransaction(
  snapshot: Snapshot,
  timing: Timing,
): Transaction {
  validateBinding(snapshot.binding, { ...snapshot, binding: snapshot.binding });
  validateTiming(timing, snapshot.quote.expires);
  const { binding, plan } = snapshot;
  const builder = new TransactionBuilder(
    new Account(binding.coordinator, (BigInt(timing.sequence) - 1n).toString()),
    { fee: String(FEE), networkPassphrase: TESTNET },
  )
    .setTimebounds(timing.minTime, timing.maxTime)
    .addMemo(Memo.hash(snapshotDigest(snapshot)));
  const asset = new Asset(ASSET, binding.issuer);
  for (const a of [...plan.allocations].sort((a, b) =>
    a.id.localeCompare(b.id),
  )) {
    if (
      !Number.isSafeInteger(a.total) ||
      a.total < 0 ||
      !binding.accounts[a.id]
    )
      throw Error("Invalid payment share.");
    if (a.total > 0)
      builder.addOperation(
        Operation.payment({
          source: binding.accounts[a.id],
          destination: binding.receiver,
          asset,
          amount: centsToAsset(a.total),
        }),
      );
  }
  if (plan.total <= 0) throw Error("There is no amount to settle.");
  return builder.build();
}
export function ticket(tx: Transaction): Ticket {
  if (!tx.timeBounds) throw Error("A signing deadline is required.");
  return {
    xdr: tx.toXdr(),
    hash: hex(tx.hash()),
    sequence: tx.sequence,
    minTime: Number(tx.timeBounds.minTime),
    maxTime: Number(tx.timeBounds.maxTime),
  };
}
export function verifyPayment(
  orderId: string,
  proposal: CommercialProposal,
  attempt: Pick<
    PaymentAttempt,
    | "nonce"
    | "digest"
    | "snapshot"
    | "xdr"
    | "hash"
    | "sequence"
    | "minTime"
    | "maxTime"
  >,
  requireCurrent = true,
): Transaction {
  const snapshot = snapshotFor(orderId, proposal, attempt.nonce);
  if (
    canonical(snapshot) !== canonical(attempt.snapshot) ||
    snapshotDigest(snapshot) !== attempt.digest
  )
    throw Error("This payment does not match the exact agreed purchase.");
  const expected = paymentTransaction(snapshot, attempt);
  const decoded = new Transaction(attempt.xdr, TESTNET);
  // Exact independent reconstruction checks the sequence, network hash, time bounds,
  // fee, memo, operation count, sources, asset, destinations, amounts and all preconditions.
  if (
    decoded.signatures.length ||
    decoded.toXdr() !== expected.toXdr() ||
    hex(decoded.hash()) !== attempt.hash
  )
    throw Error("Payment instructions differ from the agreed purchase.");
  const now = Math.floor(Date.now() / 1000);
  if (requireCurrent && (now >= attempt.maxTime || now < attempt.minTime - 15))
    throw Error(
      "The signing window has closed. Ask the lead buyer to check the payment.",
    );
  return decoded;
}
export function thresholdOperation(source: string) {
  return Operation.setOptions({
    source,
    masterWeight: 1,
    lowThreshold: 1,
    medThreshold: 1,
    highThreshold: 1,
  });
}
export function trustTransaction(
  address: string,
  issuer: string,
  timing: Timing,
  fundingCents = 0,
): Transaction {
  validateTiming(timing);
  if (
    !Number.isSafeInteger(fundingCents) ||
    fundingCents < 0 ||
    fundingCents > 100_000_000
  )
    throw Error("Invalid account funding limit.");
  if (!validAddress(address) || !validAddress(issuer) || address === issuer)
    throw Error("Invalid test account.");
  const builder = new TransactionBuilder(
    new Account(address, (BigInt(timing.sequence) - 1n).toString()),
    { fee: String(FEE), networkPassphrase: TESTNET },
  )
    .setTimebounds(timing.minTime, timing.maxTime)
    .addOperation(thresholdOperation(address))
    .addOperation(
      Operation.changeTrust({
        source: address,
        asset: new Asset(ASSET, issuer),
        limit: TRUST_LIMIT,
      }),
    );
  if (fundingCents)
    builder.addOperation(
      Operation.payment({
        source: issuer,
        destination: address,
        asset: new Asset(ASSET, issuer),
        amount: centsToAsset(fundingCents),
      }),
    );
  return builder.build();
}
export function verifyTrust(
  address: string,
  issuer: string,
  t: Ticket,
  fundingCents = 0,
): Transaction {
  const expected = trustTransaction(address, issuer, t, fundingCents);
  const actual = new Transaction(t.xdr, TESTNET);
  if (
    actual.signatures.length ||
    actual.toXdr() !== expected.toXdr() ||
    hex(actual.hash()) !== t.hash ||
    Math.floor(Date.now() / 1000) >= t.maxTime
  )
    throw Error("Test account setup instructions changed or expired.");
  return actual;
}
export function walletProof(
  orderId: string,
  shopId: string,
  address: string,
): Uint8Array {
  return hash(
    "BeforeStock/testnet/wallet/v1/" + orderId + "/" + shopId + "/" + address,
  );
}
export function verifySignature(
  address: string,
  bytes: Uint8Array,
  signature: unknown,
): string {
  if (
    !validAddress(address) ||
    typeof signature !== "string" ||
    !/^[A-Za-z0-9+/]{86}==$/.test(signature)
  )
    throw Error("Invalid shop signature.");
  const raw = Uint8Array.from(atob(signature), (c) => c.charCodeAt(0));
  if (raw.length !== 64 || !Keypair.fromPublicKey(address).verify(bytes, raw))
    throw Error("Signature does not authorize this exact test payment.");
  return signature;
}
export function payingIds(snapshot: Snapshot): string[] {
  return snapshot.plan.allocations
    .filter((a) => a.total > 0)
    .map((a) => a.id)
    .sort();
}
export function validateSavedAttempt(
  orderId: string,
  proposal: CommercialProposal,
  a: PaymentAttempt,
) {
  const tx = verifyPayment(orderId, proposal, a, false),
    ids = payingIds(a.snapshot),
    b = a.snapshot.binding;
  if (
    ![
      "collecting",
      "declined",
      "submitted",
      "uncertain",
      "confirmed",
      "failed",
      "expired",
    ].includes(a.status)
  )
    throw Error("Invalid saved payment state.");
  for (const [id, signature] of Object.entries(a.signatures)) {
    if (!ids.includes(id)) throw Error("Unexpected saved signer.");
    verifySignature(b.accounts[id], tx.hash(), signature);
  }
  if (a.signedXdr) {
    if (
      ["collecting", "declined"].includes(a.status) ||
      !ids.every((id) => a.signatures[id])
    )
      throw Error("Invalid saved payment envelope state.");
    const signed = new Transaction(a.signedXdr, TESTNET);
    const addresses = [...ids.map((id) => b.accounts[id]), b.coordinator];
    if (
      hex(signed.hash()) !== a.hash ||
      signed.signatures.length !== addresses.length ||
      addresses.some(
        (address) =>
          signed.signatures.filter((sig) =>
            Keypair.fromPublicKey(address).verify(
              tx.hash(),
              sig.signature.toXdrObject(),
            ),
          ).length !== 1,
      )
    )
      throw Error(
        "Saved signed envelope does not match the authorized payment.",
      );
  } else if (["submitted", "uncertain", "confirmed"].includes(a.status))
    throw Error("Saved payment envelope is missing.");
  if (a.status === "confirmed") {
    const receipt = a.receipt,
      expected = [...a.snapshot.plan.allocations]
        .filter((v) => v.total > 0)
        .sort((x, y) => x.id.localeCompare(y.id));
    if (
      !receipt ||
      receipt.hash !== a.hash ||
      receipt.totalCents !== proposal.plan.total ||
      !Number.isSafeInteger(receipt.ledger) ||
      receipt.ledger <= 0 ||
      !Number.isFinite(Date.parse(receipt.closedAt)) ||
      !/^\d+$/.test(receipt.fee) ||
      BigInt(receipt.fee) > BigInt(tx.fee) ||
      receipt.payments.length !== expected.length ||
      receipt.payments.some(
        (p, i) =>
          p.source !== b.accounts[expected[i].id] ||
          p.destination !== b.receiver ||
          p.asset !== ASSET ||
          p.issuer !== b.issuer ||
          stroops(p.amount) !== stroops(centsToAsset(expected[i].total)),
      )
    )
      throw Error("Saved confirmation does not match the exact purchase.");
  }
}
