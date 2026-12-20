import { validateSavedAttempt } from "../src/payment.ts";
import {
  newGroup,
  PaymentService,
  archiveAttempt,
  publicGroup,
  bindingFor,
} from "../src/payment-service.ts";
import { solve, validateOffers, validateQuote } from "../src/domain.ts";

import { StellarTestnet } from "../src/stellar.ts";
import { enroll, provision } from "./provision.mjs";
import { token, digest, requireThat } from "./store.mjs";
const day = 86400000;
const locks = new Set();
let preparing = false;
const network = new StellarTestnet();
const payments = new PaymentService(network);
function create(db, user, bucket, b) {
  db.quota("all-create", 80, 3600000);
  db.quota("new:" + user, 8, 3600000);
  db.quota("new-ip:" + bucket, 18, 3600000);
  requireThat(
    db.size() < 500,
    "The purchase desk is full. Please try again later.",
  );
  const quote = validateQuote(b.quote);
  requireThat(
    Date.parse(quote.expires) > Date.now() + 60000,
    "Choose a later closing time.",
  );
  const offers = validateOffers(b.offers, !!quote.accent);
  requireThat(
    offers.length >= 1 &&
      new Set(offers.map((o) => o.name.toLowerCase())).size === offers.length,
  );
  const r = solve(quote, offers);
  const plan = [r.best, ...r.alternatives].find(
    (p) => p && JSON.stringify(p) === JSON.stringify(b.plan),
  );
  requireThat(
    plan?.total > 0,
    "These quantities no longer match the quote. Review the purchase again.",
  );
  const fresh = offers.map((o, i) => ({ ...o, id: "shop" + i }));
  // Keep the original stable allocation order when replacing client-selected IDs.
  const ids = offers.map((o) => o.id).sort();
  for (let i = 0; i < offers.length; i++)
    fresh[i].id = "shop" + ids.indexOf(offers[i].id);
  const results = solve(quote, fresh);
  const choice = [results.best, ...results.alternatives][
    [r.best, ...r.alternatives].indexOf(plan)
  ];
  requireThat(
    choice &&
      choice.total === plan.total &&
      offers.every(
        (o, i) =>
          choice.allocations.find((a) => a.id === fresh[i].id).total ===
          plan.allocations.find((a) => a.id === o.id).total,
      ),
  );
  const id = token();
  const s = {
    id,
    owner: user,
    bucket,
    solo: b.solo === true,
    quote,
    offers: fresh,
    plan: choice,
    until: Date.now() + day,
    version: 1,
    approved: [],
    members: {},
    invites: {},
    proposal: null,
    ...newGroup(),
  };
  db.save(id, s, s.until);
  return s;
}
function view(s, user, extra = {}) {
  const lead = s.owner === user;
  const own = s.offers
    .filter((o) => (s.solo ? lead : s.members[o.id] === user))
    .map((o) => o.id);
  requireThat(lead || own.length);
  return {
    id: s.id,
    lead,
    own,
    solo: s.solo,
    quote: s.quote,
    offers: s.offers,
    plan: s.plan,
    until: s.until,
    version: s.version,
    approved: s.approved,
    proposal: s.proposal,
    group: publicGroup(s.group),
    stage: s.stage,
    declined: s.declined,
    ...extra,
  };
}
export async function action(db, user, bucket, b) {
  const { op, id, shop } = b;
  if (op === "create") return view(create(db, user, bucket, b), user);
  requireThat(typeof id === "string" && /^[0-9a-f]{64}$/.test(id));
  const s = db.get(id);
  requireThat(
    s,
    "Purchase unavailable or expired. Check the original browser.",
  );
  const g = s.group,
    lead = s.owner === user;
  const exists = s.offers.some((o) => o.id === shop);
  const owns = exists && (s.solo ? lead : s.members[shop] === user);
  const member = Object.values(s.members).includes(user);
  if (
    op === "join" &&
    owns &&
    !s.solo &&
    g.wallets[shop]?.address === b.address
  )
    return view(s, user);
  if (op === "read") return view(s, user, { busy: locks.has(id) });
  requireThat(
    !locks.has(id) && locks.size < 5,
    "Preparation is already in progress. Refresh in a few seconds.",
  );
  requireThat(lead || member || op === "join");
  requireThat(
    b.version === s.version && s.until > Date.now(),
    "This purchase changed. Refresh before continuing.",
  );
  const a = g.attempt;
  if (a) validateSavedAttempt(id, s.proposal, a);
  if (a?.status === "confirmed") return view(s, user);
  const save = (stage) => {
    s.stage = stage;
    if (
      ["submitted", "uncertain", "confirmed"].includes(g.attempt?.status) &&
      !s.extended
    ) {
      s.extended = true;
      s.until = Date.now() + 7 * day;
    }
    db.save(id, s, s.until);
  };
  if (!["read", "check", "submit", "decline"].includes(op))
    requireThat(
      Date.parse(s.quote.expires) > Date.now(),
      "This quote closed. Start with a new quote.",
    );
  db.quota("group:" + id, 80, 60000);
  const preparation = ["prepare", "fund", "refreshTrust"].includes(op);
  if (preparation) {
    requireThat(
      process.env.PAUSE_SETUP !== "1",
      "New account preparation is paused. Planning and receipts remain available.",
    );
    db.quota("setup:" + id, 40, 3600000);
  }
  locks.add(id);
  try {
    switch (op) {
      case "invite": {
        requireThat(lead && !s.solo && exists && !s.members[shop] && !s.boot);
        const code = token();
        s.invites[shop] = { hash: digest(code), expires: Date.now() + 1800000 };
        save("Invitation ready");
        return view(s, user, { code });
      }
      case "join": {
        const inv = s.invites[shop];
        requireThat(
          exists &&
            !s.solo &&
            !lead &&
            !member &&
            inv?.expires > Date.now() &&
            inv.hash === digest(b.code),
          "This invitation has expired, was replaced or belongs in a different browser.",
        );
        enroll(s, shop, b);
        s.members[shop] = user;
        delete s.invites[shop];
        save("Shop joined");
        break;
      }
      case "prepare": {
        requireThat(
          lead && !g.ready && !preparing,
          "Account preparation is busy. Refresh and resume shortly.",
        );
        if (s.solo)
          for (const o of s.offers)
            if (!g.wallets[o.id]) enroll(s, o.id, b.wallets[o.id]);
        requireThat(
          s.offers.every((o) => g.wallets[o.id]),
          "Wait for each shop to join.",
        );
        preparing = true;
        try {
          save("Checking account details");
          await provision(db, network, s, save);
        } finally {
          preparing = false;
        }
        break;
      }
      case "refreshTrust":
      case "fund": {
        requireThat(g.ready && !s.proposal);
        const targets = s.offers.filter(
          (o) =>
            !g.wallets[o.id].ready &&
            (s.solo ? lead : s.members[o.id] === user),
        );
        requireThat(targets.length);
        const results = await Promise.allSettled(
          targets.map(async (o) => {
            const wallet = g.wallets[o.id];
            requireThat(
              await network.account(wallet.address),
              "Testnet accounts are missing. Check for a network reset.",
            );
            if (op === "fund")
              requireThat(typeof b.signatures?.[o.id] === "string");
            await payments.prepareShop(
              s,
              o.id,
              s.keys,
              save,
              op === "fund" ? b.signatures[o.id] : undefined,
            );
          }),
        );
        if (results.some((r) => r.status === "rejected"))
          requireThat(
            false,
            "Your test balance is not confirmed yet. Resume setup to check again.",
          );
        if (s.offers.every((o) => g.wallets[o.id].ready)) {
          s.proposal = {
            quote: s.quote,
            offers: s.offers,
            plan: s.plan,
            version: s.version,
            revision: 1,
            created: new Date().toISOString(),
            binding: bindingFor(g, s.offers),
          };
          save("Review the purchase");
        }
        break;
      }
      case "approve":
        requireThat(owns && s.proposal && !a && !s.declined);
        if (!s.approved.includes(shop)) s.approved.push(shop);
        save("Share reviewed");
        break;
      case "begin":
        requireThat(
          lead &&
            s.proposal &&
            !a &&
            !s.declined &&
            s.offers.every((o) => s.approved.includes(o.id)),
        );
        await payments.begin(s, save);
        break;
      case "sign":
        requireThat(owns && s.approved.includes(shop));
        payments.sign(s, shop, b.attempt, b.signature, save);
        break;
      case "decline":
        requireThat(
          (owns || (lead && shop === null)) && s.proposal && !s.declined,
        );
        if (a) payments.decline(s, shop, b.attempt, save);
        s.declined = shop || "lead";
        save("The purchase was stopped.");
        break;
      case "reopen":
        requireThat(
          lead &&
            s.proposal &&
            (s.declined || ["expired", "failed"].includes(a?.status)) &&
            s.version < 12,
        );
        archiveAttempt(g);
        s.version++;
        s.approved = [];
        delete s.declined;
        s.proposal.version = s.version;
        s.proposal.created = new Date().toISOString();
        save("Every shop must review again.");
        break;
      case "submit":
        requireThat(
          lead &&
            a?.id === b.attempt &&
            !s.declined &&
            s.approved.length === s.offers.length,
        );
        db.quota("send:" + id, 5, 300000);
        await payments.submit(s, s.keys, b.attempt, save);
        break;
      case "check":
        requireThat(a && a.id === b.attempt);
        db.quota("check:" + id, 12, 60000);
        await payments.check(s, save);
        break;
      default:
        requireThat(false);
    }
    return view(s, user);
  } finally {
    locks.delete(id);
  }
}
