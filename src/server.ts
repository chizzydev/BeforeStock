import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  solve,
  suggestions,
  validateQuote,
  validateOffers,
  validateOffer,
  type Quote,
  type Offer,
  type Plan,
} from "./domain.ts";
import { sample } from "./sample.ts";
import {
  PaymentService,
  newGroup,
  publicGroup,
  archiveAttempt,
  attemptLocks,
  bindingFor,
  type Group,
  type GroupKeys,
} from "./payment-service.ts";
import { canonical, validateSavedAttempt, type Binding } from "./payment.ts";

type Role = "lead" | "shop" | "supplier";
type Access = { order_id: string; role: Role; shop_id: string | null };
type PriorPurchase = {
  version: number;
  revision: number;
  supplier: string;
  base: number;
  accent: number;
  total: number;
  shares: Record<string, number>;
};
type Proposal = {
  quote: Quote;
  offers: Offer[];
  plan: Plan;
  revision: number;
  version: number;
  created: string;
  approvals: Record<string, "agreed" | "change requested">;
  notes: Record<string, string>;
  prior?: PriorPurchase;
  binding?: Binding;
};
type Order = {
  id: string;
  mode: "practice" | "testnet";
  group?: Group;
  version: number;
  quoteRevision: number;
  quote: Quote;
  offers: Offer[];
  sample: boolean;
  preferred?: number;
  proposal: Proposal | null;
  previousPurchase?: PriorPurchase;
  lastChange: string;
  updated: string;
};
class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const file =
  process.env.BEFORESTOCK_DB ?? resolve(root, "data", "orders4.sqlite");
