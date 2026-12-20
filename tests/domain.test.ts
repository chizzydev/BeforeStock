import { test } from "node:test";
import assert from "node:assert/strict";
import {
  solve,
  compare,
  suggestions,
  money,
  validateQuote,
  validateOffers,
  type Quote,
  type Offer,
  type Plan,
} from "../src/domain.ts";
import { sample } from "../src/sample.ts";

const baseQuote = sample("tidepool").quote;
function assertPlan(q: Quote, offers: Offer[], p: Plan) {
  assert.equal(p.total, p.base * p.basePrice + p.accent * p.accentPrice);
  assert.equal(
    p.total,
    p.allocations.reduce((n, a) => n + a.total, 0),
  );
  assert.equal(
    p.stockCost,
    p.allocations.reduce((n, a) => n + a.stockCost, 0),
  );
  assert.equal(
    p.base,
    p.allocations.reduce((n, a) => n + a.base, 0),
  );
  assert.equal(
    p.accent,
    p.allocations.reduce((n, a) => n + a.accent, 0),
  );
  assert.equal(
    p.basePrice,
    q.base.tiers.filter((t) => t.min <= p.base).at(-1)?.price,
  );
  if (p.accent)
    assert.equal(
      p.accentPrice,
      q.accent?.tiers.filter((t) => t.min <= p.accent).at(-1)?.price,
    );
  for (const a of p.allocations) {
    const o = offers.find((s) => s.id === a.id)!;
    const pairs = p.accent
      ? o.bundles
          .filter((b) => b.ceiling >= p.basePrice + p.accentPrice)
          .reduce((n, b) => n + b.qty, 0)
      : 0;
    assert.equal(a.pairs, pairs);
    assert.equal(a.base, o.baseOnly + pairs + a.extraBase);
    assert.equal(a.accent, pairs + a.extraAccent);
    assert.ok(
      a.extraBase <= o.extraBase &&
        a.extraAccent <= o.extraAccent &&
        a.stockCost <= o.stockBudget &&
        a.total <= o.totalBudget,
    );
  }
}
test("all three named acceptance cases and exact reconciliation", () => {
  const tide = sample("tidepool");
  assert.equal(solve(tide.quote, tide.offers).best, null, "TIDE-START");
  tide.offers[2].extraAccent = 2;
  for (const [input, expected] of [
    [
      tide,
      [
        4065000,
        250,
        143,
        32200,
        [91, 53, 0, 2, 1472300],
        [87, 55, 0, 3, 1427500],
        [72, 42, 0, 2, 1165200],
      ],
    ],
    [
      sample("two-more"),
      [
        6940000,
        499,
        149,
        17100,
        [201, 50, 1, 0, 2742500],
        [150, 51, 0, 1, 2109600],
        [149, 49, 0, 0, 2087900],
      ],
    ],
  ] as const) {
    const p = solve(input.quote, input.offers).best!;
    assert.deepEqual(
      [
        p.total,
        p.customerOrders,
        p.pairs,
        p.stockCost,
        ...p.allocations.map((a) => [
          a.base,
          a.accent,
          a.extraBase,
          a.extraAccent,
          a.total,
        ]),
      ],
      expected,
    );
    assertPlan(input.quote, input.offers, p);
  }
});
test("Tidepool preview is reversible; exact budget and pair boundaries", () => {
  const { quote, offers } = sample("tidepool");
  assert.equal(solve(quote, offers).best, null);
  const changes = suggestions(quote, offers, null);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].id, "C");
  assert.equal(changes[0].plan.total, 4065000);
  offers[2].extraAccent = 2;
  const rescued = solve(quote, offers).best;
  assert.equal(rescued?.total, 4065000);
  offers[2].stockBudget = 9199;
  assert.equal(solve(quote, offers).best, null);
  offers[2].stockBudget = 9200;
  assert.ok(solve(quote, offers).best);
  offers[2].totalBudget = 1165199;
  assert.equal(solve(quote, offers).best, null);
  offers[2].totalBudget = 1165200;
  assert.ok(solve(quote, offers).best);
  for (const o of offers) o.bundles[1].ceiling = 18099;
  assert.equal(solve(quote, offers).best, null);
  offers[2].extraAccent = 1;
  assert.equal(solve(quote, offers).best, null);
});
test("Two More: all four stock variants", () => {
  for (const [b, a, expected] of [
    [0, 0, 7511300],
    [1, 0, 7024800],
    [0, 1, 7426500],
    [1, 1, 6940000],
  ]) {
    const { quote, offers } = sample("two-more");
    offers[0].extraBase = b;
    offers[1].extraAccent = a;
    const plan = solve(quote, offers).best!;
    assert.equal(plan.total, expected);
    assert.equal(plan.customerOrders, 499);
    assertPlan(quote, offers, plan);
  }
});
test("validation rejects unsafe inputs, duplicate IDs, one-product pair input and decimal errors", () => {
  assert.equal(money("91.99"), 9199);
  assert.equal(money("0.01"), 1);
  for (const v of [
    "",
    "-1",
    "1.001",
    "1e3",
    "NaN",
    "1,000",
    "1000001",
    null,
    1,
  ])
    assert.throws(() => money(v));
  const { quote, offers } = sample("tidepool");
  assert.throws(() => validateQuote({ ...quote, currency: "EUR" as any }));
  assert.throws(() => validateOffers([...offers, offers[0]], true));
  assert.throws(() => validateOffers([{ ...offers[0], baseOnly: 1.5 }], true));
  assert.throws(() => validateOffers(offers, false));
  assert.throws(() => validateOffers([{ ...offers[0], extraBase: 21 }], true));
});
test("single item, zero customers, threshold boundaries and capacity", () => {
  const q = {
    ...baseQuote,
    accent: null,
    base: {
      name: "Tiles",
      tiers: [
        { min: 5, price: 100 },
        { min: 10, price: 90 },
        { min: 15, price: 70 },
      ],
    },
  };
  const offer: Offer = {
    id: "shop",
    name: "Corner",
    baseOnly: 0,
    bundles: [],
    extraBase: 0,
    extraAccent: 0,
    stockBudget: 1000,
    totalBudget: 10000,
  };
  for (const [qty, price] of [
    [0, 0],
    [4, 0],
    [5, 100],
    [6, 100],
    [9, 100],
    [10, 90],
    [11, 90],
    [14, 90],
    [15, 70],
    [16, 70],
  ]) {
    const p = solve(q, [{ ...offer, baseOnly: qty }]).best;
    assert.equal(p?.basePrice ?? 0, price);
  }
  assert.equal(solve(q, [{ ...offer, extraBase: 20 }]).best, null);
  assert.equal(
    solve(q, [{ ...offer, baseOnly: 4, extraBase: 1, totalBudget: 499 }]).best,
    null,
  );
  assert.equal(
    solve(q, [{ ...offer, baseOnly: 4, extraBase: 1, totalBudget: 500 }]).best
      ?.total,
    500,
  );
});
// Independent exhaustive oracle: enumerate every possible stock assignment and every
// subset of bundle groups, derive prices from physical quantities, then enforce all
// affordability and shop caps. No tier-pair or shortfall assumptions.
function brute(q: Quote, source: Offer[]): number[] | null {
  const shops = [...source].sort((a, b) => a.id.localeCompare(b.id));
  let best: number[] | null = null;
  const entries: {
    pairs: number;
    extraB: number;
    extraA: number;
    mask: number;
  }[] = [];
  function visit(i: number) {
    if (i < shops.length) {
      const s = shops[i];
      for (let mask = 0; mask < 1 << s.bundles.length; mask++) {
        const pairs = s.bundles.reduce(
          (n, b, j) => n + (mask & (1 << j) ? b.qty : 0),
          0,
        );
        for (let extraB = 0; extraB <= s.extraBase; extraB++)
          for (let extraA = 0; extraA <= s.extraAccent; extraA++) {
            entries.push({ pairs, extraB, extraA, mask });
            visit(i + 1);
            entries.pop();
          }
      }
      return;
    }
    const customers = entries.reduce(
        (n, e, j) => n + shops[j].baseOnly + e.pairs,
        0,
      ),
      pairCount = entries.reduce((n, e) => n + e.pairs, 0);
    const base = customers + entries.reduce((n, e) => n + e.extraB, 0),
      accent = pairCount + entries.reduce((n, e) => n + e.extraA, 0);
    const bp = q.base.tiers.filter((t) => t.min <= base).at(-1)?.price;
    const ap = accent
      ? q.accent?.tiers.filter((t) => t.min <= accent).at(-1)?.price
      : 0;
    if (!customers || !bp || ap === undefined || (accent && !pairCount)) return;
    let total = 0,
      extras = 0,
      max = 0;
    const vector: number[] = [];
    for (let j = 0; j < shops.length; j++) {
      const s = shops[j],
        e = entries[j];
      for (let k = 0; k < s.bundles.length; k++) {
        const group = s.bundles[k];
        if (
          group.qty &&
          Boolean(e.mask & (1 << k)) !==
            (accent > 0 && group.ceiling >= bp + ap)
        )
          return;
      }
      const stock = e.extraB * bp + e.extraA * ap,
        owed =
          (s.baseOnly + e.pairs + e.extraB) * bp + (e.pairs + e.extraA) * ap;
      if (stock > s.stockBudget || owed > s.totalBudget) return;
      total += owed;
      extras += e.extraB + e.extraA;
      max = Math.max(max, stock);
      vector.push(e.extraB, e.extraA);
    }
    const score = [-customers, total, extras, max, ...vector];
    if (
      !best ||
      score.some(
        (v, k) =>
          v !== best![k] &&
          v < best![k] &&
          score.slice(0, k).every((x, l) => x === best![l]),
      )
    )
      best = score;
  }
  visit(0);
  return best;
}
const score = (p: Plan | null) =>
  p
    ? [
        -p.customerOrders,
        p.total,
        p.extras,
        p.maxStockCost,
        ...p.allocations.flatMap((a) => [a.extraBase, a.extraAccent]),
      ]
    : null;
