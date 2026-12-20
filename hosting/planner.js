import { checkout } from "./checkout.js";
import {
  solve,
  suggestions,
  validateQuote,
  validateOffers,
} from "../src/domain.ts";
import { sample } from "../src/sample.ts";
let order,
  entry,
  selection = 0;
const main = document.querySelector("#main"),
  notice = document.querySelector("#notice"),
  identity = document.querySelector("#identity");
const money = (c) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: c % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(c / 100);
const decimal = (c) => (c / 100).toFixed(2);
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const btn = (label, action, cls = "", extra = "") =>
  `<button type="button" class="btn ${cls}" data-action="${action}" ${extra}>${label}</button>`;
const link = (label, view) =>
  `<a class="btn secondary" href="#" data-view="${view}">${label}</a>`;
const pill = (label, cls = "") =>
  `<span class="pill ${cls}">${esc(label)}</span>`;
const field = (label, name, value = "", type = "text", extra = "", hint = "") =>
  `<label class="field">${esc(label)}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}>${hint ? `<small>${esc(hint)}</small>` : ""}</label>`;
const num = (label, name, value = 0, max = 1000) =>
  field(label, name, value, "number", `min="0" max="${max}" step="1" required`);
const cash = (label, name, value = 0) =>
  field(
    label,
    name,
    decimal(value),
    "text",
    'inputmode="decimal" required maxlength="10"',
  );
