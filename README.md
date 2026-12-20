# BeforeStock

**[Try BeforeStock on Railway](https://beforestock-production.up.railway.app/)** · [Run locally for testnet payments](#how-to-run)

Plan in one browser tab. Reset or reload to start over. To invite shops and sign a payment, open the same example locally or re-enter your own quote and limits.

**Three shops have 232 orders. Their supplier needs 250. One extra kit could close the gap.**

Another 18 customers want the complete keycap set, but they can spend only $181. At the first available prices, the two kits cost $187 together. The shops face a catch. They need those 18 buyers to reach the production minimum, and the buyers need a lower price to join.

BeforeStock helps independent shops work out what to buy together, who can carry the extra stock and how much each shop would pay. Once they agree, the shops can sign their own shares of one supplier payment on Stellar testnet.

## Try the order

On the opening screen, find **Tidepool 01** and press **+** beside **Loop Supply**. Change it back to see why the order depends on that one decision.

| What changes | Before | With one extra accent kit |
|---|---:|---:|
| Accent kits the group could buy, counting the 18 waiting buyers | 149 | 150 |
| Supplier price per accent kit | $52 | $46 |
| Complete set with the $135 base kit | $187 | $181 |
| Customer orders within budget | 232 | 250 |
| Supplier minimum of 250 base kits | Missed | Met |

The supplier applies the lower price to **every accent kit**. At $181, the waiting buyers can join. The group can now buy 250 base kits and 150 accent kits for **$40,650**. Seven accent kits go into shop inventory. Their $322 cost is included in the total.

Loop Supply would take two of those seven kits. The extra kit costs $46, both together cost $92, and the shop’s entire share is $11,652. Previewing a change leaves the decision with the shop.

## Two other decisions to try

- **Lower the quote.** Compare 648 pieces for $75,113 with 650 for $69,400. Adding one base and one accent kit reaches two discounts. The same 499 customers are covered for **$5,713 less** in quoted merchandise.
- **Share stock.** Three shops have orders for 288 journals. The supplier requires 300. Split the remaining 12 across the shops in groups of five, four and three. Reduce Paper House’s stock budget to $32, below the $40 needed for five. See which shop could take another journal.

![Two More compares the original quote with the lower quote and shows each shop’s stock and payment.](docs/two-more.png)

These are fictional orders. Quotes exclude shipping, taxes, currency conversion and network fees. A purchase request does not guarantee production or delivery.

## When a lower group price costs one shop more

Try **Start an order** with a single product and these recorded [Adafruit Feather RP2040 prices](https://www.adafruit.com/product/4884). Use invented names and a future closing date. The prices are an example, subject to change. The supplier has no involvement in this exercise.

| Minimum units | Price per unit |
|---:|---:|
| 1 | $11.95 |
| 10 | $10.76 |
| 100 | $9.56 |

Give three shops 30 requests each, a $400 limit per shop and $50 each for extra stock. Allow four extras for A, three for B and three for C.

| Shop | Customer quantities only | With extra stock | Change |
|---|---:|---:|---:|
| A | $322.80 | $325.04 | $2.24 more |
| B | $322.80 | $315.48 | $7.32 less |
| C | $322.80 | $315.48 | $7.32 less |
| **Group** | **$968.40** | **$956.00** | **$12.40 less** |

Now set A’s total limit to **$323**. The group can still buy 90 boards. The 100-board option exceeds A’s limit, and neither of the others has offered to carry a fourth extra board.

This is why each shop sees its own share before agreeing. A lower group total can hide an individual increase.

Restore A’s $400 limit, change A to 31 requests and allow three extras at each shop. The group now saves **$23.16** by buying 100 boards instead of 91.

## Why shops face this decision

The [GMK Lime organizer](https://geekhack.org/index.php?topic=99888.0) described vendors helping reach a manufacturing minimum. In the [GMK DOOM discussion](https://geekhack.org/index.php?topic=94796.50), participants discussed sharing a shortfall and the organizer later reported insufficient funds for the extra sets. [Prototypist’s account of GMK Euler](https://prototypist.net/blogs/jaes_ramblings/gmk-euler-project-the-captus-cash-crash) describes the risk of advancing another shop’s share.

These cases illustrate the purchasing problem. The pilot has no commercial integrations with those businesses. A supplier must accept the buying and payment arrangement.

## How to run

Use Node.js 24.13.0 or a compatible newer version and npm. From the repository root, install once and start the app.

```sh
npm ci
npm start
```

Open [http://127.0.0.1:4283/](http://127.0.0.1:4283/). Subsequent starts need only `npm start`. No environment file, account or wallet extension is required. Node may show an experimental SQLite warning.

| Optional setting | Default | Purpose |
|---|---|---|
| `PORT` | `4283` | Local server port |
| `BEFORESTOCK_DB` | `data/orders4.sqlite` | Local order database |

Keep the same browser profile, origin and database to resume a purchase. Run one writer per database. Use the local server on a trusted machine. Open invitations in different browser profiles on that same machine. Loopback URLs do not connect other devices. Keep invitation links private. Use synthetic data only.

## Pay one supplier together

Planning runs locally after installation. Payment requires internet access to Stellar testnet, a browser with Ed25519 support in Web Crypto, and a secure context such as the local address above. BSUSD is a test asset with no cash value. Transaction amounts and public addresses are visible on the test network.

1. For Tidepool, choose **Set up group payment** on the local home screen before pressing **+**. For another feasible purchase with at least two shops, choose **Set up payment** on the order desk. This creates a separate testnet order.
2. Prepare the supplier and test accounts. Open each shop invitation in a separate persistent browser profile. Each shop prepares its own account. One operator switching sample roles is useful for exploration but does not demonstrate independent control.
3. For Tidepool, Loop Supply opens **My offer**, raises **Maximum extra Accent kit** from 1 to 2 and chooses **Save my offer**. On the order desk, the lead buyer chooses **Propose selected purchase**. Each shop reviews its own items, extra stock and total. A refusal or changed terms require fresh agreement.
4. Choose **Prepare joint payment**. Each paying shop checks its share and signs the same transaction. Once all signatures are present, the lead buyer submits once.
5. Wait for confirmation. Compare the supplier receipt and CSV with the transaction operations. **Signed** means ready to submit. **Confirmed** means the network accepted the payment.

If account preparation is rate limited, wait for the indicated cooldown and resume. If a response is lost after submission, reopen the same order and check its transaction. Do not create a replacement while the first outcome is unknown.

### Inspect two recorded testnet purchases

| Order | Shop payments in BSUSD | Supplier receives | Transaction and operations |
|---|---|---:|---|
| Tidepool | 14,723 + 14,275 + 11,652 | 40,650 | [Ledger 6349899](https://horizon-testnet.stellar.org/transactions/7ba4ad34002a48ab5b977d73efd07022d81706407a9fda327b04d7b035e593e9) · [3 payments](https://horizon-testnet.stellar.org/transactions/7ba4ad34002a48ab5b977d73efd07022d81706407a9fda327b04d7b035e593e9/operations) |
| Custom mugs | 112.50 + 137.50 | 250 | [Ledger 6349912](https://horizon-testnet.stellar.org/transactions/9310d3b7dc92d59948fd24029448b1034b2ef77b4cdbe6bd11aece362a75eac6) · [2 payments](https://horizon-testnet.stellar.org/transactions/9310d3b7dc92d59948fd24029448b1034b2ef77b4cdbe6bd11aece362a75eac6/operations) |

<details>
<summary>Copy the transaction hashes</summary>

- Tidepool `7ba4ad34002a48ab5b977d73efd07022d81706407a9fda327b04d7b035e593e9`
- Custom mugs `9310d3b7dc92d59948fd24029448b1034b2ef77b4cdbe6bd11aece362a75eac6`

</details>

Check that the transaction succeeded and that its payments have distinct sources, one destination and the same asset issuer within that order. Each group uses its own test issuer. Testnet resets can remove historical records. A fresh run produces new accounts and a new hash.

## How it works

- [Purchasing calculations](src/domain.ts) use integer cents to compare complete customer orders, all-unit volume discounts and shop limits. The pilot supports up to six shops, 1,000 customer orders, one required product and one optional matching product, three tiers per product, two set-price ceilings per shop and 20 extras per product per shop. Prices are in USD and times use UTC.
- [Order service](src/server.ts) manages drafts, proposals and shop decisions using Node and SQLite. The [browser signer](src/browser-signing.ts) keeps non-exportable shop keys in the browser using Web Crypto and IndexedDB. Restoring the order database alone cannot recover a lost browser key.
- [Payment coordination](src/payment-service.ts) and the [Stellar integration](src/stellar.ts) place one transfer per paying shop in a single time-limited transaction. If any operation fails, none of the merchandise payments take effect. Network fees may still apply.

The operator controls the synthetic issuer and recipient. The pilot demonstrates payment coordination. It does not verify real-world counterparties, hold goods in escrow, arrange shipping or guarantee refunds.

## Rebuild the browser planner

After `npm ci`, run these commands from the repository root.

```sh
npm run build:planner
npm run start:planner
```

Open [the planner on port 4300](http://127.0.0.1:4300/). The [build](hosting/build.mjs) bundles the same calculations and examples as the local app. The [static server](hosting/server.mjs) serves the page, script, styles, notices and `/health`. It has no order database or payment endpoints.

For Railway, use only the six files in a fresh `build/` as the Docker build context. Set the health check to `/health` and enable service sleep. The container uses Railway’s assigned port. Keep the full order server on loopback.

## Run the checks

```sh
npm run format:check
npm run typecheck
npm run build
npm test
npm run test:browser
npm run build:planner
npm run test:planner
```

To compare a deployment with your build, run `npm run test:planner -- https://beforestock-production.up.railway.app`. The browser checks use Edge on Windows. On other platforms the browser suite may require `npx playwright install chromium`. Run `npm run test:live` separately when deliberately exercising the test network. It creates disposable accounts and depends on public testnet services.

See [third-party notices](THIRD-PARTY-NOTICES.txt) for bundled dependency credits.

## License

[MIT](LICENSE) · Copyright © 2026 chizzydev