test("seeded independent exhaustive oracle, order invariance and widening limit", () => {
  let seed = 91;
  const random = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  };
  for (let i = 0; i < 360; i++) {
    const q = {
      ...baseQuote,
      base: {
        name: "B",
        tiers: [
          { min: 2, price: 100 },
          { min: 5, price: 80 },
          { min: 8, price: 60 },
        ],
      },
      accent: {
        name: "A",
        tiers: [
          { min: 1, price: 50 },
          { min: 4, price: 40 },
          { min: 7, price: 20 },
        ],
      },
    };
    const offers = Array.from(
      { length: 2 + random(2) },
      (_, j): Offer => ({
        id: String(j),
        name: "Shop " + j,
        baseOnly: random(4),
        bundles: [
          { qty: random(3), ceiling: 80 + random(9) * 10 },
          { qty: random(2), ceiling: 80 + random(9) * 10 },
        ],
        extraBase: random(3),
        extraAccent: random(3),
        stockBudget: random(7) * 50,
        totalBudget: random(16) * 100,
      }),
    );
    const p = solve(q, offers).best;
    assert.deepEqual(score(p), brute(q, offers), "trial " + i);
    assert.deepEqual(score(p), score(solve(q, [...offers].reverse()).best));
    if (p) {
      assertPlan(q, offers, p);
      const widened = solve(
        q,
        offers.map((s, j) =>
          j === 0 ? { ...s, extraBase: s.extraBase + 1 } : s,
        ),
      ).best;
      assert.ok(widened && compare(widened, p) <= 0);
    }
  }
});
test("six shops, three tiers, 1,000 customer units and large allocation", () => {
  const q = {
    ...baseQuote,
    base: {
      name: "Base",
      tiers: [
        { min: 200, price: 1000 },
        { min: 500, price: 800 },
        { min: 1080, price: 600 },
      ],
    },
    accent: {
      name: "Accent",
      tiers: [
        { min: 100, price: 500 },
        { min: 300, price: 400 },
        { min: 480, price: 200 },
      ],
    },
  };
  const offers = Array.from(
    { length: 6 },
    (_, i): Offer => ({
      id: String(i),
      name: "Shop " + i,
      baseOnly: i === 5 ? 100 : 100,
      bundles: [
        { qty: i === 5 ? 30 : 50, ceiling: 1500 },
        { qty: 20, ceiling: 1500 },
      ],
      extraBase: 20,
      extraAccent: 20,
      stockBudget: 50000,
      totalBudget: 1000000,
    }),
  );
  const result = solve(q, offers);
  assert.ok(result.best);
  assertPlan(q, offers, result.best!);
});

