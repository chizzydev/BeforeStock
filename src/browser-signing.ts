import { StrKey } from "@stellar/stellar-sdk/base";
import {
  verifyPayment,
  snapshotDigest,
  snapshotFor,
  verifyTrust,
  walletProof,
  type CommercialProposal,
  type PaymentAttempt,
  type Ticket,
} from "./payment.ts";
type LocalWallet = { address: string; privateKey: CryptoKey };
async function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("beforestock-disposable-test-keys", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("keys");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(Error("This browser cannot store test signing keys."));
  });
}
async function readWallet(
  orderId: string,
  shopId: string,
): Promise<LocalWallet | undefined> {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const req = db
        .transaction("keys", "readonly")
        .objectStore("keys")
        .get(orderId + "/" + shopId);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () =>
        reject(Error("Could not read this browser's test key."));
    });
  } finally {
    db.close();
  }
}
async function createWallet(
  orderId: string,
  shopId: string,
): Promise<LocalWallet> {
  const current = await readWallet(orderId, shopId);
  if (current) return current;
  const pair = (await crypto.subtle.generateKey("Ed25519", false, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const address = StrKey.encodeEd25519PublicKey(
    new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)),
  );
  const wallet = { address, privateKey: pair.privateKey };
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("keys", "readwrite");
      tx.objectStore("keys").add(wallet, orderId + "/" + shopId);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(Error("Could not save the non-exportable test key."));
    });
  } catch (error) {
    const existing = await readWallet(orderId, shopId);
    if (existing) return existing;
    throw error;
  } finally {
    db.close();
  }
  return wallet;
}
async function sign(wallet: LocalWallet, bytes: Uint8Array): Promise<string> {
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      "Ed25519",
      wallet.privateKey,
      new Uint8Array(bytes),
    ),
  );
  return btoa(String.fromCharCode(...signature));
}
async function requiredWallet(
  orderId: string,
  shopId: string,
  address: string,
): Promise<LocalWallet> {
  const wallet = await readWallet(orderId, shopId);
  if (!wallet || wallet.address !== address)
    throw Error(
      "This shop's test key is missing from this browser. Return to its original browser or ask the lead buyer to start a fresh testnet copy. The old purchase stays intact.",
    );
  return wallet;
}
export async function registerWallet(
  orderId: string,
  shopId: string,
  registered?: string,
) {
  const wallet = registered
    ? await requiredWallet(orderId, shopId, registered)
    : await createWallet(orderId, shopId);
  return {
    address: wallet.address,
    proof: await sign(wallet, walletProof(orderId, shopId, wallet.address)),
  };
}
export async function signTrust(
  orderId: string,
  shopId: string,
  address: string,
  issuer: string,
  t: Ticket,
  fundingCents = 0,
) {
  const wallet = await requiredWallet(orderId, shopId, address);
  const tx = verifyTrust(address, issuer, t, fundingCents);
  return sign(wallet, tx.hash());
}
function agreementRef(id: string, shop: string, proposal: CommercialProposal) {
  return "bs-reviewed:" + id + ":" + shop + ":" + proposal.version;
}
export async function rememberReview(
  id: string,
  shop: string,
  proposal: CommercialProposal,
) {
  await requiredWallet(id, shop, proposal.binding!.accounts[shop]);
  localStorage.setItem(
    agreementRef(id, shop, proposal),
    snapshotDigest(snapshotFor(id, proposal, "review")),
  );
}
export async function signPurchase(
  orderId: string,
  shopId: string,
  proposal: CommercialProposal,
  attempt: PaymentAttempt,
) {
  const address = proposal.binding?.accounts[shopId];
  if (
    !address ||
    !proposal.plan.allocations.some((a) => a.id === shopId && a.total > 0)
  )
    throw Error("This shop has no payment to sign.");
  const wallet = await requiredWallet(orderId, shopId, address);
  if (
    localStorage.getItem(agreementRef(orderId, shopId, proposal)) !==
    snapshotDigest(snapshotFor(orderId, proposal, "review"))
  )
    throw Error(
      "This purchase differs from the one reviewed in this browser. Ask the lead to cancel collection and reopen for fresh agreement.",
    );
  const tx = verifyPayment(orderId, proposal, attempt);
  return sign(wallet, tx.hash());
}
export async function hasWallet(
  orderId: string,
  shopId: string,
  address: string,
) {
  return (await readWallet(orderId, shopId))?.address === address;
}