mkdirSync(dirname(file), { recursive: true });
const db = new DatabaseSync(file);
db.exec(
  "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS access (hash TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), role TEXT NOT NULL, shop_id TEXT);",
);
db.exec(
  "CREATE TABLE IF NOT EXISTS test_keys (order_id TEXT PRIMARY KEY REFERENCES orders(id), created TEXT NOT NULL, keys TEXT NOT NULL); CREATE TABLE IF NOT EXISTS test_addresses (address TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), shop_id TEXT NOT NULL);",
);
const payments = new PaymentService();
const busyOrders = new Set<string>();
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const now = () => new Date().toISOString();
function issue(orderId: string, role: Role, shopId: string | null = null) {
  const token = randomBytes(32).toString("base64url");
  db.prepare("INSERT INTO access VALUES (?,?,?,?)").run(
    digest(token),
    orderId,
    role,
    shopId,
  );
  return token;
}
function load(id: string): Order {
  const row = db.prepare("SELECT data FROM orders WHERE id=?").get(id);
  if (!row) throw new HttpError(404, "This order could not be found.");
  try {
    const order = JSON.parse(String(row.data)) as Order;
    // Earlier local drafts predate the explicit mode. They remain practice drafts.
    order.mode ??= "practice";
    if (
      !["practice", "testnet"].includes(order.mode) ||
      (order.mode === "practice" && order.group)
    )
      throw Error();
    order.quote = validateQuote(order.quote);
    order.offers = validateOffers(order.offers, !!order.quote.accent);
    if (order.group?.attempt && !order.proposal) throw Error();
    if (
      order.id !== id ||
      !Number.isSafeInteger(order.version) ||
      order.version < 1 ||
      !Number.isSafeInteger(order.quoteRevision)
    )
      throw Error();
    if (order.proposal) {
      const expected = solve(
        validateQuote(order.proposal.quote),
        validateOffers(order.proposal.offers, !!order.proposal.quote.accent),
      );
      if (
        JSON.stringify(order.proposal.quote) !== JSON.stringify(order.quote) ||
        JSON.stringify(order.proposal.offers) !==
          JSON.stringify(order.offers) ||
        ![expected.best, ...expected.alternatives].some(
          (p) => JSON.stringify(p) === JSON.stringify(order.proposal!.plan),
        ) ||
        order.proposal.revision !== order.quoteRevision
      )
        throw Error();
      if (order.mode === "testnet") {
        if (
          !order.group ||
          canonical(order.proposal.binding) !==
            canonical(bindingFor(order.group, order.offers))
        )
          throw Error();
        const a = order.group.attempt;
        if (a) validateSavedAttempt(order.id, order.proposal, a);
      } else if (order.proposal.binding) throw Error();
      if (
        !Number.isSafeInteger(order.proposal.version) ||
        order.proposal.version > order.version ||
        !order.proposal.approvals ||
        !order.proposal.notes ||
        Object.entries(order.proposal.approvals).some(
          ([id, value]) =>
            !order.offers.some((s) => s.id === id) ||
            !["agreed", "change requested"].includes(value),
        ) ||
        Object.entries(order.proposal.notes).some(
          ([id, value]) =>
            !order.offers.some((s) => s.id === id) ||
            typeof value !== "string" ||
            value.length > 300,
        )
      )
        throw Error();
    }
    return order;
  } catch {
    throw new HttpError(
      503,
      "This saved order needs repair. Its information has been kept.",
    );
  }
}
function save(order: Order, change: string) {
  const previous = order.version;
  order.version++;
  order.lastChange = change;
  order.updated = now();
  const result = db
    .prepare(
      "UPDATE orders SET data=? WHERE id=? AND json_extract(data,'$.version')=?",
    )
    .run(JSON.stringify(order), order.id, previous);
  if (!result.changes)
    throw new HttpError(
      409,
      "Someone changed this order. Refresh before continuing.",
    );
}
function create(
  quote: Quote,
  offers: Offer[],
  isSample: boolean,
  mode: Order["mode"] = "practice",
  preferred = 0,
) {
  const id = randomUUID();
  const order: Order = {
    id,
    mode,
    version: 1,
    quoteRevision: 1,
    quote: validateQuote(quote),
    offers: validateOffers(offers, !!quote.accent),
    sample: isSample,
    preferred,
    proposal: null,
    lastChange: "Order opened.",
    updated: now(),
  };
  db.prepare("INSERT INTO orders VALUES (?,?)").run(id, JSON.stringify(order));
  return { id, token: issue(id, "lead"), name: order.quote.name };
}
function auth(req: IncomingMessage, id: string): Access {
  const token = req.headers.authorization?.match(
    /^Bearer ([A-Za-z0-9_-]{43})$/,
  )?.[1];
  const access = token
    ? db
        .prepare(
          "SELECT order_id,role,shop_id FROM access WHERE hash=? AND order_id=?",
        )
        .get(digest(token), id)
    : null;
  if (!access)
    throw new HttpError(
      403,
      "This invitation is missing, expired or has been revoked. Ask the lead buyer for a new link.",
    );
  return access as unknown as Access;
}
function only(access: Access, role: Role) {
  if (access.role !== role)
    throw new HttpError(
      403,
      "This action belongs to the " +
        (role === "lead" ? "lead buyer." : "shop buyer."),
    );
}
function checkVersion(order: Order, version: unknown) {
  if (order.version !== version)
    throw new HttpError(
      409,
      "Someone changed this order. Reload the latest version before saving. Your unsaved changes are still here.",
    );
}
function draft(order: Order) {
  if (order.proposal)
    throw new HttpError(
      409,
      "The lead buyer must reopen this purchase before offers or the quote can change.",
    );
}
function active(order: Order) {
  if (Date.parse(order.quote.expires) <= Date.now())
    throw new HttpError(
      409,
      "The supplier quote has closed. Ask the lead buyer to update the closing time.",
    );
}
function view(order: Order, access: Access, preview = false) {
  const result = solve(order.quote, order.offers);
  const expired = Date.parse(order.quote.expires) <= Date.now();
  const changes =
    preview && !expired && !order.proposal
      ? suggestions(order.quote, order.offers, result.best)
      : [];
  const allAgreed =
    !!order.proposal &&
    order.offers.length >= 2 &&
    order.offers.every((o) => order.proposal?.approvals[o.id] === "agreed");
  const safeOrder = {
    ...order,
    group: publicGroup(order.group, access.role === "supplier"),
  };
  // Suppliers need the quote, allocations and decisions. Internal shop budgets and
  // negotiation notes stay with the buying group.
  if (access.role === "supplier")
    return {
      ...safeOrder,
      offers: [],
      previousPurchase: undefined,
      proposal: order.proposal
        ? { ...order.proposal, offers: [], notes: {}, prior: undefined }
        : null,
      role: access.role,
      shopId: null,
      result: { best: null, alternatives: [], diagnostics: [] },
      changes: [],
      expired,
      allAgreed,
    };
  return {
    ...safeOrder,
    role: access.role,
    shopId: access.shop_id,
    result,
    changes,
    expired,
    allAgreed,
  };
}
function reply(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}
async function body(req: IncomingMessage): Promise<any> {
  req.setEncoding("utf8");
  let data = "";
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 200_000)
      throw new HttpError(413, "This file or form is too large.");
  }
  try {
    return JSON.parse(data || "{}");
  } catch {
    throw new HttpError(400, "The form could not be read.");
  }
}
function csvCell(value: unknown) {
  let text = String(value ?? "");
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text))
    text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
