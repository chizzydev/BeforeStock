import {
  Keypair,
  Account,
  Asset,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk/base";
import {
  thresholdOperation,
  FEE,
  TESTNET,
  ASSET,
  RECEIVER_LIMIT,
  ticket,
  trustTransaction,
  verifySignature,
  walletProof,
  validAddress,
} from "../src/payment.ts";
import { verifyLedgerEnvelope } from "../src/stellar.ts";
import { requireThat } from "./store.mjs";
export function enroll(s, shop, { address, proof }) {
  const g = s.group;
  requireThat(validAddress(address) && !g.wallets[shop] && !s.boot);
  verifySignature(address, walletProof(s.id, shop, address), proof);
  requireThat(
    ![
      g.issuer,
      g.receiver,
      g.coordinator,
      ...Object.values(g.wallets).map((w) => w.address),
    ].includes(address),
  );
  g.wallets[shop] = { address, ready: false, fundedCents: 0 };
}
const now = () => Math.floor(Date.now() / 1000);
function timing(sequence) {
  return {
    sequence: String(BigInt(sequence) + 1n),
    minTime: now() - 5,
    maxTime: now() + 300,
  };
}
// A single reusable faucet identity pays only for fresh, proof-bound groups.
// Each group gets a separate transaction source so approvals never compete for sequence numbers.
export async function provision(db, network, s, save) {
  const g = s.group;
  requireThat(!g.ready && s.offers.every((o) => g.wallets[o.id]));
  await network.identify();
  let fund = db.get("reserve");
  if (!fund) {
    fund = { key: Keypair.random().secret() };
    db.save("reserve", fund, Number.MAX_SAFE_INTEGER);
  }
  const sponsor = Keypair.fromSecret(fund.key);
  if (!s.boot) {
    if (!s.reserved) {
      db.quota("groups", 16, 86400000);
      db.quota("prep:" + s.owner, 4, 86400000);
      db.quota("origin:" + s.bucket, 8, 86400000);
      s.reserved = true;
      save("Checking Stellar testnet");
    }
    let account = await network.account(sponsor.publicKey());
    if (!account) {
      db.quota("faucet", 1, 120000);
      db.quota("funding", 3, 86400000);
      save("Waiting for testnet fee funding");
      await network.faucet(sponsor.publicKey());
      account = await network.requireAccount(sponsor.publicKey());
    }
    const addresses = Object.values(g.wallets).map((w) => w.address);
    requireThat(
      (await Promise.all(addresses.map((a) => network.account(a)))).every(
        (a) => !a,
      ),
      "Use fresh shop accounts for this purchase.",
    );
    const builder = new TransactionBuilder(
      new Account(sponsor.publicKey(), account.sequence),
      { fee: String(FEE), networkPassphrase: TESTNET },
    ).setTimebounds(now() - 5, now() + 150);
    for (const destination of [
      g.coordinator,
      g.issuer,
      g.receiver,
      ...addresses,
    ])
      builder.addOperation(
        Operation.createAccount({ destination, startingBalance: "2" }),
      );
    builder
      .addOperation(thresholdOperation(g.coordinator))
      .addOperation(thresholdOperation(g.receiver))
      .addOperation(
        Operation.changeTrust({
          source: g.receiver,
          asset: new Asset(ASSET, g.issuer),
          limit: RECEIVER_LIMIT,
        }),
      );
    const tx = builder.build();
    tx.sign(
      sponsor,
      Keypair.fromSecret(s.keys.coordinator),
      Keypair.fromSecret(s.keys.receiver),
    );
    s.boot = ticket(tx);
    save("Creating separate shop and supplier accounts");
  }
  let record = await network.lookup(s.boot.hash);
  if (!record && now() < s.boot.maxTime) {
    try {
      await network.submit(s.boot.xdr);
    } catch {
      /* Only the recorded hash can establish the result. */
    }
    record = await network.lookup(s.boot.hash);
  }
  if (
    !record &&
    now() >= s.boot.maxTime &&
    (await network.expiredWithoutExecution(s.boot, sponsor.publicKey()))
  ) {
    delete s.boot;
    save("Setup expired. Resume to try again.");
  }
  requireThat(
    record,
    "Account setup is awaiting confirmation. Resume to check the saved transaction.",
  );
  verifyLedgerEnvelope(record, s.boot);
  if (!record.successful) {
    delete s.boot;
    save("Account creation failed.");
    requireThat(false, "Account creation failed. Resume to try again.");
  }
  await Promise.all(
    s.offers.map(async (o) => {
      const w = g.wallets[o.id];
      const a = await network.requireAccount(w.address);
      w.trust = ticket(
        trustTransaction(
          w.address,
          g.issuer,
          timing(a.sequence),
          o.totalBudget,
        ),
      );
    }),
  );
  g.ready = true;
  save("Accounts created. Each shop can now receive its test balance.");
}
