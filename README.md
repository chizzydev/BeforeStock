# BeforeStock

**BeforeStock helps independent shops discover how buying together can lower costs, unlock more customer orders and meet supplier minimums without exceeding individual budgets.**

It calculates what to buy, when buying more costs less, how to share extra inventory and what each shop would pay. Once everyone agrees, each shop pays its own share through a single coordinated payment on Stellar, without anyone having to cover the entire bill.

[Try BeforeStock](https://beforestock-production.up.railway.app/) · [Watch the 3:20 demo](https://youtu.be/r4DMbWpwQSM) · [Run locally](#how-to-run) · [See the Stellar payments](#inspect-two-recorded-testnet-purchases) · [Explore the code](#how-it-works)

Three keyboard shops are **18 orders short** of a supplier’s minimum. BeforeStock finds a way to close the gap with **one extra kit**.

Eighteen more customers want a base kit and matching accent keys. Their limit is $181 per set. At the current price, the set costs $187. If one shop takes another accent kit for its shelf, the group qualifies for a discount on **every** accent kit. All 18 buyers can afford the set.

**Try it now.** Press **+** beside **Loop Supply** in the [live order](https://beforestock-production.up.railway.app/). Watch the set price fall and the buyer count rise.

That leaves a $40,650 order. Which shop should pay the supplier and wait for the other two to pay it back?

With BeforeStock, each shop can pay its share directly. Stellar processes the three transfers together. If one fails, the supplier receives none of the merchandise payments.

> Try the full purchase on **Stellar testnet** with free test funds. The orders use example data. Submitting a payment sends a real testnet transaction. No wallet extension or personal details required.

## Try four buying decisions

Open the [live app](https://beforestock-production.up.railway.app/). Use **Reset** to return to the examples. Copy any figures you want to keep first. The hosted planner keeps drafts only on the current page.

| Question | Where to try it | What to look for |
|---|---|---|
| Can one more item bring 18 buyers in? | [Tidepool 01](#one-extra-kit-brings-18-buyers-in) | A $6 price drop gets the order to 250. |
| Can buying more cost less? | [Lower the quote](#buy-two-more-pieces-and-spend-5713-less) | Two extra items cut the quote by $5,713 for the same customers. |
| Who takes the unsold stock? | [Share stock](#split-the-last-12-journals) | Three shops split 12 journals. Change one budget and see who could take another. |
| Who pays more when the group saves? | [Start an order](#when-a-lower-group-price-costs-one-shop-more) | A $12.40 group saving costs one shop an extra $2.24. |

### One extra kit brings 18 buyers in

On **Tidepool 01**, press **+** beside **Loop Supply**. Use **−** to reverse the decision. The preview changes what the shop is willing to carry. The shop still gets to review the purchase.

The supplier requires 250 base kits. There are 107 buyers for the base alone and 125 who can afford the complete set at $187. That makes 232. Another 18 will buy **both kits together** if the price falls to $181.

| Count the kits | Original limits | Loop takes one more |
|---|---:|---:|
| Possible accents, including the 18 waiting buyers | 125 + 18 + 6 = 149 | 125 + 18 + 7 = 150 |
| Price of each accent at that quantity | $52 | $46 |
| Complete set with the $135 base | $187 | $181 |
| Buyers within budget | 232 | 250 |
| Can the group place the order? | No | Yes |

The 149 figure includes buyers who would still be priced out. It shows why even counting them would leave the shops one kit short of the discount.

Choose **See the purchase →**. The quote is **250 × $135 + 150 × $46 = $40,650**. Seven of those accents are for shop shelves. Their $322 is already in the total. Open **Supplier prices and customer budgets**, then **Customer groups and their price limits** to see which requests qualify. **How quantities affect price** explains why other prices do or don’t work.

| Shop | Customer orders | Extra accents | Stock cost included | Shop total |
|---|---:|---:|---:|---:|
| Harbor Keys | 91 | 2 | $92 | $14,723 |
| Pine Studio | 87 | 3 | $138 | $14,275 |
| Loop Supply | 72 | 2 | $92 | $11,652 |
| **Together** | **250** | **7** | **$322** | **$40,650** |

[Continue to payment](#pay-the-supplier-on-railway)

### Buy two more pieces and spend $5,713 less

In **Lower the quote**, switch between **Customer quantities only** and the suggested purchase. Under **Compare quantities**, each option shows how many customers it serves, how many pieces the shops buy and how much they spend on extra stock. The same 499 customers get what they asked for whether the shops buy 648 pieces or 650.

| Order | Base kits | Accent kits | Merchandise total |
|---|---:|---:|---:|
| Customer quantities | 499 × $135 | 149 × $52 | $75,113 |
| Add one of each | 500 × $125 | 150 × $46 | **$69,400** |

Each price break applies to the entire quantity of that product. The shops spend **$5,713 less** even after paying for both extras.

**Why skip the $47,250 option?** Select it and the count falls from 499 to 350. It leaves out 149 customers who asked for both kits. BeforeStock compares savings only when the same customer groups at every shop get the same products.

![BeforeStock shows the two extra kits, the lower quote and the total for each shop.](docs/two-more.png)

### Split the last 12 journals

In **Share stock**, customers want 288 journals. The supplier requires at least 300. At $8 each, someone has to take $96 worth of unsold stock. Paper House can take five, Studio North four and Ink & Co. three.

Choose **Edit limit** for Paper House. Lower its extra-stock budget from $56 to **$32** and save. It can now afford only four. The order falls one short. BeforeStock suggests one way to fill the gap. Under **Shop orders and limits**, choose **Edit shop**. Raise Studio North’s extra limit from four to five. Or leave it at four and raise Ink & Co.’s limit from three to four. Either choice restores the $2,400 order. The shop that takes the last journal pays the extra $8.

### When a lower group price costs one shop more

Choose **Start an order**. Enter a name, a supplier, a future closing time and one product. Use **Add volume discount** twice to enter these [published Adafruit Feather RP2040 prices](https://www.adafruit.com/product/4884). Leave **Include a matching accessory** unchecked. The quantities below are hypothetical. Prices can change.

| Minimum units | Price per unit |
|---:|---:|
| 1 | $11.95 |
| 10 | $10.76 |
| 100 | $9.56 |

Choose **Create order**, then **Add shop**. Enter 30 requests, a $400 total budget and a $50 extra-stock budget for each of three shops. Allow four extras for Arc Supply (A), three for B and three for C.

Buying 90 boards at $10.76 costs $968.40. Buying 100 at $9.56 costs $956. **Arc Supply takes four of the ten extra boards.** Its discount covers most of that cost, but leaves Arc paying $2.24 more.

| Shop | Customer quantities only | With extra stock | Change |
|---|---:|---:|---:|
| A | $322.80 | $325.04 | $2.24 more |
| B | $322.80 | $315.48 | $7.32 less |
| C | $322.80 | $315.48 | $7.32 less |
| **Group** | **$968.40** | **$956.00** | **$12.40 less** |

Choose **Edit limit** and set A’s total limit to **$323**. The group can still buy 90 boards. The 100-board option exceeds A’s limit, and neither of the others has offered to carry a fourth extra board.

Restore A’s $400 limit, change A to 31 requests and allow three extras at each shop. The group now saves **$23.16** by buying 100 boards instead of 91. Use **Edit quote** to change the price at 100 units to $10, then **Save revised quote**. Buying 91 now costs less than buying 100. Restore $9.56 to bring the discount back.

For a two-product order, select **Include a matching accessory**. Enter the requests for the main product alone separately from customers who need both items. You can give two groups at each shop different limits for the set. If the set costs too much, neither item counts toward that group’s demand.

All comparisons use the supplier’s merchandise prices. Shipping, tax, currency conversion and network fees are separate.

## Why shops face this decision

A group order can stall twice. First the shops have to find buyers for enough units. Then someone has to cover the invoice before everyone else has paid.

- **Making up a shortfall.** The [GMK Lime organizer](https://geekhack.org/index.php?topic=99888.0) reported that vendors helped reach the manufacturing minimum. The post lists separate discounts for base kits and spacebars. In the [GMK DOOM discussion](https://geekhack.org/index.php?topic=94796.50), vendors considered splitting the remaining sets.
- **Advancing another shop’s money.** In [Prototypist’s account of GMK Euler](https://prototypist.net/blogs/jaes_ramblings/gmk-euler-project-the-captus-cash-crash), one vendor paid up front for both its own sets and another vendor’s share. The other share accounted for over 90% of that order.

These accounts explain the choice of keycaps. The examples above use separate, illustrative orders. BeforeStock has no commercial relationship with the businesses cited here.

A spreadsheet can total the requests. The harder question is which customers would join **if** the price changed, which shops could afford to make that happen, and whether each would still agree to its bill. BeforeStock carries that decision through to payment.

## How to run

**On the web** · [Open BeforeStock](https://beforestock-production.up.railway.app/). Press **+** beside Loop Supply, then **See the purchase →**. [Continue through payment](#pay-the-supplier-on-railway) to try Stellar in your browser.

**On your machine** · Install Node.js 24.13.0 or newer with npm. Clone the repository and install dependencies once.

```sh
git clone https://github.com/chizzydev/BeforeStock.git
cd BeforeStock
npm ci
```

Start the app with one command.

```sh
npm start
```

Open [http://127.0.0.1:4283/](http://127.0.0.1:4283/). No environment file, supplied keys, funded account or wallet extension required. Node may show an experimental SQLite warning.

| Choose a route | Planning | Payment |
|---|---|---|
| Live website | Drafts stay in the page until you start a payment group. | Try every role yourself or invite shops on separate devices. |
| Local app | Keep orders in SQLite, import shop offers by CSV, duplicate a draft, request changes and reopen a proposal for review. | Use separate browser profiles on the same machine. Local invitations use the loopback address. |

Planning works without Stellar. Payment requires internet access, available testnet services and a browser that supports Ed25519 in Web Crypto. Use a recent Edge or Chrome browser over HTTPS or the local address above.

| Optional setting | Default | Purpose |
|---|---|---|
| `PORT` | `4283` | Local server port |
| `BEFORESTOCK_DB` | `data/orders4.sqlite` | Local order database |

If port 4283 is busy, set `PORT` to a free port before starting (for example, `$env:PORT="4392"` in PowerShell) and open that port instead. Keep the same browser profile, address, port and database to resume a purchase. Run one writer per database. Use the local server on a trusted machine. Keep invitation links private.

## Pay the supplier on Railway

After **See the purchase →**, choose **Set up payment**. You can also start from a feasible custom order. Leave more than a minute before the quote closes to start a group. Everyone in the group can see the order and shop limits. The app controls the test supplier account.

**Trying it yourself**

1. Choose **Prepare all shop accounts**. You control a separate test identity for each shop.
2. Review the supplier, the amount and the extra stock for each shop. Approve each share.
3. Choose **Prepare joint payment**. Sign separately for each shop.
4. Choose **Submit payment** once. Wait for **Supplier payment confirmed**. Use **Check payments** to see the transfers, **Export CSV** to save the figures or **Print purchase** for a copy.

**Inviting separate shops**

1. Choose **Invite separate shops**. Give each shop its own private link. Each link works once, expires after 30 minutes and is replaced if you generate another.
2. Each shop chooses **Join as a shop** in a different browser profile or on a different device. Use **Refresh** after each handoff.
3. The organizer selects **Prepare group accounts**. Each shop refreshes and chooses **Prepare my account**.
4. Each shop reviews and approves its share. The organizer prepares the joint payment. Each shop signs from its browser. The organizer submits once all signatures are in.

| If this happens | What to do |
|---|---|
| A shop declines | The purchase stops. Use **Request fresh reviews** to ask everyone again. Changed terms need a new hosted purchase. |
| Account setup pauses | Wait for the cooldown and resume. You can still compare orders. |
| Signing expires | The signing window lasts up to five minutes. Check the status and request fresh reviews when available. |
| The connection drops after submission | Open **Saved purchases** in the original browser profile. Refresh and choose **Check payment**. Keep the same transaction until its outcome is known. If offered, **Resend same transaction** sends the original signed payment again. Starting a replacement risks paying twice. |

### Match the supplier’s payment to the order

Use **Export CSV** after confirmation. Each shop’s row shows the quantities to supply, how many are for its shelves and what it paid. Match **Source** and **Paid BSUSD** to the sender and amount in **Check payments**. Check that every transfer has the same destination, issuer and transaction hash.

For Tidepool, the supplier should see three transfers totaling **40,650 BSUSD**. The CSV lists the network fee once for the group. Keep it separate from the merchandise total. Save the export while the purchase is available, normally seven days after submission.

<details>
<summary>Local drafts, CSV import and supplier access</summary>

On a local draft, choose **Import CSV** and **Download CSV example**. Keep the column names, enter one row per shop and review the rows before saving. Imports add prepared offers. They do not give anyone permission to sign for a shop.

Use **Create supplier invitation** to share read-only access to the quote and proposed purchase. The supplier and lead buyer can download the allocation CSV. A draft records what the shops want to buy. Only a confirmed receipt establishes payment.

</details>

<details>
<summary>Local payment steps and how to revise a purchase</summary>

1. For Tidepool, choose **Set up group payment** on the local home screen before pressing **+**. For another feasible purchase with at least two shops, choose **Set up payment** on the order desk. This creates a separate testnet order.
2. Prepare the supplier and test accounts. Open each shop invitation in a separate persistent browser profile. Each shop prepares its own account. One operator switching sample roles is useful for exploration but does not demonstrate independent control.
3. For Tidepool, Loop Supply opens **My offer**, raises **Maximum extra Accent kit** from 1 to 2 and chooses **Save my offer**. On the order desk, the lead buyer chooses **Propose selected purchase**. Each shop reviews its own items, extra stock and total. A refusal or changed terms require fresh agreement.
4. Choose **Prepare joint payment**. Each paying shop checks its share and signs the same transaction. Once all signatures are present, the lead buyer submits once.
5. Wait for confirmation. Compare the supplier receipt and CSV with the transaction operations. All required signatures make the payment ready to submit. **Confirmed** means the network accepted the payment.

If account preparation is rate limited, wait for the indicated cooldown and resume. If a response is lost after submission, reopen the same order and check its transaction. Do not create a replacement while the first outcome is unknown.

When reviewing a local proposal, a shop can **Request a change** with a note. The lead buyer can **Reopen to revise**. Previous decisions clear so shops can review the new figures.

</details>

## Inspect two recorded testnet purchases

These two purchases ran through the public Railway app. Tidepool used the guided route. The cups used separate automated browser contexts for the organizer and the two shops. A shop declined the first round. After fresh approvals, the browser lost the submission response and recovered the same payment by hash.

| Order | Shop payments in BSUSD | Supplier receives | Transaction and operations |
|---|---|---:|---|
| Tidepool | 14,723 + 14,275 + 11,652 | 40,650 | [Ledger 6351933](https://horizon-testnet.stellar.org/transactions/3728437dd5df96dbbea3d404f51469b32698c06c5d95c1ea9a19d5180dc53d44) · [3 payments](https://horizon-testnet.stellar.org/transactions/3728437dd5df96dbbea3d404f51469b32698c06c5d95c1ea9a19d5180dc53d44/operations) |
| Stoneware cups | 200.75 + 164.25 | 365 | [Ledger 6351951](https://horizon-testnet.stellar.org/transactions/3772a528d343eabbc9acc3ba81dd2f1c046f021bd5e4d23a25f8c1aa55d765d9) · [2 payments](https://horizon-testnet.stellar.org/transactions/3772a528d343eabbc9acc3ba81dd2f1c046f021bd5e4d23a25f8c1aa55d765d9/operations) |

<details>
<summary>Copy the transaction hashes</summary>

- Tidepool `3728437dd5df96dbbea3d404f51469b32698c06c5d95c1ea9a19d5180dc53d44`
- Stoneware cups `3772a528d343eabbc9acc3ba81dd2f1c046f021bd5e4d23a25f8c1aa55d765d9`

</details>

From the repository root after installation, check these two records without creating accounts or sending payments.

```sh
node hosting/receipts.mjs
```

Check that the transaction succeeded and that its payments have distinct sources, one destination and the same asset issuer within that order. Each group uses its own test issuer. Testnet resets can remove historical records. A fresh run produces new accounts and a new hash.

### Tidepool with three separate invitations

[Watch the shops approve and sign this purchase](https://youtu.be/r4DMbWpwQSM), then compare their payments with the Stellar record below.

For this recorded purchase, one operator used four separate browser sessions, one for the organizer and one for each invited shop. The recording shortens account setup and network waits. This is a different transaction from the guided Tidepool run above.

[Transaction on ledger 6355635](https://horizon-testnet.stellar.org/transactions/1760307a2459b512ef14e19012f3fcfe1fb90cf0cffd61fad69211238787bb3e) · [Three shop transfers](https://horizon-testnet.stellar.org/transactions/1760307a2459b512ef14e19012f3fcfe1fb90cf0cffd61fad69211238787bb3e/operations)

`1760307a2459b512ef14e19012f3fcfe1fb90cf0cffd61fad69211238787bb3e`

Look for `successful: true` and `operation_count: 3`. In the operations, match the three source accounts to the amounts **14,723**, **14,275** and **11,652 BSUSD**. All three transfers go to the same supplier. Together they account for **40,650 BSUSD**. The command above checks only the two earlier purchases.

## How it works

### How BeforeStock chooses an order

The [purchasing code](src/domain.ts) checks combinations of supplier prices. At each price it counts customers who can afford their **complete** request. It then works out whether the shops can cover any shortfall within their limits. A lower price only counts if the resulting quantities actually earn it.

Each shop sets how many extras it will take, how much it will spend on those extras, and its total merchandise budget. The stock cost is part of that total. BeforeStock compares feasible plans in this order.

1. Serve the most complete customer orders.
2. Minimize the total merchandise bill.
3. Minimize the number of extra pieces.
4. Minimize the largest amount any one shop spends on extra stock.

When no purchase fits, the planner can suggest the smallest increase in stock capacity it finds, even across several shops. Both spending limits still apply. A suggestion leaves the original offers unchanged.

For example, two shops each need seven tins at $3.75. The minimum is 17. Each shop can spend $7.50 on extras and $33.75 overall, but both initially offer to take zero extras. Neither can afford all three. On the local order desk, **Find a better order** shows how they can split the gap, two tins at one shop and one at the other.

### What Stellar does

A shop can agree to a quote without moving money. Signing is a separate step. Each shop signs the same transaction, which specifies the supplier and every shop’s transfer. No shop has to collect the others’ money.

```mermaid
flowchart TD
    A["Shops review items and totals"] --> B["Each shop approves its share"]
    B --> C["Organizer prepares one transaction"]
    C --> D["Each shop signs in its browser"]
    D --> E["Organizer submits to Stellar testnet"]
    E --> F["BeforeStock checks the transaction hash"]
    F --> G["Confirmed receipt or payment status"]
```

BeforeStock uses Stellar’s built-in payments. The transaction contains one payment operation per paying shop. A separate account covers the network fee. There is no contract to deploy. Stellar applies all the transfers together or none of them. A failed transaction can still incur a network fee. BeforeStock checks the network result before showing a receipt. If the response goes missing, it can look up the same transaction by its hash. A missing result alone does not establish failure.

| Follow the purchase in the code | Responsibility |
|---|---|
| [Examples](src/sample.ts) · [Calculations](src/domain.ts) | Customer limits, supplier prices, stock allocation and comparisons in integer cents |
| [Web planner](hosting/planner.js) · [Local interface](public/app.js) · [Local order service](src/server.ts) | Compare quantities in the browser or manage saved drafts and revisions locally |
| [Checkout](hosting/checkout.js) · [Hosted groups](hosting/groups.mjs) | Recalculate the selected plan, invite shops, collect decisions and manage expiry |
| [Browser signer](src/browser-signing.ts) · [Transaction rules](src/payment.ts) | Rebuild the expected transaction and sign with a key kept in the shop’s browser |
| [Payment service](src/payment-service.ts) · [Stellar client](src/stellar.ts) | Collect signatures, save the signed transaction before submission and check the ledger result |

## Pilot limits

- **Orders.** Up to six shops and 1,000 customer orders. One required product and one optional matching item, up to three price levels per product, two complete-set price limits per shop and 20 extra units per product per shop. Prices are in USD. Times use UTC.
- **Money.** BSUSD is a test asset with no cash value. Addresses and amounts are public. The operator controls the issuer, supplier and fee accounts. The service has no mainnet checkout.
- **Access.** Keep the original browser profile. The signing key stays there. A database backup alone cannot restore it. Hosted purchases last 24 hours unless submitted. Export the receipt before access expires.
- **Commercial scope.** A supplier would have to accept this arrangement. The pilot does not verify merchant identities, guarantee production or delivery, hold funds in escrow or handle refunds. The examples demonstrate calculations and test payments. They do not measure sales or savings achieved by participating merchants.

<details>
<summary>Rebuild the hosted app and configure persistent storage</summary>

After `npm ci`, run these commands from the repository root.

```sh
npm run build:planner
npm run start:planner
```

Open [the planner on port 4300](http://127.0.0.1:4300/). Without storage and an encryption key, this preview only runs the planner. To enable hosted-style settlement locally, set `PILOT_DIR` to a private persistent folder and `PILOT_KEY` to a privately generated random 32-byte key encoded as 64 lowercase hex characters before starting. Keep the key separate from the database. Losing it makes purchases unrecoverable. Never commit either.

The [build](hosting/build.mjs) creates seven files in `build/`. Only these files belong in the deployment context. The [server](hosting/server.mjs) expects the exact BeforeStock HTTPS origin behind Railway. A different operator must explicitly set their own trusted origin in the source. Use one replica with a dedicated persistent volume mounted at `/data`, the same secret across deployments, and a health check at `/health`. Set `PAUSE_SETUP=1` to pause account preparation. Never expose the local order service publicly.

[Hosted groups](hosting/groups.mjs) use an HttpOnly session cookie and single-use invitation fragments. The [store](hosting/store.mjs) encrypts records with AES-GCM and locks SQLite to one writer. New groups last 24 hours. On submission the retention window extends to seven days. The browser stores a recent purchase list, review fingerprints and non-exportable keys.

[Account preparation](hosting/provision.mjs) reuses a disposable fee reserve to create fresh group accounts. The server controls the issuer, recipient and fee accounts. Shop signing keys stay in their browsers. The browser reconstructs the payment, checks the reviewed order and signs its exact transaction hash. The coordinator saves the final envelope before submission and verifies the resulting ledger operations. This is a rate-limited testnet service without identity checks or guaranteed availability.

</details>

## Run the checks

The [calculation tests](tests/domain.test.ts) compare the planner with an exhaustive search on small orders. The [order tests](tests/api.test.ts) cover revisions, imports and recovery. The [payment tests](tests/payment.test.ts) cover changed payment details, missing signatures, refusals, expiry and interrupted submissions.

Run these from the repository root after `npm ci`. On Windows the browser checks use Edge. Elsewhere, install Chromium with `npx playwright install chromium` if needed.

```sh
npm run format:check
npm run typecheck
npm run build
npm test
npm run test:browser
npm run build:planner
npm run test:planner
npm run test:hosted
```

To compare a deployment with your build, run `npm run test:planner -- https://beforestock-production.up.railway.app`. Run `npm run test:live` separately when deliberately exercising the test network. It creates disposable accounts and depends on public testnet services.

See [third-party notices](THIRD-PARTY-NOTICES.txt) for bundled dependency credits.

## License

[MIT](LICENSE) · Copyright © 2026 chizzydev