test("minimum joint stock change across two shops respects both budgets, and stays a preview", () => {
  const q = {
    ...baseQuote,
    accent: null,
    base: { name: "Canister", tiers: [{ min: 17, price: 375 }] },
  };
  const shops = sample("tidepool")
    .offers.slice(0, 2)
    .map((s) => ({
      ...s,
      baseOnly: 7,
      bundles: [],
      extraBase: 0,
      extraAccent: 0,
      stockBudget: 750,
      totalBudget: 3375,
    }));
  const change = suggestions(q, shops, null)[0];
  assert.equal(change.plan.total, 6375);
  assert.equal(change.plan.stockCost, 1125);
  assert.equal(
    change.plan.allocations.filter((a) => a.extraBase > 0).length,
    2,
  );
  assert.equal(solve(q, shops).best, null);
  shops[0].stockBudget = 374;
  assert.deepEqual(suggestions(q, shops, null), []);
});

test("stock requests match exhaustive capacity combinations for 96 unrelated two-product quotes", () => {
  for (let k = 0; k < 96; k++) {
    const q = {
      ...baseQuote,
      base: { name: "Lantern", tiers: [{ min: 4 + (k % 5), price: 800 }] },
      accent: {
        name: "Shade",
        tiers: [{ min: 2 + (Math.floor(k / 5) % 4), price: 200 }],
      },
    };
    const shops = sample("tidepool")
      .offers.slice(0, 2)
      .map((s, i) => ({
        ...s,
        baseOnly: 1,
        bundles: [{ qty: 1, ceiling: 1000 }],
        extraBase: i,
        extraAccent: 0,
        stockBudget: 400 + ((k * 173 + i * 357) % 1800),
        totalBudget: 2300 + ((k * 83 + i * 219) % 1900),
      }));
    if (solve(q, shops).best) continue;
    let minimum = Infinity;
    // A base-only purchase can still serve two customers when neither pair
    // is supplied. Check that possibility independently of the full sets.
    const missing = q.base.tiers[0].min - 2;
    for (let left = 0; left <= missing; left++) {
      const amounts = [left, missing - left];
      if (
        shops.every(
          (s, i) =>
            amounts[i] * 800 <= s.stockBudget &&
            (1 + amounts[i]) * 800 <= s.totalBudget,
        )
      )
        minimum = Math.min(minimum, left + Math.max(0, missing - left - 1));
    }
    // Full sets need at most four extra bases or three shades.
    for (let b = 0; b <= 4; b++)
      for (let a = 0; a <= 3; a++) {
        const extraB = q.base.tiers[0].min - 4,
          extraA = q.accent.tiers[0].min - 2;
        if (b > extraB || a > extraA) continue;
        const spends = [
          b * 800 + a * 200,
          (extraB - b) * 800 + (extraA - a) * 200,
        ];
        if (
          shops.some(
            (s, i) =>
              spends[i] > s.stockBudget || spends[i] + 1800 > s.totalBudget,
          )
        )
          continue;
        minimum = Math.min(minimum, b + Math.max(0, extraB - b - 1) + extraA);
      }
    const choice = suggestions(q, shops, null)[0];
    const units = choice
      ? choice.plan.allocations.reduce(
          (n, a, i) =>
            n + Math.max(0, a.extraBase - shops[i].extraBase) + a.extraAccent,
          0,
        )
      : Infinity;
    assert.equal(units, minimum, "capacity trial " + k);
  }
});