function csv(order: Order) {
  if (!order.proposal)
    throw new HttpError(
      409,
      "Propose an order before exporting its allocations.",
    );
  const { quote, plan, revision, version } = order.proposal;
  const receipt =
    order.group?.attempt?.status === "confirmed"
      ? order.group.attempt.receipt
      : undefined;
  const binding = order.proposal.binding;
  const rows: unknown[][] = [
    [
      receipt
        ? "PAYMENT CONFIRMED • PURCHASE REQUEST • STELLAR TESTNET"
        : order.mode === "testnet"
          ? "DRAFT PURCHASE REQUEST • STELLAR TESTNET • NO CONFIRMED PAYMENT"
          : "DRAFT PURCHASE REQUEST",
    ],
    [
      "Order reference",
      order.id,
      "Quote revision",
      revision,
      "Purchase version",
      version,
      "Supplier",
      quote.supplier,
      "Currency",
      order.mode === "testnet" ? "BSUSD (Stellar testnet)" : "USD",
      "Closing UTC",
      quote.expires,
    ],
    ...(binding
      ? [
          [
            "Network",
            "Stellar testnet",
            "Asset",
            binding.asset,
            "Issuer",
            binding.issuer,
            "Recipient",
            binding.receiver,
          ],
        ]
      : []),
    ...(receipt
      ? [
          [
            "Confirmed transaction",
            receipt.hash,
            "Ledger",
            receipt.ledger,
            "UTC",
            receipt.closedAt,
            "Network fee stroops",
            receipt.fee,
          ],
        ]
      : []),
    [
      "Shop",
      quote.base.name + " units",
      quote.accent ? quote.accent.name + " units" : "Accessory units",
      "Extra base",
      "Extra accessory",
      quote.base.name + " unit " + (order.mode === "testnet" ? "BSUSD" : "USD"),
      (quote.accent?.name ?? "Accessory") +
        " unit " +
        (order.mode === "testnet" ? "BSUSD" : "USD"),
      "Stock included " + (order.mode === "testnet" ? "BSUSD" : "USD"),
      "Merchandise " + (order.mode === "testnet" ? "BSUSD" : "USD"),
      "Decision",
      "Shop reference",
      "Payment source",
    ],
    ...plan.allocations.map((a) => [
      a.name,
      a.base,
      a.accent,
      a.extraBase,
      a.extraAccent,
      (plan.basePrice / 100).toFixed(2),
      (plan.accentPrice / 100).toFixed(2),
      (a.stockCost / 100).toFixed(2),
      (a.total / 100).toFixed(2),
      order.proposal?.approvals[a.id] ?? "Awaiting review",
      a.id,
      binding?.accounts[a.id] ?? "",
    ]),
    [
      "TOTAL",
      plan.base,
      plan.accent,
      plan.allocations.reduce((sum, a) => sum + a.extraBase, 0),
      plan.allocations.reduce((sum, a) => sum + a.extraAccent, 0),
      "",
      "",
      (plan.stockCost / 100).toFixed(2),
      (plan.total / 100).toFixed(2),
    ],
    [
      receipt
        ? "Excludes shipping, tax, FX and network fees. Stellar testnet transfer only; no supplier acceptance or manufacturing claim."
        : order.mode === "testnet"
          ? "Excludes shipping, tax, FX and network fees. No confirmed payment or supplier acceptance."
          : "Excludes shipping, tax, FX and network fees. Draft purchase request.",
    ],
  ];
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}
const assets: Record<string, [string, string]> = {
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/payment-signing.js": [
    "payment-signing.js",
    "text/javascript; charset=utf-8",
  ],
  "/styles.css": ["styles.css", "text/css; charset=utf-8"],
  "/": ["index.html", "text/html; charset=utf-8"],
};
const paymentActions = new Set([
  "prepare-group",
  "wallet-register",
  "wallet-prepare",
  "wallet-trust",
  "begin-payment",
  "sign-payment",
  "decline-payment",
  "submit-payment",
  "check-payment",
]);
function allAgreed(order: Order) {
  return (
    !!order.proposal &&
    order.offers.length >= 2 &&
    order.offers.every((o) => order.proposal?.approvals[o.id] === "agreed")
  );
}
function groupKeys(order: Order): GroupKeys {
  const row = db
    .prepare("SELECT keys FROM test_keys WHERE order_id=?")
    .get(order.id);
  if (!row)
    throw Error(
      "The local test group keys are missing. Keep this order and start a fresh testnet copy.",
    );
  try {
    return JSON.parse(String(row.keys)) as GroupKeys;
  } catch {
    throw Error(
      "The local test group keys need repair. Keep this order and start a fresh testnet copy.",
    );
  }
}
async function paymentAction(
  req: IncomingMessage,
  id: string,
  action: string,
  data: any,
) {
  if (busyOrders.has(id))
    throw new HttpError(
      409,
      "Another testnet action is running. Refresh the order shortly.",
    );
  busyOrders.add(id);
  try {
    const access = auth(req, id),
      order = load(id);
    if (order.mode !== "testnet")
      throw new HttpError(404, "Set up group payment before submitting.");
    if (
      ![
        "submit-payment",
        "check-payment",
        "sign-payment",
        "decline-payment",
      ].includes(action)
    )
      checkVersion(order, data.version);
    const persist = (change: string) => save(order, change);
    if (action === "prepare-group") {
      only(access, "lead");
      draft(order);
      active(order);
      if (order.offers.length < 2)
        throw Error(
          "Include at least two shops before preparing the test group.",
        );
      if (!order.group) {
        db.exec("BEGIN IMMEDIATE");
        try {
          const daily = Number(
            db
              .prepare("SELECT COUNT(*) AS n FROM test_keys WHERE created>=?")
              .get(new Date(Date.now() - 86400000).toISOString())?.n ?? 0,
          );
          if (daily >= 8)
            throw Error(
              "The local test group preparation limit has been reached. Try an existing group or return tomorrow.",
            );
          const { group, keys } = newGroup();
          order.group = group;
          db.prepare("INSERT INTO test_keys VALUES (?,?,?)").run(
            order.id,
            now(),
            JSON.stringify(keys),
          );
          for (const address of [
            group.issuer,
            group.receiver,
            group.coordinator,
          ])
            db.prepare("INSERT INTO test_addresses VALUES (?,?,?)").run(
              address,
              order.id,
              "infrastructure",
            );
          persist("Disposable test identities created.");
          db.exec("COMMIT");
        } catch (e) {
          db.exec("ROLLBACK");
          throw e;
        }
      }
      await payments.prepareGroup(
        { ...order, group: order.group },
        groupKeys(order),
        persist,
      );
      return view(order, access);
    }
    if (!order.group) throw Error("Prepare the test group first.");
    const ctx = { ...order, group: order.group };
    if (
      ["wallet-register", "wallet-prepare", "wallet-trust"].includes(action)
    ) {
      only(access, "shop");
      draft(order);
      active(order);
      const shopId = access.shop_id!;
      if (action === "wallet-register")
        await payments.register(
          ctx,
          shopId,
          data.address,
          data.proof,
          (address) => {
            db.prepare(
              "INSERT OR IGNORE INTO test_addresses VALUES (?,?,?)",
            ).run(address, id, shopId);
            const claimed = db
              .prepare(
                "SELECT order_id,shop_id FROM test_addresses WHERE address=?",
              )
              .get(address);
            if (claimed?.order_id !== id || claimed.shop_id !== shopId)
              throw Error(
                "This test identity already belongs to another seat.",
              );
          },
          persist,
        );
      else
        await payments.prepareShop(
          ctx,
          shopId,
          groupKeys(order),
          persist,
          action === "wallet-trust" ? data.signature : undefined,
        );
    } else if (action === "begin-payment") {
      only(access, "lead");
      active(order);
      if (!allAgreed(order))
        throw Error(
          "Every shop needs to agree to this purchase before signing.",
        );
      await payments.begin(ctx, persist);
    } else if (action === "sign-payment") {
      only(access, "shop");
      active(order);
      if (!allAgreed(order)) throw Error("Every shop needs to agree first.");
      payments.sign(
        ctx,
        access.shop_id!,
        data.attemptId,
        data.signature,
        persist,
      );
    } else if (action === "decline-payment") {
      if (access.role === "supplier")
        throw new HttpError(403, "This action belongs to the buying group.");
      payments.decline(ctx, access.shop_id, data.attemptId, persist);
    } else if (action === "submit-payment") {
      only(access, "lead");
      if (!allAgreed(order)) throw Error("Every shop needs to agree first.");
      await payments.submit(ctx, groupKeys(order), data.attemptId, persist);
    } else if (action === "check-payment") {
      if (access.role === "supplier")
        throw new HttpError(
          403,
          "The lead buyer or shop can check the payment.",
        );
      if (order.group.attempt?.id !== data.attemptId)
        throw new HttpError(
          409,
          "The payment attempt changed. Refresh the order.",
        );
      await payments.check(ctx, persist);
    }
    return view(order, access);
  } finally {
    busyOrders.delete(id);
  }
}
const server = createServer(async (req, res) => {
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  );
  try {
    if (
      !["127.0.0.1:" + port, "localhost:" + port].includes(
        req.headers.host ?? "",
      )
    )
      throw new HttpError(403, "Open BeforeStock through its local address.");
    if (
      req.headers["x-forwarded-for"] ||
      req.headers.forwarded ||
      req.headers["x-forwarded-host"]
    )
      throw new HttpError(403, "Open BeforeStock on this computer.");
    const url = new URL(req.url ?? "/", "http://localhost");
    if (!url.pathname.startsWith("/api/")) {
      const asset =
        assets[url.pathname] ??
        (/^\/order\/[a-f\d-]{36}$/.test(url.pathname)
          ? assets["/"]
          : undefined);
      if (!asset || req.method !== "GET")
        throw new HttpError(404, "Page not found.");
      res.writeHead(200, {
        "Content-Type": asset[1],
        "Cache-Control": "no-store",
      });
      res.end(readFileSync(resolve(root, "public", asset[0])));
      return;
    }
    if (
      req.method === "POST" &&
      req.headers.origin &&
      req.headers.origin !== "http://" + req.headers.host
    )
      throw new HttpError(403, "Open this order directly to make changes.");
    if (url.pathname === "/api/sample" && req.method === "GET") {
      const s = sample("tidepool");
      const more = sample("two-more"),
        journals = sample("journals");
      return reply(res, 200, {
        ...s,
        commercial: true,
        more: solve(more.quote, more.offers),
        journals: solve(journals.quote, journals.offers),
        result: solve(s.quote, s.offers),
        changes: suggestions(s.quote, s.offers, null),
      });
    }
    if (url.pathname === "/api/orders" && req.method === "POST") {
      const data = await body(req);
      const s =
        data.sample === "tidepool" ||
        data.sample === "two-more" ||
        data.sample === "journals"
          ? sample(data.sample)
          : null;
      return reply(
        res,
        201,
        s
          ? create(
              s.quote,
              s.offers,
              true,
              data.prepare === true ? "testnet" : "practice",
            )
          : create(data.quote, [], false),
      );
    }
    const match = url.pathname.match(
      /^\/api\/orders\/([a-f\d-]{36})(?:\/([a-z-]+))?$/,
    );
    if (!match) throw new HttpError(404, "Page not found.");
    const [, id, action] = match;
    let access = auth(req, id);
    if (req.method === "GET") {
      const order = load(id);
      if (action === "csv") {
        if (access.role === "shop")
          throw new HttpError(
            403,
            "The lead buyer or supplier can export the combined order.",
          );
        const exportText = csv(order);
        res.writeHead(200, {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition":
            order.group?.attempt?.status === "confirmed"
              ? 'attachment; filename="beforestock-test-purchase.csv"'
              : 'attachment; filename="beforestock-draft.csv"',
          "Cache-Control": "no-store",
        });
        res.end("\ufeff" + exportText);
        return;
      }
      if (action && !["preview"].includes(action))
        throw new HttpError(404, "Page not found.");
      return reply(res, 200, view(order, access, action === "preview"));
    }
    if (req.method !== "POST")
      throw new HttpError(405, "Action not supported.");
    const data = await body(req);
    if (action && paymentActions.has(action))
      return reply(res, 200, await paymentAction(req, id, action, data));
    if (busyOrders.has(id))
      throw new HttpError(
        409,
        "Another testnet action is running. Refresh shortly.",
      );
    db.exec("BEGIN IMMEDIATE");
    let response: unknown;
    try {
      access = auth(req, id);
      const order = load(id);
      checkVersion(order, data.version);
      if (
        [
          "quote",
          "offer",
          "add-shop",
          "remove-shop",
          "import",
          "reopen",
        ].includes(action)
      )
        order.preferred = 0;
      switch (action) {
        case "invite": {
          only(access, "lead");
          const role = data.role === "supplier" ? "supplier" : "shop";
          const shopId =
            role === "shop"
              ? order.offers.find((s) => s.id === data.shopId)?.id
              : null;
          if (role === "shop" && !shopId)
            throw new HttpError(404, "Shop not found.");
          response = { token: issue(id, role, shopId) };
          break;
        }
        case "revoke": {
          only(access, "lead");
          if (
            order.group?.attempt &&
            ["collecting", "submitted", "uncertain"].includes(
              order.group.attempt.status,
            )
          )
            throw Error(
              "Resolve the active payment before changing invitations.",
            );
          if (data.role === "supplier")
            db.prepare(
              "DELETE FROM access WHERE order_id=? AND role='supplier'",
            ).run(id);
          else
            db.prepare(
              "DELETE FROM access WHERE order_id=? AND role='shop' AND shop_id=?",
            ).run(id, data.shopId);
          response = { revoked: true };
          break;
        }
        case "duplicate": {
          only(access, "lead");
          if (
            order.group?.attempt &&
            ["collecting", "submitted", "uncertain"].includes(
              order.group.attempt.status,
            )
          )
            throw Error("Resolve this payment before copying the order.");
          response = create(
            {
              ...order.quote,
              expires: new Date(Date.now() + 14 * 86400000).toISOString(),
            },
            order.offers.map((s) => ({ ...s, confirmed: false })),
            false,
          );
          break;
        }
        case "test-copy": {
          only(access, "lead");
          if (
            order.group?.attempt &&
            ["collecting", "submitted", "uncertain"].includes(
              order.group.attempt.status,
            )
          )
            throw Error(
              "Resolve the current test payment before making a fresh testnet copy.",
            );
          active(order);
          if (order.offers.length < 2)
            throw Error(
              "Include at least two shops before preparing a test group.",
            );
          const result = solve(order.quote, order.offers);
          const plans = [result.best, ...result.alternatives];
          const index = order.proposal
            ? plans.findIndex(
                (p) =>
                  JSON.stringify(p) === JSON.stringify(order.proposal!.plan),
              )
            : (data.planIndex ?? 0);
          if (!Number.isInteger(index) || index < 0 || index >= plans.length)
            throw Error("Select a current purchase first.");
          response = create(
            order.quote,
            order.offers.map((s) => ({ ...s, confirmed: false })),
            order.sample,
            "testnet",
            index,
          );
          break;
        }
        case "quote": {
          only(access, "lead");
          draft(order);
          const quote = validateQuote(data.quote);
          validateOffers(order.offers, !!quote.accent);
          const changedSupplier = order.quote.supplier !== quote.supplier;
          if (changedSupplier && order.group)
            throw Error(
              "Duplicate the order to change the supplier after payment setup.",
            );
          const changedDate = order.quote.expires !== quote.expires;
          order.quote = quote;
          order.quoteRevision++;
          save(
            order,
            `Supplier quote revised to ${order.quoteRevision}.${changedSupplier ? " The supplier changed." : ""}${changedDate ? " The closing time changed." : ""}`,
          );
          break;
        }
        case "add-shop": {
          only(access, "lead");
          draft(order);
          if (order.group)
            throw Error(
              "The prepared test group has a fixed shop roster. Duplicate the order to change shops.",
            );
          active(order);
          const offer = validateOffer(
            { ...data.offer, id: randomUUID(), confirmed: false },
            !!order.quote.accent,
          );
          order.offers = validateOffers(
            [...order.offers, offer],
            !!order.quote.accent,
          );
          save(order, offer.name + " added to the order.");
          break;
        }
        case "import": {
          only(access, "lead");
          draft(order);
          if (order.group)
            throw Error(
              "The prepared test group has a fixed shop roster. Duplicate the order to change shops.",
            );
          active(order);
          if (!Array.isArray(data.offers) || !data.offers.length)
            throw Error("Add at least one shop row.");
          const added = data.offers.map((offer: Offer, i: number) => {
            try {
              return validateOffer(
                { ...offer, id: randomUUID(), confirmed: false },
                !!order.quote.accent,
              );
            } catch (e) {
              throw Error("Row " + (i + 2) + ": " + (e as Error).message);
            }
          });
          order.offers = validateOffers(
            [...order.offers, ...added],
            !!order.quote.accent,
          );
          save(order, added.length + " prepared shop offers imported.");
          break;
        }
        case "remove-shop": {
          only(access, "lead");
          draft(order);
          if (order.group)
            throw Error(
              "The prepared test group has a fixed shop roster. Duplicate the order to change shops.",
            );
          order.offers = order.offers.filter((s) => s.id !== data.shopId);
          db.prepare("DELETE FROM access WHERE order_id=? AND shop_id=?").run(
            id,
            data.shopId,
          );
          save(order, "Shop removed and its invitations revoked.");
          break;
        }
        case "offer": {
          draft(order);
          active(order);
          const old = order.offers.find((s) => s.id === data.offer?.id);
          if (!old) throw new HttpError(404, "Shop not found.");
          if (
            (access.role === "shop" && access.shop_id !== old.id) ||
            access.role === "supplier" ||
            (access.role === "lead" && old.confirmed)
          )
            throw new HttpError(
              403,
              "Only this shop can change its confirmed offer.",
            );
          const offer = validateOffer(
            { ...data.offer, id: old.id, confirmed: access.role === "shop" },
            !!order.quote.accent,
          );
          order.offers = validateOffers(
            order.offers.map((s) => (s.id === old.id ? offer : s)),
            !!order.quote.accent,
          );
          const wallet = order.group?.wallets[old.id];
          if (wallet && old.totalBudget !== offer.totalBudget)
            delete wallet.trust;
          save(
            order,
            offer.name +
              (access.role === "shop"
                ? " saved its offer."
                : " prepared an offer.") +
              (old.extraBase !== offer.extraBase
                ? ` Extra base limit ${old.extraBase} → ${offer.extraBase}.`
                : "") +
              (old.extraAccent !== offer.extraAccent
                ? ` Extra accessory limit ${old.extraAccent} → ${offer.extraAccent}.`
                : ""),
          );
          break;
        }
        case "shop-preview": {
          if (access.role !== "shop" || access.shop_id !== data.offer?.id)
            throw new HttpError(403, "Only this shop can preview its offer.");
          draft(order);
          active(order);
          const offer = validateOffer(data.offer, !!order.quote.accent);
          response = solve(
            order.quote,
            order.offers.map((s) => (s.id === offer.id ? offer : s)),
          );
          break;
        }
        case "propose": {
          only(access, "lead");
          draft(order);
          active(order);
          if (order.offers.length < 2)
            throw Error("Invite at least two shops before proposing an order.");
          const solved = solve(order.quote, order.offers);
          if (!Number.isInteger(data.planIndex) || data.planIndex < 0)
            throw Error("Choose a purchase option.");
          const plan = [solved.best, ...solved.alternatives][data.planIndex];
          if (!plan)
            throw Error("There is no valid purchase at the selected prices.");
          if (order.mode === "testnet" && !order.group)
            throw Error("Prepare the test group before proposing.");
          order.preferred = data.planIndex;
          order.proposal = {
            quote: order.quote,
            offers: order.offers,
            plan,
            revision: order.quoteRevision,
            version: order.version + 1,
            created: now(),
            approvals: {},
            notes: {},
            prior: order.previousPurchase,
            binding:
              order.mode === "testnet"
                ? bindingFor(order.group!, order.offers)
                : undefined,
          };
          save(order, "Purchase proposed for separate shop review.");
          break;
        }
        case "decision": {
          only(access, "shop");
          active(order);
          if (order.group?.attempt)
            throw Error(
              "The signing attempt has started. Decline or resolve it before revising agreement.",
            );
          if (
            !order.proposal ||
            !access.shop_id ||
            !["agreed", "change requested"].includes(data.decision)
          )
            throw Error("Open a proposed purchase before making a decision.");
          order.proposal.approvals[access.shop_id] = data.decision;
          order.proposal.notes[access.shop_id] =
            typeof data.note === "string" ? data.note.slice(0, 300) : "";
          save(
            order,
            (order.offers.find((s) => s.id === access.shop_id)?.name ??
              "A shop") +
              " " +
              (data.decision === "agreed"
                ? "agreed to its share."
                : "requested a change."),
          );
          break;
        }
        case "reopen": {
          only(access, "lead");
          if (!order.proposal) throw Error("This order is already open.");
          if (attemptLocks(order.group))
            throw Error(
              "The signing attempt or confirmed payment locks this purchase. Resolve it before making changes.",
            );
          if (order.group) archiveAttempt(order.group);
          const previous = order.proposal;
          order.previousPurchase = {
            version: previous.version,
            revision: previous.revision,
            supplier: previous.quote.supplier,
            base: previous.plan.base,
            accent: previous.plan.accent,
            total: previous.plan.total,
            shares: Object.fromEntries(
              previous.plan.allocations.map((a) => [a.id, a.total]),
            ),
          };
          order.proposal = null;
          save(order, "Purchase reopened. All previous decisions cleared.");
          break;
        }
        default:
          throw new HttpError(404, "Action not found.");
      }
      db.exec("COMMIT");
      return reply(res, 200, response ?? view(order, access));
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 400;
    reply(res, status, {
      error:
        error instanceof Error
          ? error.message
          : "The order could not be saved.",
    });
  }
});
const port = Number(process.env.PORT ?? 4283);
server.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code !== "EADDRINUSE") throw error;
  db.close();
  console.error(
    "Port " +
      port +
      " is in use. Check http://127.0.0.1:" +
      port +
      "/ before starting another instance. No server was started.",
  );
  process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () =>
  console.log("BeforeStock is open at http://127.0.0.1:" + port),
);
