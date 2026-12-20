import { Transaction, xdr } from "@stellar/stellar-sdk/base";
import {
  ASSET,
  TESTNET,
  hex,
  stroops,
  validAddress,
  type Ticket,
} from "./payment.ts";

const HORIZON = "https://horizon-testnet.stellar.org";
const FRIEND = "https://friendbot.stellar.org";
export type Balance = {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
  balance: string;
  limit?: string;
  buying_liabilities?: string;
  selling_liabilities?: string;
  is_authorized?: boolean;
};
export type LedgerAccount = {
  account_id: string;
  sequence: string;
  balances: Balance[];
  signers: { key: string; weight: number; type: string }[];
  thresholds: {
    low_threshold: number;
    med_threshold: number;
    high_threshold: number;
  };
  subentry_count: number;
  num_sponsoring: number;
  num_sponsored: number;
};
export type LedgerTransaction = {
  hash: string;
  successful: boolean;
  ledger: number;
  created_at: string;
  fee_charged: string;
  source_account: string;
  source_account_sequence: string;
  operation_count: number;
  envelope_xdr: string;
  result_xdr: string;
};
export type LedgerPayment = {
  type: string;
  transaction_hash: string;
  transaction_successful: boolean;
  from: string;
  to: string;
  amount: string;
  asset_code: string;
  asset_issuer: string;
};
export class StellarTestnet {
  private transport: typeof fetch;
  constructor(transport: typeof fetch = fetch) {
    this.transport = transport;
  }
  private async request<T>(
    path: string,
    init: RequestInit = {},
    missing = false,
    retryRead = true,
  ): Promise<T | null> {
    // One bounded retry for read-only transport failures. Never repeat a POST or faucet request here.
    const retry = async () => {
      await new Promise((resolve) => setTimeout(resolve, 900));
      return this.request<T>(path, init, missing, false);
    };
    const canRetry = retryRead && !init.method;
    let response: Response;
    try {
      response = await this.transport(HORIZON + path, {
        ...init,
        redirect: "error",
        signal: AbortSignal.timeout(init.method === "POST" ? 30000 : 15000),
      });
    } catch {
      if (canRetry) return retry();
      throw Error(
        "The Stellar test network could not be reached. Your saved order is safe. Check again shortly.",
      );
    }
    if (canRetry && [502, 503, 504].includes(response.status)) return retry();
    if (missing && response.status === 404) return null;
    if (!response.ok)
      throw Error(
        "Stellar testnet returned HTTP " +
          response.status +
          ". Check the saved attempt before trying again.",
      );
    try {
      return (await response.json()) as T;
    } catch {
      throw Error("Stellar testnet returned an unreadable response.");
    }
  }
  async identify() {
    const root = await this.request<{ network_passphrase: string }>("/");
    if (root?.network_passphrase !== TESTNET)
      throw Error("Unexpected network identity. Test payment is blocked.");
  }
  async account(address: string): Promise<LedgerAccount | null> {
    if (!validAddress(address)) throw Error("Invalid test account address.");
    const result = await this.request<LedgerAccount>(
      "/accounts/" + address,
      {},
      true,
    );
    if (result && result.account_id !== address)
      throw Error(
        "Testnet account response did not match the requested account.",
      );
    return result;
  }
  async requireAccount(address: string): Promise<LedgerAccount> {
    const value = await this.account(address);
    if (!value)
      throw Error(
        "A test account was not found. The test network may have reset. Start a fresh testnet copy if needed.",
      );
    return value;
  }
  async faucet(address: string) {
    if (!validAddress(address)) throw Error("Invalid test account.");
    try {
      const response = await this.transport(
        FRIEND + "?addr=" + encodeURIComponent(address),
        { redirect: "error", signal: AbortSignal.timeout(30000) },
      );
      if (!response.ok) throw Error("Faucet unavailable");
    } catch {
      throw Error(
        "Stellar testnet hasn’t confirmed funding yet. Resume setup to check the same account.",
      );
    }
  }
  async lookup(txHash: string): Promise<LedgerTransaction | null> {
    if (!/^[a-f0-9]{64}$/.test(txHash))
      throw Error("Invalid test transaction reference.");
    const result = await this.request<LedgerTransaction>(
      "/transactions/" + txHash,
      {},
      true,
    );
    if (result && result.hash !== txHash)
      throw Error("The testnet transaction reference did not match.");
    return result;
  }
  async payments(txHash: string): Promise<LedgerPayment[]> {
    if (!/^[a-f0-9]{64}$/.test(txHash))
      throw Error("Invalid test transaction reference.");
    const result = await this.request<{
      _embedded: { records: LedgerPayment[] };
    }>("/transactions/" + txHash + "/operations?order=asc&limit=100");
    return result?._embedded.records ?? [];
  }
  // The submission response is never the source of a confirmed receipt.
  async submit(xdr: string): Promise<void> {
    const tx = new Transaction(xdr, TESTNET);
    if (
      !tx.signatures.length ||
      !tx.timeBounds ||
      Number(tx.timeBounds.maxTime) <= Math.floor(Date.now() / 1000)
    )
      throw Error("The signed test transaction is missing or expired.");
    await this.request<unknown>("/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ tx: xdr }).toString(),
    });
  }
  async ledger() {
    const value = await this.request<{
      _embedded: {
        records: {
          sequence: number;
          closed_at: string;
          base_reserve_in_stroops: number;
          base_fee_in_stroops: number;
        }[];
      };
    }>("/ledgers?order=desc&limit=1");
    const ledger = value?._embedded.records[0];
    if (
      !ledger ||
      !Number.isSafeInteger(ledger.sequence) ||
      !Number.isFinite(Date.parse(ledger.closed_at))
    )
      throw Error("Could not verify the latest test ledger.");
    return ledger;
  }
  async expiredWithoutExecution(t: Ticket, source: string): Promise<boolean> {
    const ledger = await this.ledger();
    const account = await this.requireAccount(source);
    return (
      Date.parse(ledger.closed_at) > (t.maxTime + 10) * 1000 &&
      BigInt(account.sequence) === BigInt(t.sequence) - 1n
    );
  }
}
export function assetBalance(
  account: LedgerAccount,
  issuer: string,
): Balance | undefined {
  return account.balances.find(
    (b) => b.asset_code === ASSET && b.asset_issuer === issuer,
  );
}
export function balanceAmount(account: LedgerAccount, issuer: string): string {
  return assetBalance(account, issuer)?.balance ?? "0.0000000";
}
export function accountOwnsKey(account: LedgerAccount) {
  return (
    account.signers.length === 1 &&
    account.signers[0].key === account.account_id &&
    account.signers[0].weight === 1 &&
    Object.values(account.thresholds).every((v) => v === 1)
  );
}
export function spendableAsset(account: LedgerAccount, issuer: string): bigint {
  const line = assetBalance(account, issuer);
  if (!line || line.is_authorized === false) return 0n;
  return stroops(line.balance) - stroops(line.selling_liabilities ?? "0");
}
export function receivingCapacity(
  account: LedgerAccount,
  issuer: string,
): bigint {
  const line = assetBalance(account, issuer);
  if (!line?.limit || line.is_authorized === false) return 0n;
  return (
    stroops(line.limit) -
    stroops(line.balance) -
    stroops(line.buying_liabilities ?? "0")
  );
}
export function verifyLedgerEnvelope(record: LedgerTransaction, t: Ticket) {
  const actual = new Transaction(record.envelope_xdr, TESTNET);
  const expected = new Transaction(t.xdr, TESTNET);
  if (
    record.hash !== t.hash ||
    hex(actual.hash()) !== t.hash ||
    hex(expected.hash()) !== t.hash ||
    record.source_account !== expected.source ||
    record.source_account_sequence !== expected.sequence ||
    !Number.isSafeInteger(record.ledger) ||
    record.ledger <= 0 ||
    !Number.isFinite(Date.parse(record.created_at)) ||
    record.operation_count !== expected.operations.length
  )
    throw Error("The network record does not match the saved transaction.");
  const result = xdr.TransactionResult.fromXDR(record.result_xdr, "base64");
  if (
    (result.result.type === "txSuccess") !== record.successful ||
    result.feeCharged !== BigInt(record.fee_charged) ||
    result.feeCharged < 0n ||
    result.feeCharged > BigInt(expected.fee)
  )
    throw Error(
      "The Stellar result or fee does not match the reported transaction outcome.",
    );
}