const date = (iso) =>
  new Date(iso).toLocaleString("en-US", {
    timeZone: "UTC",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " UTC";
const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);
const pairs = (o) => sum(o.bundles, (b) => b.qty);
function art(q, compact = false, highlight = false) {
  if (q.artwork === "journals")
    return '<div class="books" role="img" aria-label="Three clothbound journals"><i></i><i></i><i></i></div>';
  if (q.artwork !== "tidepool")
    return `<div class="spec">${[q.base, q.accent]
      .filter(Boolean)
      .map(
        (item, i) =>
          `<div class="product-block"><small>${i ? "Matching accessory" : "Order item"}</small><strong>${esc(item.name)}</strong><span>Minimum · ${count(item.tiers[0].min, "unit")}</span></div>`,
      )
      .join("")}</div>`;
  const rows = [
    ["ESC", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "−", "+", "←"],
    ["TAB", "Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "[", "]", "↵"],
    ["CAPS", "A", "S", "D", "F", "G", "H", "J", "K", "L", ";", '"', "ENTER"],
    ["SHIFT", "Z", "X", "C", "V", "B", "N", "M", ",", ".", "/", "SHIFT"],
    ["CTRL", "ALT", "◆", "SPACE", "◆", "ALT", "CTRL", "↑", "↓"],
  ];
  const key = (label, i, row) =>
    `<span class="key ${label === "ESC" || label === "↵" ? "warm" : i === 0 || i === row.length - 1 || label === "SPACE" ? "deep" : label === "◆" || label === "↑" || label === "↓" ? "teal" : ""}" ${label === "SPACE" ? 'style="flex:5"' : label === "SHIFT" || label === "ENTER" || label === "CAPS" ? 'style="flex:1.65"' : ""}>${esc(label)}</span>`;
  return `<div class="art ${compact ? "compact" : ""}" role="img" aria-label="Original Tidepool keycap set, porcelain and cobalt keys with citron accents"><div class="art-label">TIDEPOOL / 01</div><div class="keyboard"><div class="board">${rows.map((r) => `<div class="keyrow">${r.map(key).join("")}</div>`).join("")}</div><div class="accents ${highlight ? "highlight" : ""}"><div class="keyrow"><span class="key warm">ESC</span><span class="key teal">◆</span><span class="key deep">↑</span><span class="key warm">↵</span></div><div class="keyrow"><span class="key deep">←</span><span class="key warm">↓</span><span class="key teal">→</span><span class="key warm">✻</span></div></div></div><div class="art-meta">BASE KIT / MATCHING ACCENTS</div></div>`;
}
function landing(changed = false) {
  const { quote: q, offers, changes = [] } = entry;
  const change = changes[0],
    plan = change?.plan;
  const [first, next] = q.accent.tiers,
    base = q.base.tiers[0];
  const high = base.price + first.price;
  const eligible = (price) =>
    sum(offers, (s) => sum(s.bundles, (b) => (b.ceiling >= price ? b.qty : 0)));
  const firm = eligible(high),
    waiting = eligible(base.price + next.price) - firm;
  const initial = sum(offers, (s) => s.baseOnly) + firm;
  const stock = sum(offers, (s) => s.extraAccent);
  const target = next.min,
    possible = firm + waiting + stock;
  const own = plan?.allocations.find((a) => a.id === change.id);
  const active = changed && plan;
  const bar = (label, count, goal) =>
    `<div class="gauge"><div><span>${label}</span><b>${count} <small>/ ${goal}</small></b></div><meter value="${count}" max="${goal}" aria-label="${label}"></meter></div>`;
  const more = entry.more.best,
    plain = entry.more.alternatives.find(
      (p) => !p.extras && p.customerOrders === more.customerOrders,
    ),
    j = entry.journals.best;
  main.innerHTML = `<div class="intro"><h1>Buy together. Pay one supplier.</h1><p>Combine orders from independent shops, compare supplier prices and split extra stock.</p></div><div class="catalog-title"><div><div class="eyebrow">Unlock orders</div><h2>${esc(q.name)} · Keycaps</h2></div>${btn(active ? "Explore without the extra kit" : "Open order →", "sample", "secondary", 'data-kind="tidepool"')}</div>
 <section class="hero ${active ? "changed" : ""}">
 <div class="plate">${art(q, false, !!active)}<div class="plate-strip"><span>${esc(q.supplier)}</span><span>${esc(q.base.name)} + ${esc(q.accent.name)}</span></div></div>
 <div class="workbench">
 <div class="eyebrow">${count(offers.length, "shop")} &nbsp; / &nbsp; ${active ? "Stock preview" : "Supplier minimum"}</div>
 <h2>${active ? plan.customerOrders + " orders meet the minimum." : "One extra kit could unlock " + waiting + " orders."}</h2>
 <p>${active ? `At ${plan.accent} accents, each drops to ${money(plan.accentPrice)}. A set costs ${money(plan.basePrice + plan.accentPrice)}, bringing ${plan.customerOrders - initial} buyers in.` : `${initial} orders are affordable now. The supplier needs ${base.min}. At ${target} accent kits, the set falls from ${money(high)} to ${money(base.price + next.price)} and ${waiting} more buyers can join.`}</p>
 ${bar("Base kits · minimum", active ? plan.base : initial, base.min)}
 ${bar(active ? "Accent kits · proposed" : "Possible accents · including waiting buyers", active ? plan.accent : possible, target)}
 <div class="equation">${firm} pairs + ${waiting} ${active ? "new orders" : "waiting"} + ${active ? plan.extras : stock} for stock</div>
 ${
   change
     ? `<div class="adjust"><div><strong>${esc(change.name)} · extra accents</strong><div class="small">${active ? money(plan.accentPrice) + " for one more · " + money(own.stockCost) + " for " + count(own.extraAccent, "unit") + " · " + money(own.total) + " shop total" : "Try +1 at " + money(plan.accentPrice) + " for stock"}</div></div>
 <div class="stepper">${btn("−", "undo-stock", "secondary", 'aria-label="Remove one extra accent" ' + (!active ? "disabled" : ""))}<output>${change.from + (active ? 1 : 0)}</output>${btn("+", "add-stock", "", 'aria-label="Add one extra accent" ' + (active ? "disabled" : ""))}</div></div>`
     : ""
 }
 ${active ? btn("See the purchase →", "review-stock", "review-stock") : ""}
 </div></section>
 <div class="paths"><button data-action="sample" data-kind="two-more" aria-label="Compare Two More"><span>Lower the quote ↗</span>Buy ${more.base + more.accent - plain.base - plain.accent} more pieces. Pay ${money(plain.total - more.total)} less.</button><button data-action="sample" data-kind="journals"><span>Share stock ↗</span>Split ${j.extras} extra journals across ${j.allocations.length} shops.</button></div>
 <section class="manifest"><div class="section-head"><h2>Shop orders</h2><span>${active ? "Purchase preview · " + money(plan.total) : "Customer requests"}</span></div>
 ${offers
   .map((s) => {
     const a = active && plan.allocations.find((a) => a.id === s.id);
     return `<div class="manifest-row"><strong>${esc(s.name)}</strong><span>${s.baseOnly} base only</span><span>${pairs(s)} ${active ? "sets" : "set requests"}</span><span>${count(a ? a.extraAccent : s.extraAccent, "extra accent")}${a ? "" : " max"}</span>${a ? `<b>${money(a.total)}</b>` : ""}</div>`;
   })
   .join("")}</section>
 `;
  if (changed)
    document
      .querySelector('[data-action="undo-stock"]')
      .focus({ preventScroll: true });
}
function blankQuote() {
  return {
    name: "",
    supplier: "",
    expires: new Date(Date.now() + 14 * 86400000).toISOString(),
    timezone: "UTC",
    currency: "USD",
    base: { name: "", tiers: [{ min: 1, price: 0 }] },
    accent: null,
    artwork: "neutral",
  };
}
function tierFields(prefix, t, i) {
  return `<div class="tier">${num(prefix === "base" ? "Base minimum quantity" : "Accessory minimum quantity", prefix + "Min", t.min, 1120)}${cash(prefix === "base" ? "Base price per item ($)" : "Accessory price per item ($)", prefix + "Price", t.price)}${i ? btn("Remove", "remove-tier", "subtle small-btn") : ""}</div>`;
}
function productFields(p, prefix) {
  return `<fieldset><legend>${prefix === "base" ? "Required product" : "Matching accessory"}</legend>${field(prefix === "base" ? "Base product name" : "Accessory name", prefix + "Name", p.name, "text", 'required maxlength="80"')}<div data-tiers="${prefix}">${p.tiers.map((t, i) => tierFields(prefix, t, i)).join("")}</div>${btn("Add volume discount", "add-tier", "subtle small-btn", `data-product="${prefix}"`)}</fieldset>`;
}
function quoteForm(q, isNew = false) {
  main.innerHTML = `<a class="back" href="#" data-view="back">← Back</a><div class="form-shell"><div class="form-title"><div class="eyebrow">Supplier quote</div><h1>${isNew ? "Start an order" : "Revise the quote"}</h1><p class="muted">Start with the supplier’s minimum and unit price. Add shop orders next.</p></div><section class="panel"><form class="form" id="quote-form" data-new="${isNew}"><div class="fields">${field("Order name", "name", q.name, "text", 'required maxlength="80"')}${field("Supplier or buying agent", "supplier", q.supplier, "text", 'required maxlength="80"')}${field("Closing date and time (UTC)", "expires", q.expires.slice(0, 16), "datetime-local", "required")}${field("Currency", "currency", "USD", "text", "readonly")}</div>${productFields(q.base, "base")}<label class="field"><span>Include a matching accessory</span><input type="checkbox" name="hasAccent" ${q.accent ? "checked" : ""}></label><div id="accent-fields" ${q.accent ? "" : "hidden"}>${productFields(q.accent || { name: "", tiers: [{ min: 1, price: 0 }] }, "accent")}</div><p class="helper">Each discount applies to the whole quantity. For example, at 200 units for $20 each, all 200 cost $20 each. Exclude shipping and taxes.</p><div class="actions"><button class="btn" type="submit">${isNew ? "Create order" : "Save revised quote"}</button>${isNew ? '<a class="btn secondary" href="#" data-view="back">Cancel</a>' : link("Cancel", "quote")}</div></form></section></div>`;
  setAccent();
}
function setAccent() {
  const f = document.querySelector("#quote-form");
  if (!f) return;
  const checked = f.elements.hasAccent.checked,
    box = document.querySelector("#accent-fields");
  box.hidden = !checked;
  box
    .querySelectorAll("input,button")
    .forEach((el) => (el.disabled = !checked));
}
function readMoney(v) {
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(v))
    throw Error("Enter dollar amounts with up to two decimal places.");
  const [w, f = ""] = v.split(".");
  return Number(w) * 100 + Number(f.padEnd(2, "0"));
}
function readQuote(form) {
  const f = new FormData(form);
  const product = (p) => ({
    name: f.get(p + "Name"),
    tiers: f.getAll(p + "Min").map((min, i) => ({
      min: Number(min),
      price: readMoney(f.getAll(p + "Price")[i]),
    })),
  });
  return {
    name: f.get("name"),
    supplier: f.get("supplier"),
    expires: new Date(f.get("expires") + "Z").toISOString(),
    timezone: "UTC",
    currency: "USD",
    base: product("base"),
    accent: f.has("hasAccent") ? product("accent") : null,
    artwork:
      order &&
      order.quote.artwork !== "neutral" &&
      f.get("baseName") === order.quote.base.name &&
      (!f.has("hasAccent") || f.get("accentName") === order.quote.accent?.name)
        ? order.quote.artwork
        : "neutral",
  };
}
function quoteSummary(q) {
  return `<div class="two-col">${[q.base, q.accent]
    .filter(Boolean)
    .map(
      (p) =>
        `<div class="quote-item"><h3>${esc(p.name)}</h3><table class="quote-table"><thead><tr><th>At least</th><th>Each</th></tr></thead><tbody>${p.tiers.map((t) => `<tr><td>${t.min} ${t.min === 1 ? "unit" : "units"}</td><td><strong>${money(t.price)}</strong></td></tr>`).join("")}</tbody></table></div>`,
    )
    .join("")}</div>`;
}
function allocationTable(plan, decisions = false) {
  const accent = !!order.quote.accent;
  return `<div class="table-wrap allocation-wrap" tabindex="0" role="region" aria-label="Shop allocations"><table class="table allocation-table"><thead><tr><th>Shop</th><th class="num">Base</th>${accent ? '<th class="num">Accessory</th>' : ""}<th class="num">Extra stock</th><th class="num">Stock cost</th><th class="num">Total</th>${decisions ? "<th>Decision</th>" : ""}</tr></thead><tbody>${plan.allocations.map((a) => `<tr><td data-label="Shop"><strong>${esc(a.name)}</strong><br><span class="small">${count(a.customers, "customer")}${a.excluded ? " · " + a.excluded + " excluded" : ""}</span></td><td class="num" data-label="Base units">${a.base}</td>${accent ? `<td class="num" data-label="Accessory units">${a.accent}</td>` : ""}<td class="num" data-label="Extra stock">${a.extraBase + a.extraAccent}${a.extraBase + a.extraAccent ? `<br><span class="small">${[a.extraBase ? `${count(a.extraBase, "base unit")}` : "", a.extraAccent ? `${count(a.extraAccent, "accessory unit")}` : ""].filter(Boolean).join(" + ")}</span>` : ""}</td><td class="num" data-label="Stock cost">${money(a.stockCost)}</td><td class="num" data-label="Merchandise total"><strong>${money(a.total)}</strong></td>${decisions ? `<td data-label="Decision">${esc(order.proposal.approvals[a.id] || "Awaiting review")}${order.proposal.notes[a.id] ? `<br><span class="small">${esc(order.proposal.notes[a.id])}</span>` : ""}</td>` : ""}</tr>`).join("")}</tbody><tfoot><tr><td data-label="Shop">Total</td><td class="num" data-label="Base units">${plan.base}</td>${accent ? `<td class="num" data-label="Accessory units">${plan.accent}</td>` : ""}<td class="num" data-label="Extra stock">${plan.extras}</td><td class="num" data-label="Stock cost">${money(plan.stockCost)}</td><td class="num" data-label="Merchandise total">${money(plan.total)}</td>${decisions ? "<td></td>" : ""}</tr></tfoot></table></div>`;
}
function planStats(p) {
  return `<div class="stat-line"><span>Complete customer orders</span><strong>${p.customerOrders}</strong></div><div class="stat-line"><span>${esc(order.quote.base.name)}</span><strong>${p.base} × ${money(p.basePrice)} = ${money(p.base * p.basePrice)}</strong></div>${p.accent ? `<div class="stat-line"><span>${esc(order.quote.accent.name)}</span><strong>${p.accent} × ${money(p.accentPrice)} = ${money(p.accent * p.accentPrice)}</strong></div>` : ""}<div class="stat-line"><span>Extra stock included</span><strong>${p.extras} ${p.extras === 1 ? "unit" : "units"} · ${money(p.stockCost)}</strong></div><div class="stat-line"><span>Total merchandise</span><strong>${money(p.total)}</strong></div>`;
}
function demandGroups(p) {
  const price = p?.accent ? p.basePrice + p.accentPrice : null;
  return `<details><summary>Customer groups and their price limits</summary><div class="table-wrap" tabindex="0" role="region" aria-label="Customer groups"><table class="table"><thead><tr><th>Shop</th><th>Base only</th><th>Need both</th><th>Pair limit</th><th>At this plan</th></tr></thead><tbody>${order.offers.flatMap((s) => (s.bundles.length ? s.bundles.map((b, i) => `<tr><td>${esc(s.name)}</td><td>${i ? "—" : s.baseOnly}</td><td>${b.qty}</td><td>${money(b.ceiling)}</td><td>${!b.qty ? "—" : price !== null && b.ceiling >= price ? "Included" : !p ? "Waiting for a feasible purchase" : price === null ? "No accessory run" : "Above their limit"}</td></tr>`) : [`<tr><td>${esc(s.name)}</td><td>${s.baseOnly}</td><td>0</td><td>—</td><td>Base only</td></tr>`])).join("")}</tbody></table></div></details>`;
}
function diagnostics() {
  return `<details><summary>How quantities affect price</summary><div class="table-wrap" tabindex="0" role="region" aria-label="Price options"><table class="table"><thead><tr><th>Unit prices</th><th>Customers</th><th>Explanation</th></tr></thead><tbody>${order.result.diagnostics.map((d) => `<tr><td>${money(d.basePrice)}${d.accentPrice ? " + " + money(d.accentPrice) : " · base only"}</td><td>${d.baseDemand} base${d.accentPrice ? " / " + count(d.accentDemand, "accessory unit") : ""}</td><td>${esc(d.reason)} ${d.baseMin > d.baseDemand + d.baseCapacity ? `${d.baseMin - d.baseDemand - d.baseCapacity} more base needed. ` : ""}${d.accentMin > d.accentDemand + d.accentCapacity ? `Short by ${count(d.accentMin - d.accentDemand - d.accentCapacity, "accessory unit")}.` : ""}</td></tr>`).join("")}</tbody></table></div></details>`;
}

function count(n, word) {
  return n + " " + word + (n === 1 ? "" : "s");
}
function sameBuyers(a, b) {
  return (
    a.customerOrders === b.customerOrders &&
    a.allocations.every((x) =>
      b.allocations.some(
        (y) =>
          x.id === y.id && x.customers === y.customers && x.pairs === y.pairs,
      ),
    )
  );
}
function shopImpact(a, baseline, editable) {
  const offer = order.offers.find((x) => x.id === a.id);
  const prior = baseline?.allocations.find((x) => x.id === a.id);
  const delta = prior ? a.total - prior.total : 0;
  const extras = [
    a.extraBase ? esc(order.quote.base.name) + " × " + a.extraBase : "",
    a.extraAccent ? esc(order.quote.accent.name) + " × " + a.extraAccent : "",
  ]
    .filter(Boolean)
    .join(" + ");
  return `<article class="impact"><div><b>${esc(a.name)}</b>${editable ? btn("Edit limit", "seat", "subtle small-btn", `data-id="${esc(a.id)}" data-edit="yes"`) : ""}</div>
 <strong>${money(a.total)}</strong>
 ${prior ? `<div class="${delta > 0 ? "increase" : "difference"}">${delta ? money(Math.abs(delta)) + (delta > 0 ? " more" : " less") : "Unchanged"} vs. ${money(prior.total)}</div>` : ""}
 <p>${count(a.customers, "customer order")} · ${a.excluded ? a.excluded + " excluded" : "all included"}</p>
 <div>${extras ? "Stock: " + extras + " · " + money(a.stockCost) : "No extra stock"}</div>
 <small>Limits · ${money(offer.stockBudget)} stock / ${money(offer.totalBudget)} total</small></article>`;
}
function commercialSummary() {
  const q = order.quote,
    best = order.result.best,
    p = plans()[selection] || best;
  if (!order.offers.length || order.proposal) return "";
  const baseline = p?.extras
    ? plans().find((a) => !a.extras && sameBuyers(a, p))
    : null;
  const lead = order.role === "lead";
  if (!p) {
    const requested = sum(order.offers, (o) => o.baseOnly),
      short = q.base.tiers[0].min - requested;
    if (q.accent) return "";
    const price = q.base.tiers[0].price;
    const room = (o) =>
      Math.max(
        0,
        Math.min(
          o.extraBase,
          Math.floor(o.stockBudget / price),
          Math.floor(o.totalBudget / price) - o.baseOnly,
        ),
      );
    const capacity = sum(order.offers, room);
    const blockers = order.offers.filter(
      (o) => room(o) < o.extraBase || o.totalBudget < price * o.baseOnly,
    );
    return `<section class="insight"><h2>${count(requested, "customer order")} · ${q.base.tiers[0].min} minimum</h2>At ${money(price)} each, shops can cover up to ${capacity} extra. ${short > capacity ? short - capacity + " more needed." : ""} ${blockers.length ? "Check budgets at " + blockers.map((o) => esc(o.name)).join(", ") + "." : ""} ${lead ? link("Review shop limits", "shops") : ""}</section>`;
  }
  const units = p.base + p.accent;
  const title =
    baseline && baseline.total > p.total
      ? `Buy ${units - baseline.base - baseline.accent} more. Pay ${money(baseline.total - p.total)} less.`
      : p.extras
        ? `Share ${count(p.extras, "extra piece")} for ${money(p.stockCost)}`
        : planName(p, best);
  const line = (a) =>
    `${a.base} × ${esc(q.base.name)} at ${money(a.basePrice)}${a.accent ? " + " + a.accent + " × " + esc(q.accent.name) + " at " + money(a.accentPrice) : ""} = <strong>${money(a.total)}</strong>`;
  return `<section class="insight"><div class="eyebrow">Selected quote · ${count(p.customerOrders, "customer order")}${p.excluded ? " · " + p.excluded + " excluded" : ""}</div><h2>${title}</h2>
 ${baseline ? "<div>Customer quantities · " + line(baseline) + "</div>" : ""}<div>${line(p)}</div>
 ${baseline ? "<div>Same customers. Each volume price applies to every unit of that product.</div>" : ""}
 <div class="shares">${order.offers
   .map((o) =>
     shopImpact(
       p.allocations.find((a) => a.id === o.id),
       baseline,
       lead,
     ),
   )
   .join("")}</div>
 <div class="quote-foot"><h3>${count(p.customerOrders, "customer")} can be served.</h3><b>${money(p.total)} merchandise total</b></div></section>`;
}
function planName(p, best) {
  if (p.customerOrders < best.customerOrders)
    return (
      best.customerOrders -
      p.customerOrders +
      (best.customerOrders - p.customerOrders === 1
        ? " fewer customer"
        : " fewer customers")
    );
  if (!p.extras) return "Customer quantities only";
  return (
    "Add " +
    [
      ["extraBase", order.quote.base],
      ["extraAccent", order.quote.accent],
    ]
      .map(([field, item]) => {
        const n = sum(p.allocations, (a) => a[field]);
        return n ? n + " × " + esc(item.name) : "";
      })
      .filter(Boolean)
      .join(" + ")
  );
}
function plans() {
  return [order.result.best, ...order.result.alternatives];
}
function blankOffer() {
  return {
    id: "",
    name: "",
    baseOnly: 0,
    bundles: [],
    extraBase: 0,
    extraAccent: 0,
    stockBudget: 0,
    totalBudget: 0,
    confirmed: false,
  };
}
function offerFields(o, add = false) {
  const accent = !!order.quote.accent,
    groups = [
      o.bundles[0] || { qty: 0, ceiling: 0 },
      o.bundles[1] || { qty: 0, ceiling: 0 },
    ];
  const customers = `<fieldset><legend>Customer orders</legend><div class="form-stack">${field("Shop name", "name", o.name, "text", 'required maxlength="80"')}${num("Customers who ordered only " + order.quote.base.name, "baseOnly", o.baseOnly)}${accent ? `<p class="helper">Enter groups of customers who need both products at the same maximum price. Leave unused groups at zero.</p>${groups.map((b, i) => `<div class="fields">${num("Pair group " + (i + 1) + " · customers", "pairQty" + i, b.qty)}${cash("Maximum per pair ($)", "pairCap" + i, b.ceiling)}</div>`).join("")}` : ""}</div></fieldset>`;
  const stock = `<fieldset><legend>Extra inventory your shop could buy</legend><p class="helper">Set a limit for surplus stock. The total budget covers customer orders and extras together.</p><div class="fields">${num("Maximum extra " + order.quote.base.name, "extraBase", o.extraBase, 20)}${accent ? num("Maximum extra " + order.quote.accent.name, "extraAccent", o.extraAccent, 20) : ""}${cash("Combined extra-stock budget ($)", "stockBudget", o.stockBudget)}${cash("Total merchandise budget ($)", "totalBudget", o.totalBudget)}</div></fieldset>`;
  return `<form class="form" id="offer-form" data-id="${esc(o.id)}">${customers}${stock}<div class="actions"><button class="btn" type="submit">${add ? "Add shop" : "Save changes"}</button>${link("Cancel", "shops")}</div></form>`;
}
function readOffer(form) {
  const f = new FormData(form);
  return {
    id: form.dataset.id,
    name: f.get("name"),
    baseOnly: Number(f.get("baseOnly")),
    bundles: order.quote.accent
      ? [0, 1]
          .map((i) => ({
            qty: Number(f.get("pairQty" + i)),
            ceiling: readMoney(f.get("pairCap" + i)),
          }))
          .filter((b) => b.qty > 0)
      : [],
    extraBase: Number(f.get("extraBase")),
    extraAccent: Number(f.get("extraAccent") || 0),
    stockBudget: readMoney(f.get("stockBudget")),
    totalBudget: readMoney(f.get("totalBudget")),
  };
}

const repo = "https://github.com/chizzydev/BeforeStock";
const external = (label, anchor) =>
  `<a rel="noreferrer" target="_blank" href="${repo}#${anchor}">${label} ↗</a>`;
const scope = `<div class="scope">Stellar testnet · Use fictional details. ${external("View receipts", "inspect-two-recorded-testnet-purchases")} <button id="saved" class="btn secondary small-btn" data-pay="saved" hidden>Saved purchases</button></div>`;
identity.innerHTML = btn("Start an order", "custom", "secondary small-btn");
document.querySelector(".top").insertAdjacentHTML("afterend", scope);
let changed = false;
function reset() {
  order = null;
  selection = 0;
  changed = false;
  const initial = sample("tidepool");
  const result = (k) => {
    const { quote, offers } = sample(k);
    return solve(quote, offers);
  };
  entry = {
    ...initial,
    changes: suggestions(initial.quote, initial.offers, null),
    more: result("two-more"),
    journals: result("journals"),
  };
  landing();
}
function save(q, offers) {
  const quote = validateQuote(q);
  const clean = validateOffers(offers, !!quote.accent);
  const result = solve(quote, clean);
  order = { role: "lead", quote, offers: clean, result };
  selection = 0;
  desk();
}
function desk() {
  if (!order) return landing(changed);
  const { quote: q, offers, result } = order;
  const p = plans()[selection];
  const choices = result.alternatives.length
    ? `<div class="choices"><h3>Compare quantities</h3>${plans()
        .map(
          (a, i) =>
            `<label class="select-plan"><input type="radio" name="plan" value="${i}" ${i === selection ? "checked" : ""}><span>${planName(a, result.best)}${i ? "" : " · Suggested"}<small>${count(a.customerOrders, "customer")} · ${count(a.base + a.accent, "piece")} · ${money(a.stockCost)} in stock</small></span><b>${money(a.total)}</b></label>`,
        )
        .join("")}</div>`
    : "";
  const changes = !p && offers.length ? suggestions(q, offers, null) : [];
  const hint = changes.length
    ? `<p>One way to reach the minimum</p>${(changes[0].requests || [changes[0]]).map((r) => `<p>${esc(r.name)} could raise its extra ${esc((r.field === "extraBase" ? q.base : q.accent).name)} limit from ${r.from} to ${r.to ?? r.from + 1}.</p>`).join("")}`
    : "";
  main.innerHTML = `<div class="catalog-title"><div><div class="eyebrow">${esc(q.supplier)} · USD</div><h1>${esc(q.name)}</h1></div><div class="actions">${btn("Edit quote", "edit", "secondary small-btn")}${offers.length < 6 ? btn("Add shop", "add", "small-btn") : ""}</div></div>
${p ? `<div class="pay-bar"><strong>${money(p.total)} · ${esc(q.supplier)}</strong><button class="btn" data-pay="choose">Set up payment</button></div>` : ""}
${p ? commercialSummary() : `<section class="panel"><h2>${offers.length ? "No purchase fits these limits." : "Add your first shop."}</h2>${hint || "Check the minimum quantity, customer orders and shop budgets."}</section>${commercialSummary()}`}
<section class="panel ready-desk">${choices}
${p ? `<details><summary>Quantities and shop allocations</summary>${planStats(p)}${allocationTable(p)}</details>` : ""}
<details ${p ? "" : "open"} id="shops"><summary>Shop orders and limits (${offers.length})</summary>${offers.map((o) => `<div class="stat-line"><span><b>${esc(o.name)}</b><br>${count(o.baseOnly + pairs(o), "request")} · ${money(o.stockBudget)} stock / ${money(o.totalBudget)} total</span><div>${btn("Edit shop", "seat", "secondary small-btn", `data-id="${o.id}"`)} ${btn("Remove", "remove", "subtle small-btn", `data-id="${o.id}"`)}</div></div>`).join("")}</details>
<details><summary>Supplier prices and customer budgets</summary>${quoteSummary(q)}${demandGroups(p)}${diagnostics()}</details>
</section>
`;
}
function top() {
  main.focus();
  window.scrollTo(0, 0);
}
function handle(type, fn) {
  document.addEventListener(type, (e) => {
    notice.className = "notice";
    notice.textContent = "";
    try {
      fn(e);
    } catch (err) {
      notice.textContent = err.message;
      notice.className = "notice show error";
      notice.scrollIntoView({ block: "nearest" });
    }
  });
}
handle("click", (e) => {
  const hit = e.target.closest("[data-action],[data-view],.brand");
  if (!hit) return;
  e.preventDefault();
  const { action, id, kind, product, view } = hit.dataset;
  if (view) {
    desk();
    if (view === "shops" && order) document.querySelector("#shops").open = true;
  } else
    switch (action) {
      case "add-stock":
      case "undo-stock":
        changed = action === "add-stock";
        landing(changed);
        main
          .querySelector(".stepper button:enabled")
          .focus({ preventScroll: true });
        return;
      case "review-stock":
      case "sample": {
        const { quote, offers } = sample(kind || "tidepool");
        if (!kind) {
          const c = entry.changes[0];
          offers.find((o) => o.id === c.id)[c.field]++;
        }
        save(quote, offers);
        break;
      }
      case "add-tier": {
        const box = document.querySelector("[data-tiers=" + product + "]");
        if (box.children.length >= 3)
          throw Error("Use up to three prices per product.");
        box.insertAdjacentHTML(
          "beforeend",
          tierFields(product, { min: "", price: 0 }, box.children.length),
        );
        box.lastElementChild.querySelector("input").focus();
        return;
      }
      case "remove-tier":
        hit.closest(".tier").remove();
        return;
      case "custom":
        quoteForm(blankQuote(), true);
        break;
      case "edit":
        quoteForm(order.quote);
        break;
      case "seat":
      case "add":
        main.innerHTML = `<div class="form-shell"><h1>${id ? "Edit shop" : "Add shop"}</h1><section class="panel">${offerFields(order.offers.find((x) => x.id === id) || blankOffer(), !id)}</section></div>`;
        break;
      case "remove":
        if (!confirm("Remove this shop and its orders?")) return;
        save(
          order.quote,
          order.offers.filter((o) => o.id !== id),
        );
        break;
      default:
        reset();
    }
  top();
});
handle("change", (e) => {
  if (e.target.name === "hasAccent") setAccent();
  if (e.target.name === "plan") {
    selection = Number(e.target.value);
    desk();
    main.querySelector("input:checked").focus({ preventScroll: true });
    main.querySelector(".insight").scrollIntoView({ block: "start" });
  }
});
handle("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.id === "quote-form") {
    const q = readQuote(f);
    if (Date.parse(q.expires) <= Date.now())
      throw Error("Choose a future closing time.");
    if (f.dataset.new === "true") q.artwork = "neutral";
    save(q, f.dataset.new === "true" ? [] : order.offers);
  } else {
    const o = readOffer(f);
    if (!o.id) o.id = crypto.randomUUID();
    const rest = order.offers.filter((a) => a.id !== o.id);
    if (rest.some((a) => a.name.toLowerCase() === o.name.trim().toLowerCase()))
      throw Error("Give each shop a different name.");
    save(
      order.quote,
      f.dataset.id
        ? order.offers.map((a) => (a.id === o.id ? o : a))
        : [...rest, o],
    );
  }
  top();
});
reset();
checkout({
  main,
  esc,
  money,
  date,
  desk,
  getPlan: () => ({
    quote: order.quote,
    offers: order.offers,
    plan: plans()[selection],
  }),
});
