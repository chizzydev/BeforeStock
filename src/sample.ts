import type { Quote, Offer } from "./domain.ts";
export function sample(kind: "tidepool" | "two-more" | "journals") {
  if (kind === "journals") {
    const quote: Quote = {
      name: "Studio journals",
      supplier: "Field Press",
      currency: "USD",
      timezone: "UTC",
      expires: new Date(Date.now() + 14 * 86400000).toISOString(),
      base: { name: "Journal", tiers: [{ min: 300, price: 800 }] },
      accent: null,
      artwork: "journals",
    };
    const offers: Offer[] = ["Paper House", "Studio North", "Ink & Co."].map(
      (name, i) => ({
        name,
        id: String.fromCharCode(65 + i),
        baseOnly: [110, 94, 84][i],
        extraBase: 5 - i,
        extraAccent: 0,
        bundles: [],
        stockBudget: (7 - i) * 800,
        totalBudget: [96000, 84000, 76000][i],
      }),
    );
    return { quote, offers };
  }
  const quote: Quote = {
    name: kind === "tidepool" ? "Tidepool 01" : "Two More",
    supplier: "North Coast Keyworks",
    expires: new Date(Date.now() + 14 * 86400000).toISOString(),
    timezone: "UTC",
    currency: "USD",
    artwork: "tidepool",
    base: {
      name: "Base kit",
      tiers: [
        { min: 250, price: 13500 },
        { min: 500, price: 12500 },
        { min: 1000, price: 11500 },
      ],
    },
    accent: {
      name: "Accent kit",
      tiers: [
        { min: 100, price: 5200 },
        { min: 150, price: 4600 },
        { min: 250, price: 4200 },
      ],
    },
  };
  const names = ["Harbor Keys", "Pine Studio", "Loop Supply"];
  const inputs =
    kind === "tidepool"
      ? [
          [40, 45, 6, 0, 2, 11000, 1500000],
          [35, 45, 7, 0, 3, 16000, 1500000],
          [32, 35, 5, 0, 1, 10000, 1200000],
        ]
      : [
          [150, 50, 0, 1, 0, 13500, 3100000],
          [100, 50, 0, 0, 1, 5200, 2500000],
          [100, 49, 0, 0, 0, 0, 2400000],
        ];
  const offers: Offer[] = inputs.map(
    (
      [baseOnly, p1, p2, extraBase, extraAccent, stockBudget, totalBudget],
      i,
    ) => ({
      id: String.fromCharCode(65 + i),
      name: names[i],
      baseOnly,
      bundles: [
        { qty: p1, ceiling: 18700 },
        { qty: p2, ceiling: 18100 },
      ],
      extraBase,
      extraAccent,
      stockBudget,
      totalBudget,
      confirmed: false,
    }),
  );
  return { quote, offers };
}
