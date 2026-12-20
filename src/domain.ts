export type Tier = { min: number; price: number };
export type Product = { name: string; tiers: Tier[] };
export type Bundle = { qty: number; ceiling: number };
export type Offer = {
  id: string;
  name: string;
  baseOnly: number;
  bundles: Bundle[];
  extraBase: number;
  extraAccent: number;
  stockBudget: number;
  totalBudget: number;
  confirmed?: boolean;
};
export type Quote = {
  name: string;
  supplier: string;
  expires: string;
  timezone: string;
  currency: "USD";
  base: Product;
  accent: Product | null;
  artwork: "tidepool" | "neutral" | "journals";
};
export type Allocation = {
  id: string;
  name: string;
  customers: number;
  pairs: number;
  excluded: number;
  base: number;
  accent: number;
  extraBase: number;
  extraAccent: number;
  stockCost: number;
  total: number;
  vector: number[];
};
export type Plan = {
  customerOrders: number;
  pairs: number;
  excluded: number;
  base: number;
  accent: number;
  basePrice: number;
  accentPrice: number;
  total: number;
  stockCost: number;
  extras: number;
  maxStockCost: number;
  allocations: Allocation[];
};
export const LIMIT = {
  shops: 6,
  stock: 20,
  customers: 1000,
  tier: 1120,
  cents: 100_000_000,
};
export function money(value: unknown): number {
  if (typeof value !== "string" || !/^\d{1,7}(\.\d{1,2})?$/.test(value))
    throw Error("Enter a dollar amount with up to two decimal places.");
  const [whole, fraction = ""] = value.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (cents > LIMIT.cents) throw Error("Amount must be $1,000,000 or less.");
  return cents;
}
export function whole(value: unknown, label: string, max: number): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > max
  )
    throw Error(label + " must be a whole number from 0 to " + max + ".");
  return value;
}
function label(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 80)
    throw Error(field + " needs 1–80 characters.");
  return value.trim();
}
function product(value: Product): Product {
  if (
    !value ||
    !Array.isArray(value.tiers) ||
    value.tiers.length < 1 ||
    value.tiers.length > 3
  )
    throw Error("Enter one to three price breaks per product.");
  const tiers = value.tiers.map((t, index) => {
    const min = whole(t.min, "Minimum quantity", LIMIT.tier);
    const price = whole(t.price, "Unit price in cents", LIMIT.cents);
    if (
      !min ||
      !price ||
      (index &&
        (min <= value.tiers[index - 1].min ||
          price > value.tiers[index - 1].price))
    )
      throw Error(
        "Price breaks must increase in quantity and stay the same or decrease in price.",
      );
    return { min, price };
  });
  return { name: label(value.name, "Product name"), tiers };
}
export function validateQuote(value: Quote): Quote {
  if (!value || value.currency !== "USD")
    throw Error("Enter the supplier quote in USD.");
  if (
    typeof value.expires !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{3})?)?Z$/.test(value.expires) ||
    !Number.isFinite(Date.parse(value.expires))
  )
    throw Error("Enter a closing date and time in UTC.");
  const normalized = new Date(value.expires).toISOString();
  if (
    normalized.slice(0, value.expires.length - 1) !== value.expires.slice(0, -1)
  )
    throw Error("Enter a real closing date and time in UTC.");
  if (value.timezone !== "UTC") throw Error("Closing time must be in UTC.");
  return {
    name: label(value.name, "Order name"),
    supplier: label(value.supplier, "Supplier"),
    expires: value.expires,
    timezone: "UTC",
    currency: "USD",
    base: product(value.base),
    accent: value.accent ? product(value.accent) : null,
    artwork:
      value.artwork === "tidepool" || value.artwork === "journals"
        ? value.artwork
        : "neutral",
  };
}
export function validateOffer(value: Offer, accent: boolean): Offer {
  if (!value || typeof value.id !== "string" || !/^[\w-]{1,80}$/.test(value.id))
    throw Error("Shop reference is invalid.");
  if (!Array.isArray(value.bundles) || value.bundles.length > 2)
    throw Error("Enter up to two groups who need both products.");
  const bundles = value.bundles.map((b) => ({
    qty: whole(b.qty, "Pair orders", LIMIT.customers),
    ceiling: whole(b.ceiling, "Pair price limit", LIMIT.cents),
  }));
  const extraAccent = whole(
    value.extraAccent,
    "Extra accessory limit",
    LIMIT.stock,
  );
  if (!accent && (extraAccent || bundles.some((b) => b.qty)))
    throw Error(
      "Remove pair orders and extra accessories before removing the accessory.",
    );
  return {
    id: value.id,
    name: label(value.name, "Shop name"),
    baseOnly: whole(value.baseOnly, "Base-only orders", LIMIT.customers),
    bundles,
    extraBase: whole(value.extraBase, "Extra base limit", LIMIT.stock),
    extraAccent,
    stockBudget: whole(value.stockBudget, "Extra-stock budget", LIMIT.cents),
    totalBudget: whole(value.totalBudget, "Total budget", LIMIT.cents),
    confirmed: value.confirmed === true,
  };
}
export function validateOffers(offers: Offer[], accent: boolean): Offer[] {
  if (!Array.isArray(offers) || offers.length > LIMIT.shops)
    throw Error("An order supports up to six shops.");
  const clean = offers.map((o) => validateOffer(o, accent));
  if (new Set(clean.map((o) => o.id)).size !== clean.length)
    throw Error("Every shop needs its own reference.");
  if (
    clean.reduce(
      (n, s) => n + s.baseOnly + s.bundles.reduce((a, b) => a + b.qty, 0),
      0,
    ) > LIMIT.customers
  )
    throw Error("Enter at most 1,000 customer orders across all shops.");
  return clean;
}
export function compare(a: Plan, b: Plan): number {
  const av = [
    -a.customerOrders,
    a.total,
    a.extras,
    a.maxStockCost,
    ...a.allocations.flatMap((s) => s.vector),
  ];
  const bv = [
    -b.customerOrders,
    b.total,
    b.extras,
    b.maxStockCost,
    ...b.allocations.flatMap((s) => s.vector),
  ];
  for (let i = 0; i < av.length; i++) if (av[i] !== bv[i]) return av[i] - bv[i];
  return 0;
}
type Candidate = { b: number; a: number; spend: number; increase: number };
type Diagnostic = {
  basePrice: number;
  accentPrice: number;
  baseDemand: number;
  accentDemand: number;
  baseMin: number;
  accentMin: number;
  baseCapacity: number;
  accentCapacity: number;
  reason: string;
};
export type Result = {
  best: Plan | null;
  alternatives: Plan[];
  diagnostics: Diagnostic[];
};
function allocate(
  options: Candidate[][],
  targetB: number,
  targetA: number,
  negotiate: boolean,
): Candidate[] | null {
  const stride = targetA + 1;
  const target = targetB * stride + targetA;
  // Suffix dynamic programming minimizes the largest individual stock spend.
  const suffix: Map<number, number>[] = Array.from(
    { length: options.length + 1 },
    () => new Map(),
  );
  suffix[options.length].set(0, 0);
  for (let i = options.length - 1; i >= 0; i--) {
    for (const [key, max] of suffix[i + 1]) {
      const b = Math.floor(key / stride),
        a = key % stride;
      for (const option of options[i]) {
        if (b + option.b > targetB || a + option.a > targetA) continue;
        const next = (b + option.b) * stride + a + option.a;
        const cost = negotiate
          ? max + option.increase
          : Math.max(max, option.spend);
        if (cost < (suffix[i].get(next) ?? Infinity)) suffix[i].set(next, cost);
      }
    }
  }
  const max = suffix[0].get(target);
  if (max === undefined) return null;
  let remaining = max;
  let b = targetB,
    a = targetA;
  const result: Candidate[] = [];
  for (let i = 0; i < options.length; i++) {
    // Options are in lexicographic order. Use the globally minimal maximum.
    const choice = options[i].find(
      (o) =>
        o.b <= b &&
        o.a <= a &&
        (negotiate || o.spend <= max) &&
        (suffix[i + 1].get((b - o.b) * stride + a - o.a) ?? Infinity) <=
          remaining - (negotiate ? o.increase : 0),
    )!;
    if (negotiate) remaining -= choice.increase;
    result.push(choice);
    b -= choice.b;
    a -= choice.a;
  }
  return result;
}
export function solve(quote: Quote, input: Offer[]): Result {
  return search(quote, input, false);
}
// Only the preview may relax quantity limits. Budgets are always binding.
function search(quote: Quote, input: Offer[], negotiate: boolean): Result {
  const shops = validateOffers(input, !!quote.accent).sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
  const plans: Plan[] = [],
    diagnostics: Diagnostic[] = [];
  for (const [bi, bt] of quote.base.tiers.entries()) {
    const accentTiers = [null, ...(quote.accent?.tiers ?? [])];
    for (const [ai, at] of accentTiers.entries()) {
      const bp = bt.price,
        ap = at?.price ?? 0;
      const demand = shops.map((s) => {
        const all = s.bundles.reduce((sum, b) => sum + b.qty, 0);
        const pairs = at
          ? s.bundles
              .filter((b) => b.ceiling >= bp + ap)
              .reduce((sum, b) => sum + b.qty, 0)
          : 0;
        return { base: s.baseOnly + pairs, pairs, excluded: all - pairs };
      });
      const baseDemand = demand.reduce((sum, d) => sum + d.base, 0),
        accentDemand = demand.reduce((sum, d) => sum + d.pairs, 0);
      const targetB = Math.max(0, bt.min - baseDemand),
        targetA = Math.max(0, (at?.min ?? 0) - accentDemand);
      const base = baseDemand + targetB,
        accent = accentDemand + targetA;
      const diagnostic: Diagnostic = {
        basePrice: bp,
        accentPrice: ap,
        baseDemand,
        accentDemand,
        baseMin: bt.min,
        accentMin: at?.min ?? 0,
        baseCapacity: shops.reduce((n, s) => n + s.extraBase, 0),
        accentCapacity: shops.reduce((n, s) => n + s.extraAccent, 0),
        reason: "",
      };
      const reject = (reason: string) =>
        diagnostics.push({ ...diagnostic, reason });
      if (!baseDemand || (at && !accentDemand)) {
        reject("No customer orders at these prices.");
        continue;
      }
      if (
        base >= (quote.base.tiers[bi + 1]?.min ?? Infinity) ||
        (at && accent >= (quote.accent?.tiers[ai]?.min ?? Infinity))
      ) {
        reject("Quantities reach a different price break.");
        continue;
      }
      if (
        targetB >
          (negotiate ? shops.length * LIMIT.stock : diagnostic.baseCapacity) ||
        targetA >
          (negotiate ? shops.length * LIMIT.stock : diagnostic.accentCapacity)
      ) {
        reject("Shop stock limits leave a shortage.");
        continue;
      }
      const options = shops.map((s, i) => {
        const spendLimit = Math.min(
          s.stockBudget,
          s.totalBudget - demand[i].base * bp - demand[i].pairs * ap,
        );
        const possible: Candidate[] = [];
        for (
          let b = 0;
          b <= Math.min(targetB, negotiate ? LIMIT.stock : s.extraBase);
          b++
        ) {
          for (
            let a = 0;
            a <= Math.min(targetA, negotiate ? LIMIT.stock : s.extraAccent);
            a++
          ) {
            const spend = b * bp + a * ap;
            if (spend <= spendLimit)
              possible.push({
                b,
                a,
                spend,
                increase:
                  Math.max(0, b - s.extraBase) + Math.max(0, a - s.extraAccent),
              });
          }
        }
        return possible;
      });
      const chosen = allocate(options, targetB, targetA, negotiate);
      if (!chosen) {
        reject("One or more shops would exceed their stock or total budget.");
        continue;
      }
      const allocations = shops.map((s, i): Allocation => {
        const d = demand[i],
          c = chosen[i];
        return {
          id: s.id,
          name: s.name,
          customers: d.base,
          pairs: d.pairs,
          excluded: d.excluded,
          base: d.base + c.b,
          accent: d.pairs + c.a,
          extraBase: c.b,
          extraAccent: c.a,
          stockCost: c.spend,
          total: (d.base + c.b) * bp + (d.pairs + c.a) * ap,
          vector: [c.b, c.a],
        };
      });
      plans.push({
        customerOrders: baseDemand,
        pairs: accentDemand,
        excluded: demand.reduce((n, d) => n + d.excluded, 0),
        base,
        accent,
        basePrice: bp,
        accentPrice: ap,
        total: base * bp + accent * ap,
        stockCost: allocations.reduce((n, a) => n + a.stockCost, 0),
        extras: targetB + targetA,
        maxStockCost: Math.max(...chosen.map((c) => c.spend)),
        allocations,
      });
    }
  }
  plans.sort(compare);
  return { best: plans[0] ?? null, alternatives: plans.slice(1), diagnostics };
}
export function suggestions(quote: Quote, offers: Offer[], best: Plan | null) {
  // Find only changes that serve more customers or lower the merchandise total.
  const changes: {
    id: string;
    name: string;
    field: "extraBase" | "extraAccent";
    from: number;
    plan: Plan;
  }[] = [];
  for (const s of offers) {
    for (const field of (quote.accent
      ? ["extraBase", "extraAccent"]
      : ["extraBase"]) as ("extraBase" | "extraAccent")[]) {
      if (s[field] >= LIMIT.stock) continue;
      const result = solve(
        quote,
        offers.map((o) =>
          o.id === s.id ? { ...o, [field]: o[field] + 1 } : o,
        ),
      ).best;
      if (
        result &&
        (!best ||
          (compare(result, best) < 0 &&
            (result.customerOrders > best.customerOrders ||
              result.total < best.total)))
      )
        changes.push({
          id: s.id,
          name: s.name,
          field,
          from: s[field],
          plan: result,
        });
    }
  }
  if (changes.length || best)
    return changes.sort((a, b) => compare(a.plan, b.plan));
  const relaxed = search(quote, offers, true);
  if (!relaxed.best) return [];
  // Compare minimum capacity increases at each tier, then re-solve under
  // exactly those limits to get the normal fair allocation and price.
  const candidates = [relaxed.best, ...relaxed.alternatives]
    .map((p) => {
      const requests = p.allocations.flatMap((a) => {
        const shop = offers.find((o) => o.id === a.id)!;
        return (["extraBase", "extraAccent"] as const).flatMap((field) =>
          a[field] > shop[field]
            ? [
                {
                  id: a.id,
                  name: a.name,
                  field,
                  from: shop[field],
                  to: a[field],
                },
              ]
            : [],
        );
      });
      return {
        requests,
        units: requests.reduce((n, r) => n + r.to - r.from, 0),
        p,
      };
    })
    .sort((a, b) => a.units - b.units || compare(a.p, b.p));
  const { requests } = candidates[0];
  const next = offers.map((o) => ({ ...o }));
  for (const r of requests) next.find((o) => o.id === r.id)![r.field] = r.to;
  const plan = solve(quote, next).best;
  return plan && requests.length ? [{ ...requests[0], plan, requests }] : [];
}
