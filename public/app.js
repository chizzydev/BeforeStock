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
  `<a class="btn secondary" href="?view=${view}" data-view="${view}">${label}</a>`;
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
let order = null,
  id = null,
  token = null,
  selection = 0,
  preview = null,
  previewChoices = [],
  entry = null,
  importRows = null;
const recents = () => {
  try {
    return JSON.parse(localStorage.getItem("bs-recent") || "[]");
  } catch {
    return [];
  }
};
const remember = (
  id,
  token,
  name,
  role = "lead",
  shopId = null,
  mode = "practice",
) =>
  localStorage.setItem(
    "bs-recent",
    JSON.stringify(
      [
        {
          id,
          token,
          name,
          role,
          shopId,
          mode,
          at: Date.now(),
          sample: order?.id === id && order.sample,
          proposed: order?.id === id && !!order.proposal,
          supplier: order?.id === id ? order.quote.supplier : "",
          status:
            order?.id === id
              ? order.group?.attempt?.status === "confirmed"
                ? "Paid on testnet"
                : order.proposal
                  ? "In review"
                  : "Planning"
              : "",
        },
        ...recents().filter(
          (r) =>
            r.id !== id ||
            (r.role || "lead") !== role ||
            (r.shopId ?? null) !== shopId,
        ),
      ].slice(0, 12),
    ),
  );
function message(text = "", error = false) {
  notice.textContent = text;
  notice.className = "notice" + (text ? " show" : "") + (error ? " error" : "");
}
async function api(path, body, auth = token) {
  const r = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(auth ? { Authorization: "Bearer " + auth } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Unable to open this order.");
  return data;
}
const endpoint = (action) => `/api/orders/${id}${action ? "/" + action : ""}`;
async function mutate(action, data = {}, rerender = true) {
  const r = await api(endpoint(action), { version: order.version, ...data });
  if (r.id && r.result) {
    order = r;
    selection = restoreChoice();
    preview = null;
    previewChoices = [];
    if (rerender) render();
  }
  return r;
}
const href = (view) => `/order/${id}?view=${view}`;
const view = () =>
  new URLSearchParams(location.search).get("view") ||
  (order?.role === "shop"
    ? "mine"
    : order?.role === "supplier"
      ? "purchase"
      : "desk");
function go(v) {
  history.pushState({}, "", href(v));
  preview = null;
  previewChoices = [];
  importRows = null;
  render();
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
}
function openOrder(r, nextView = "") {
  remember(r.id, r.token, r.name || "New order");
  sessionStorage.setItem("bs-role:" + r.id, r.token);
  location.href = "/order/" + r.id + (nextView ? "?view=" + nextView : "");
}
async function reload() {
  order = await api(endpoint(""));
  selection = restoreChoice();
  preview = null;
  previewChoices = [];
  remember(
    id,
    token,
    order.role === "shop"
      ? order.quote.name +
          " · " +
          order.offers.find((s) => s.id === order.shopId)?.name
      : order.quote.name,
    order.role,
    order.shopId,
    order.mode,
  );
  render();
}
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
function recentOrders() {
  const list = recents(),
    seen = new Set();
  return list.filter((r) => {
    if (
      r.role === "shop" &&
      list.some((a) => a.id === r.id && a.role === "lead")
    )
      return false;
    const key =
      r.sample && r.mode !== "testnet" && !r.proposed
        ? r.name + r.role
        : r.id + ":" + r.role + ":" + r.shopId;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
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
  identity.innerHTML =
    (recents().length
      ? btn("Recent orders", "recent", "recent-nav small-btn")
      : "") + btn("Start an order", "custom", "secondary small-btn");
  const more = entry.more.best,
    plain = entry.more.alternatives.find(
      (p) => !p.extras && p.customerOrders === more.customerOrders,
    ),
    j = entry.journals.best;
  main.innerHTML = `<div class="intro"><h1>Buy together. Pay one supplier.</h1><p>Combine orders from independent shops, compare supplier prices and split extra stock.</p></div><div class="catalog-title"><div><div class="eyebrow">Unlock orders</div><h2>${esc(q.name)} · Keycaps</h2></div>${btn(active ? "Open original order" : "Open order →", "sample", "secondary", 'data-kind="tidepool"')}</div>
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
 ${active ? btn("Review as " + esc(change.name) + " →", "review-stock", "review-stock") : ""}
 </div></section>
 <div class="paths"><button data-action="sample" data-kind="two-more" aria-label="Compare Two More"><span>Lower the quote ↗</span>Buy ${more.base + more.accent - plain.base - plain.accent} more pieces. Pay ${money(plain.total - more.total)} less.</button><button data-action="sample" data-kind="journals"><span>Share stock ↗</span>Split ${j.extras} extra journals across ${j.allocations.length} shops.</button></div>
 <section class="manifest"><div class="section-head"><h2>Shop orders</h2><span>${active ? "Purchase preview · " + money(plan.total) : "Customer requests"}</span></div>
 ${offers
   .map((s) => {
     const a = active && plan.allocations.find((a) => a.id === s.id);
     return `<div class="manifest-row"><strong>${esc(s.name)}</strong><span>${s.baseOnly} base only</span><span>${pairs(s)} ${active ? "sets" : "set requests"}</span><span>${count(a ? a.extraAccent : s.extraAccent, "extra accent")}${a ? "" : " max"}</span>${a ? `<b>${money(a.total)}</b>` : ""}</div>`;
   })
   .join("")}</section>
 <div class="actions home-links">${!active ? btn("Set up group payment", "warm", "secondary") + '<span class="small">Stellar testnet</span>' : ""}</div>
 ${
   recents().length
     ? `<section class="section"><h2>Recent orders</h2><div class="recent">${recentOrders()
         .map(
           (r) =>
             `<article class="recent-card"><div class="eyebrow">${r.mode === "testnet" ? "Stellar testnet" : "Order"} · ${esc(r.role || "lead")} · ${esc(r.status || r.supplier || "Saved")} ${r.at ? "· " + esc(new Date(r.at).toLocaleString()) : ""}</div><button class="link-button" data-action="resume" data-shop="${esc(r.shopId || "")}" data-id="${esc(r.id)}" data-role="${esc(r.role || "lead")}">${esc(r.name)} ↗</button></article>`,
         )
         .join("")}</div></section>`
     : ""
 }`;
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
function storeQuoteFields() {
  const f = document.querySelector('#quote-form[data-new="true"]');
  if (!f) return;
  sessionStorage.setItem(
    "quote-draft",
    JSON.stringify(
      [...f.querySelectorAll("input")].map((e) => [
        e.name,
        e.type === "checkbox" ? e.checked : e.value,
      ]),
    ),
  );
}
function restoreQuoteFields() {
  const data = JSON.parse(sessionStorage.getItem("quote-draft") || "null");
  if (!data) return;
  for (const prefix of ["base", "accent"]) {
    const box = document.querySelector('[data-tiers="' + prefix + '"]');
    for (
      let i = 1;
      i < data.filter(([k]) => k === prefix + "Min").length && i < 3;
      i++
    )
      box.insertAdjacentHTML(
        "beforeend",
        tierFields(prefix, { min: 1, price: 0 }, i),
      );
  }
  const fields = [...document.querySelectorAll("#quote-form input")];
  data.forEach(([key, value], i) => {
    const e = fields[i];
    if (e?.name === key) {
      if (e.type === "checkbox") e.checked = value;
      else e.value = value;
    }
  });
  document
    .querySelector("#quote-form")
    .insertAdjacentHTML(
      "afterbegin",
      "<div>Draft restored in this tab. " +
        btn("Start over", "clear-quote", "subtle small-btn") +
        "</div>",
    );
}
document.addEventListener("input", storeQuoteFields);
document.addEventListener("click", (e) => {
  if (e.target.closest('[data-action="remove-tier"],[data-action="add-tier"]'))
    setTimeout(storeQuoteFields, 0);
});
function quoteForm(q, isNew = false) {
  main.innerHTML = `<a class="back" href="${isNew ? "/" : href("quote")}" ${isNew ? "" : 'data-view="quote"'}>← ${isNew ? "All orders" : "Back to quote"}</a><div class="form-shell"><div class="form-title"><div class="eyebrow">Supplier quote</div><h1>${isNew ? "Start an order" : "Revise the quote"}</h1><p class="muted">Start with the supplier’s minimum and unit price. Add shop orders next.</p></div><section class="panel"><form class="form" id="quote-form" data-new="${isNew}"><div class="fields">${field("Order name", "name", q.name, "text", 'required maxlength="80"')}${field("Supplier or buying agent", "supplier", q.supplier, "text", 'required maxlength="80"')}${field("Closing date and time (UTC)", "expires", q.expires.slice(0, 16), "datetime-local", "required")}${field("Currency", "currency", "USD", "text", "readonly")}</div>${productFields(q.base, "base")}<label class="field"><span>Include a matching accessory</span><input type="checkbox" name="hasAccent" ${q.accent ? "checked" : ""}></label><div id="accent-fields" ${q.accent ? "" : "hidden"}>${productFields(q.accent || { name: "", tiers: [{ min: 1, price: 0 }] }, "accent")}</div><p class="helper">Each discount applies to the whole quantity. For example, at 200 units for $20 each, all 200 cost $20 each. Exclude shipping and taxes.</p><div class="actions"><button class="btn" type="submit">${isNew ? "Create order" : "Save revised quote"}</button>${isNew ? '<a class="btn secondary" href="/">Cancel</a>' : link("Cancel", "quote")}</div></form></section></div>`;
  if (isNew) restoreQuoteFields();
  setAccent();
  if (!isNew && order.group) {
    const supplier = document.querySelector('[name="supplier"]');
    supplier.readOnly = true;
    supplier.insertAdjacentHTML(
      "afterend",
      "<small>Duplicate the order to change the supplier after payment setup.</small>",
    );
  }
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
function header() {
  const q = order.quote,
    status = confirmedReceipt()
      ? pill("Payment confirmed")
      : paymentLocked()
        ? pill("Payment in progress", "warn")
        : order.expired
          ? pill("Quote closed", "warn")
          : order.proposal
            ? pill(order.allAgreed ? "All shops agreed" : "Shop review")
            : pill("Open order", "neutral");
  identity.textContent =
    order.role === "lead"
      ? `Lead buyer`
      : order.role === "shop"
        ? `${order.offers.find((s) => s.id === order.shopId)?.name || "Shop buyer"}`
        : "Supplier · Read only";
  const tabs =
    order.role === "lead"
      ? [
          ["desk", "Order desk"],
          ["quote", "Quote"],
          ["shops", "Shops"],
          ["purchase", "Purchase"],
        ]
      : order.role === "shop"
        ? [
            ["mine", "My offer"],
            ["desk", "Order desk"],
            ["purchase", "Purchase"],
          ]
        : [
            ["purchase", "Purchase"],
            ["quote", "Quote"],
          ];
  return `<div class="order-head"><div><a class="back" href="/">← All orders</a><div class="eyebrow">${isTestnet() ? "Stellar testnet" : "Group order"}</div><h1>${esc(q.name)}</h1><p class="meta"><strong>${esc(q.supplier)}</strong> · Quote ${order.quoteRevision} · Closes ${esc(date(q.expires))}</p></div><div class="top-actions">${status}${btn("Refresh order", "refresh", "subtle small-btn")}${order.role === "lead" ? (paymentLocked() && !confirmedReceipt() ? "" : btn(isTestnet() ? "Duplicate as draft" : order.sample ? "Adapt this order" : "Duplicate", "duplicate", "subtle small-btn")) : recents().some((r) => r.id === id && (r.role || "lead") === "lead") ? btn("Return to lead buyer", "lead", "subtle small-btn") : ""}</div></div><nav class="tabs" aria-label="Order sections">${(isTestnet() && order.role !== "supplier" ? [...tabs, ["payment", "Payment"]] : tabs).map(([v, name]) => `<a href="${href(v)}" data-view="${v}" ${view() === v ? 'aria-current="page"' : ""}>${name}</a>`).join("")}</nav>${order.role !== "supplier" && order.lastChange !== "Order opened." ? `<p class="small latest-change">${esc(order.lastChange)}</p>` : ""}${order.expired && !confirmedReceipt() ? `<div class="callout"><strong>This supplier quote has closed.</strong> ${order.role === "lead" ? "Reopen any proposed purchase, then revise the closing time." : "Ask the lead buyer to revise the closing time."}</div>` : ""}`;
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
function ruler(name, firm, conditional, stock, target, caption) {
  const max = Math.max(target, firm + conditional + stock, 1),
    width = (v) => Math.max(0, (v / max) * 100).toFixed(3) + "%";
  return `<div class="ruler"><div class="ruler-top"><strong>${esc(name)}</strong><span>${caption}</span></div><div class="track" role="img" aria-label="${esc(`${name}: ${firm} customer units, ${conditional} conditional units, ${stock} extra stock; target ${target}`)}"><div class="seg" style="width:${width(firm)}"></div><div class="seg conditional" style="width:${width(conditional)}"></div><div class="seg stock" style="width:${width(stock)}"></div><div class="tick" style="left:calc(${width(target)} - 2px)"></div></div><div class="ticks"><span>0</span><span>Price break · ${target}</span></div></div>`;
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

function stockPreview(change) {
  const p = change.plan,
    requests = change.requests ?? [{ ...change, to: change.from + 1 }];
  const total = sum(requests, (r) => r.to - r.from);
  const item = (r) =>
    r.field === "extraBase" ? order.quote.base : order.quote.accent;
  const heading =
    total === 1
      ? `${esc(change.name)} could make room for one more ${esc(item(change).name.toLowerCase())}.`
      : `The smallest change takes ${total} more pieces.`;
  const action = (r) =>
    order.role === "lead"
      ? btn(
          order.sample ? "Review as " + esc(r.name) : "Invite " + esc(r.name),
          order.sample ? "seat" : "invite",
          "secondary small-btn",
          `data-id="${esc(r.id)}" data-role="shop"`,
        )
      : r.id === order.shopId
        ? link("Edit my offer", "mine")
        : "";
  return `<section class="panel tint" id="change-preview" tabindex="-1"><div class="eyebrow">Stock preview</div><h2>${heading}</h2>
 <p>${count(p.customerOrders, "complete order")}${p.excluded ? ` · ${p.excluded} excluded` : ""}${p.accent ? " · " + money(p.basePrice + p.accentPrice) + " per pair" : ""}. Each shop still decides its own limits.</p>
 ${p.allocations
   .map((a) => {
     const rows = requests.filter((r) => r.id === a.id);
     if (!rows.length) return "";
     return `<div class="request-row"><strong>${esc(a.name)}</strong>${rows.map((r) => `<div>${esc(item(r).name)} · ${r.from} → ${r.to} extra</div>`).join("")}<p>${money(a.stockCost)} in stock · ${money(a.total)} shop total</p>${action(rows[0])}</div>`;
   })
   .join("")}
 ${previewChoices.length > 1 ? `<label class="field">Compare who takes the extra stock<select name="preview-choice">${previewChoices.map((c, i) => `<option value="${i}" ${c === change ? "selected" : ""}>${esc(c.name)} · ${esc(item(c).name)} · ${money(c.plan.allocations.find((a) => a.id === c.id).stockCost)} stock</option>`).join("")}</select></label>` : ""}
 <div class="actions">${btn("Clear preview", "clear-preview", "subtle")}</div></section>`;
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
function readyDesk(selected, options) {
  const lead = order.role === "lead",
    best = options[0],
    q = order.quote;
  if (order.proposal)
    return `<section class="panel"><h2>${count(selected.customerOrders, "customer")} can be served.</h2>${planStats(selected)}${link("Review purchase", "purchase")}</section>`;
  const needsSetup =
    isTestnet() && (!order.group?.ready || !order.offers.every(readyShop));
  const choices =
    options.length < 2
      ? ""
      : `<div class="choices"><h3>Compare quantities</h3>${options.map((p, i) => `<label class="select-plan">${lead ? `<input type="radio" name="plan" value="${i}" ${selection === i ? "checked" : ""}>` : ""}<span>${planName(p, best)}${i === 0 ? " · Suggested" : ""}<small>${count(p.base + p.accent, "piece")} · ${count(p.customerOrders, "customer")} · ${count(p.extras, "extra")}</small></span><b>${money(p.total)}${i && sameBuyers(p, best) ? `<small>${money(Math.abs(p.total - best.total))} ${p.total >= best.total ? "more" : "less"} than suggested</small>` : ""}</b></label>`).join("")}</div>`;
  const next = lead
    ? order.offers.length < 2
      ? link("Add another shop", "shops")
      : needsSetup
        ? link("Connect shops", "payment")
        : btn(
            "Propose selected purchase",
            "propose",
            isTestnet() ? "" : "secondary",
            order.expired ? "disabled" : "",
          )
    : "";
  return `<section class="panel ready-desk">${choices}<div class="actions">${next}${lead && !isTestnet() && !order.expired && order.offers.length >= 2 ? btn("Set up payment", "test-copy") : ""}${!order.expired ? btn("Find a better order", "preview", "subtle") : ""}</div>
 ${lead && !isTestnet() && !order.expired && order.offers.length >= 2 ? '<p class="small">Propose for review here, or start a separate Stellar testnet order. Each shop approves its share before signing.</p>' : ""}
 <details><summary>Quantities and shop allocations</summary>${planStats(selected)}${allocationTable(selected)}${demandGroups(selected)}</details>
 <details><summary>Supplier prices and limits</summary>${quoteSummary(q)}${diagnostics()}</details>
 </section>`;
}

function commercialSummary(payment = false) {
  const q = order.quote,
    best = order.result.best,
    p = plans()[selection] || best;
  if (!order.offers.length || order.proposal || preview) return "";
  const baseline = p?.extras
    ? plans().find((a) => !a.extras && sameBuyers(a, p))
    : null;
  const lead = order.role === "lead";
  if (!p) {
    const requested = sum(order.offers, (o) => o.baseOnly),
      short = q.base.tiers[0].min - requested;
    if (q.accent)
      return payment
        ? '<div class="insight">Payment setup can begin while shops adjust their offers. A purchase still needs to meet the supplier minimum.</div>'
        : "";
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
  return `<section class="insight"><div class="eyebrow">${payment ? "Preparing payment" : "Selected quote"} · ${count(p.customerOrders, "customer order")}${p.excluded ? " · " + p.excluded + " excluded" : ""}</div><h2>${title}</h2>
 ${baseline ? "<div>Customer quantities · " + line(baseline) + "</div>" : ""}<div>${line(p)}</div>
 ${baseline ? "<div>Same customers. Each volume price applies to every unit of that product.</div>" : ""}
 <div class="shares">${order.offers
   .map((o) =>
     shopImpact(
       p.allocations.find((a) => a.id === o.id),
       baseline,
       !payment && lead && order.sample && !order.expired,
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
function restoreChoice() {
  if (order.proposal || !order.result.best) return 0;
  const saved = sessionStorage.getItem("choice:" + order.id);
  const index = plans().findIndex(
    (p) => JSON.stringify([order.quoteRevision, p]) === saved,
  );
  return index >= 0 ? index : order.preferred || 0;
}
function desk() {
  const q = order.quote,
    s = order.offers,
    best = order.proposal?.plan || order.result.best,
    first = q.base.tiers[0],
    firstAccent = q.accent?.tiers[0],
    next = q.accent?.tiers[1] || firstAccent;
  const high = first.price + (firstAccent?.price || 0),
    low = first.price + (next?.price || 0);
  const firm = firstAccent
    ? sum(s, (o) => sum(o.bundles, (b) => (b.ceiling >= high ? b.qty : 0)))
    : 0;
  const waiting = next
    ? sum(s, (o) =>
        sum(o.bundles, (b) =>
          b.ceiling >= low && b.ceiling < high ? b.qty : 0,
        ),
      )
    : 0;
  const baseOnly = sum(s, (o) => o.baseOnly),
    baseLimit = sum(s, (o) => o.extraBase),
    accentLimit = sum(s, (o) => o.extraAccent),
    maxAccent = firm + waiting + accentLimit;
  const near = !best && next && waiting > 0 && maxAccent < next.min,
    lead = order.role === "lead";
  const options = order.proposal
      ? [best]
      : [best, ...order.result.alternatives].filter(Boolean),
    selected = options[selection] || best,
    change = preview,
    current = change?.plan || selected;
  if (selected && !change) return readyDesk(selected, options);
  const right = `<div>${art(q, true, !!change || !!best)}<section class="panel"><div class="eyebrow">Supplier prices · USD</div>${quoteSummary(q)}<p class="small" style="margin-top:13px">Each price applies to every unit at that quantity.${q.accent ? " The accessory requires the base order." : ""}</p>${link("View full quote", "quote")}</section><section class="panel"><div class="eyebrow">Shop participation</div><h3>${count(s.length, "shop")} · ${count(
    sum(s, (o) => o.baseOnly + pairs(o)),
    "customer order",
  )}</h3>${s.map((o) => `<div class="stat-line"><span>${esc(o.name)}<br><span class="small">${o.confirmed ? "Offer saved by shop" : "Prepared offer"}</span></span><strong>${o.extraBase + o.extraAccent} extra allowed</strong></div>`).join("")}${lead ? `<div class="actions" style="margin-top:14px">${link("Invite or edit shops", "shops")}${!order.group && !order.proposal && !order.expired ? btn("Import CSV", "import-jump", "secondary") : ""}</div>` : ""}</section></div>`;
  if (!s.length)
    return `<div class="desk"><section class="panel empty"><h2>Bring your shops together.</h2><p>Enter or import shop offers to see whether an order can run.</p>${lead ? link("Add shops", "shops") + btn("Import CSV", "import-jump") : ""}</section>${right}</div>`;
  const chosen = selected || null;
  return `<div class="desk"><div><section class="panel"><div class="result-head"><div><div class="eyebrow">${order.proposal ? "Proposed purchase" : selected ? "Selected purchase" : "Order readiness"}</div><h2>${selected ? `${selected.customerOrders} customers can be served.` : near ? `${count(waiting, "buyer")} ${waiting === 1 ? "is" : "are"} waiting for a lower price.` : "The order cannot run yet."}</h2></div>${pill(selected ? "Within limits" : near ? "Below minimum" : "Check limits", selected ? "" : "warn")}</div><p class="muted">${selected ? `${q.accent ? selected.pairs + " customers get both products. " : ""}${selected.excluded ? selected.excluded + " customer orders are outside this plan." : "Every customer order is included."}` : near ? `At the supplier’s minimum quantities, ${count(firm, "buyer")} could afford the ${money(high)} pair. At ${money(low)}, another ${waiting} could join.` : "The available customer orders and permitted extra stock do not satisfy all price breaks and budgets."}</p>${ruler(q.base.name, selected ? selected.customerOrders : baseOnly + firm, selected ? 0 : waiting, selected ? sum(selected.allocations, (a) => a.extraBase) : baseLimit, selected ? q.base.tiers.filter((t) => t.min <= selected.base).at(-1).min : first.min, selected ? `${selected.base} × ${money(selected.basePrice)}` : `${baseOnly + firm} / ${first.min} at the minimum`)}${q.accent ? ruler(q.accent.name, selected ? selected.pairs : firm, selected ? 0 : waiting, selected ? sum(selected.allocations, (a) => a.extraAccent) : accentLimit, selected && selected.accent ? q.accent.tiers.filter((t) => t.min <= selected.accent).at(-1).min : next.min, selected ? (selected.accent ? `${selected.accent} × ${money(selected.accentPrice)}` : "No accessory run") : `${maxAccent} possible / ${next.min}`) : ""}<div class="legend"><span>Customer orders</span><span>Buyers waiting on price</span><span>Shop extra stock</span></div>${near ? `<div class="callout"><strong>${next.min - maxAccent} more ${esc(q.accent.name.toLowerCase())}${next.min - maxAccent === 1 ? "" : "s"} needed at the next price break.</strong><p>${count(firm, "pair")} + ${count(waiting, "waiting buyer")} + ${count(accentLimit, "extra")} = ${maxAccent}. At ${next.min}, each accessory drops from ${money(firstAccent.price)} to ${money(next.price)}. Each pair would cost ${money(first.price)} + ${money(next.price)} = ${money(low)}.</p>${!order.proposal && !order.expired && !change ? btn("Find a better order", "preview") : ""}</div>` : ""}${selected && q.accent ? `<div class="stat-line"><span>Pair price</span><strong class="big-price">${selected.accent ? money(selected.basePrice + selected.accentPrice) : "—"}</strong></div><p class="small">Quoted merchandise only. Shipping, tax, exchange and fees excluded.</p>` : ""}${!near && !order.proposal && !order.expired && !change ? `<div class="actions desk-action">${btn("Find a better order", "preview")}</div>` : ""}${demandGroups(chosen)}${diagnostics()}</section>${!order.proposal && !order.expired && change ? stockPreview(change) : ""}${current ? `<section class="panel"><div class="eyebrow">${change ? "Proposed quantities" : selection > 0 && !order.proposal ? planName(selected, best) : "Purchase breakdown"}</div><h2>${money(current.total)} merchandise total</h2>${planStats(current)}${allocationTable(current)}<p class="small" style="margin-top:10px">Extra stock is already included in the total. ${confirmedReceipt() ? "The supplier received the full test amount." : "Shipping, tax and fees excluded."}</p></section>` : ""}</div>${right}</div>`;
}
function quoteView() {
  const q = order.quote;
  return `<div class="desk"><section class="panel"><div class="eyebrow">Quote revision ${order.quoteRevision}</div><h2>${esc(q.supplier)}</h2><p class="muted">Closes ${esc(date(q.expires))}. One USD quote for all shops.</p>${quoteSummary(q)}<p style="margin-top:16px">Prices apply to every unit at the highest reached minimum. The base product is required. ${q.accent ? "The accessory only ships as part of this run." : ""}</p><p class="small">Merchandise only · excludes shipping, tax, currency conversion and fees.</p>${order.role === "lead" && !order.proposal ? btn("Revise quote", "edit-quote", "secondary") : ""}</section><div>${art(q)}</div></div>`;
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
    ],
    shop = order.role === "shop";
  const customers = `<fieldset><legend>Customer orders</legend><div class="form-stack">${field("Shop name", "name", o.name, "text", 'required maxlength="80"')}${num("Customers who ordered only " + order.quote.base.name, "baseOnly", o.baseOnly)}${accent ? `<p class="helper">Enter groups of customers who need both products at the same maximum price. Leave unused groups at zero.</p>${groups.map((b, i) => `<div class="fields">${num("Pair group " + (i + 1) + " · customers", "pairQty" + i, b.qty)}${cash("Maximum per pair ($)", "pairCap" + i, b.ceiling)}</div>`).join("")}` : ""}</div></fieldset>`;
  const stock = `<fieldset><legend>Extra inventory your shop could buy</legend><p class="helper">Set a limit for surplus stock. The total budget covers customer orders and extras together.</p><div class="fields">${num("Maximum extra " + order.quote.base.name, "extraBase", o.extraBase, 20)}${accent ? num("Maximum extra " + order.quote.accent.name, "extraAccent", o.extraAccent, 20) : ""}${cash("Combined extra-stock budget ($)", "stockBudget", o.stockBudget)}${cash("Total merchandise budget ($)", "totalBudget", o.totalBudget)}</div></fieldset>`;
  const actions = `<div class="actions">${shop ? btn("Preview my changes", "shop-preview", "secondary") : ""}<button class="btn" type="submit">${add ? "Add prepared shop" : shop ? "Save my offer" : "Save prepared offer"}</button>${shop ? "" : link("Cancel", "shops")}</div>`;
  return `<form class="form" id="offer-form" data-id="${esc(o.id)}" data-add="${add}">${shop ? `${stock}${actions}<div id="shop-preview" aria-live="polite"></div><details class="customer-details"><summary>Customer orders · ${o.baseOnly} base only, ${count(pairs(o), "pair")}</summary>${customers}</details>` : `${customers}${stock}${actions}`}<p class="helper">Enter 0 to rule out extra stock. Up to 1,000 customer orders across the group and 20 extra pieces per product per shop.</p></form>`;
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
function shops() {
  if (order.role !== "lead") return desk();
  return `<div class="section-head"><div><h2>Shop offers</h2><p class="muted">Prepared offers are estimates until the shop reviews its purchase. Each shop can save its own offer using a private invitation.</p></div>${!order.proposal && !order.expired && !order.group ? `<div class="actions">${btn("Add shop", "add-shop")}${btn("Import CSV", "import-jump", "secondary")}</div>` : ""}</div><div class="card-list">${order.offers.map((s) => `<article class="shop-card"><div class="shop-top"><div><h3>${esc(s.name)}</h3>${pill(s.confirmed ? "Saved by shop" : "Prepared offer", "neutral")}</div><div class="actions">${btn("Create invitation", "invite", "secondary small-btn", `data-id="${esc(s.id)}" data-role="shop"`)}${order.sample ? btn("Open shop", "seat", "subtle small-btn", `data-id="${esc(s.id)}"`) : ""}</div></div><div class="two-col"><div><div class="stat-line"><span>Base-only customers</span><strong>${s.baseOnly}</strong></div><div class="stat-line"><span>Customers needing both</span><strong>${pairs(s)}</strong></div></div><div><div class="stat-line"><span>Extra base / accessories</span><strong>${s.extraBase} / ${s.extraAccent}</strong></div><div class="stat-line"><span>Extra / all-in budget</span><strong>${money(s.stockBudget)} / ${money(s.totalBudget)}</strong></div></div></div><div class="actions">${!order.proposal && !order.expired && !s.confirmed ? btn("Edit prepared offer", "edit-offer", "subtle small-btn", `data-id="${esc(s.id)}"`) : ""}${btn("Revoke invitations", "revoke", "subtle small-btn", `data-id="${esc(s.id)}" data-role="shop"`)}${!order.proposal && !order.group ? btn("Remove shop", "remove-shop", "danger small-btn", `data-id="${esc(s.id)}"`) : ""}</div></article>`).join("") || '<div class="empty">Add the first shop to your buying group.</div>'}</div>${order.sample ? '<p class="small" style="margin-top:12px">Open a shop to review its offer here, or invite its buyer to use a separate browser.</p>' : ""}<section class="section panel"><h2>Supplier access</h2><p>Share a read-only invitation to the quote and proposed purchase. It cannot edit offers or decisions.</p><div class="actions">${btn("Create supplier invitation", "invite", "secondary", 'data-role="supplier"')}${btn("Revoke supplier invitations", "revoke", "subtle", 'data-role="supplier"')}</div></section>${!order.proposal && !order.expired && !order.group ? `<section class="section panel"><h2>Import shop offers</h2><p class="muted">Add prepared offers from a CSV file. Review each row before saving. No customer names are needed.</p><div class="actions">${btn("Download CSV example", "example", "secondary")}<label class="field">Choose CSV file<input type="file" id="import-file" accept=".csv,text/csv"></label></div><div id="import-preview"></div></section>` : ""}`;
}
function mine() {
  const s = order.offers.find((o) => o.id === order.shopId);
  if (!s)
    return '<div class="panel">Your shop is no longer part of this order.</div>';
  if (order.proposal)
    return `<div class="panel"><h2>Your offer is part of a proposed purchase.</h2><p>Review the exact items and price before making a decision.</p>${link("Review my share", "purchase")}</div>`;
  return `<div class="offer-layout"><section class="panel"><div class="eyebrow">Your shop · ${esc(s.name)}</div><h2>Your stock limits</h2>${order.expired ? "<p>The quote is closed. Your saved offer is shown on the order desk.</p>" : offerFields(s)}</section><div><section class="panel tint"><div class="eyebrow">Saved limits</div>${order.result.best ? planStats(order.result.best) : "<h3>The order is still short</h3><p>Your edits appear in the preview until you save.</p>"}</section>${art(order.quote, true)}</div></div>`;
}

function isTestnet() {
  return order?.mode === "testnet";
}
function currentAttempt() {
  return order?.group?.attempt;
}
function paymentLocked() {
  return ["collecting", "submitted", "uncertain", "confirmed"].includes(
    currentAttempt()?.status,
  );
}
function confirmedReceipt() {
  const a = currentAttempt();
  return a?.status === "confirmed" ? a.receipt : null;
}
function testUnits(cents) {
  return `${new Intl.NumberFormat("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(cents / 100)} BSUSD`;
}
function feeXlm(stroops) {
  return (
    (Number(stroops) / 1e7).toFixed(7).replace(/0+$/, "").replace(/\.$/, "") +
    " XLM"
  );
}
function readyShop(s) {
  const w = order.group?.wallets[s.id];
  return !!w?.ready && w.fundedCents >= s.totalBudget;
}
function testnetCopyPanel() {
  if (
    order.role !== "lead" ||
    order.offers.length < 2 ||
    order.expired ||
    preview ||
    !order.result.best ||
    isTestnet()
  )
    return "";
  return `<section class="panel test-copy no-print"><div><div class="eyebrow">Stellar testnet</div><h3>Pay the supplier together</h3><p class="small">Start a separate order for payment. Each shop reviews and signs its share.</p></div>${btn("Set up payment", "test-copy", "secondary")}</section>`;
}
function paymentDetails(a, compact = false) {
  const binding = order.proposal?.binding;
  if (!binding) return "";
  return `<details class="network-details ${compact ? "" : "no-print"}"><summary>Test network details</summary><dl class="technical"><dt>Network</dt><dd>Stellar testnet</dd><dt>Asset</dt><dd>BSUSD · synthetic test units</dd><dt>Asset issuer</dt><dd>${esc(binding.issuer)}</dd><dt>Receiving account</dt><dd>${esc(binding.receiver)}</dd><dt>Fee account</dt><dd>${esc(binding.coordinator)}</dd>${a ? `<dt>${a.status === "confirmed" ? "Confirmed transaction" : "Intended transaction reference"}</dt><dd>${esc(a.hash)}</dd><dt>Order digest</dt><dd>${esc(a.digest)}</dd><dt>Sequence</dt><dd>${esc(a.sequence)}</dd><dt>Signing deadline</dt><dd>${date(new Date(a.maxTime * 1000).toISOString())}</dd>` : ""}${Object.entries(
    binding.accounts,
  )
    .map(
      ([shop, address]) =>
        `<dt>${esc(order.proposal.plan.allocations.find((x) => x.id === shop)?.name || "Shop account")}</dt><dd>${esc(address)}</dd>`,
    )
    .join("")}</dl>${
    a?.status === "confirmed" && a.before && a.after
      ? `<h3>Observed balances before and after</h3><p class="small">These independent testnet balance observations were recorded around the confirmed transfer.</p><dl class="technical">${Object.entries(
          a.before,
        )
          .filter(([address]) => a.after[address] !== undefined)
          .map(
            ([address, before]) =>
              `<dt>${address === binding.receiver ? esc(order.quote.supplier) : esc(order.proposal.plan.allocations.find((x) => binding.accounts[x.id] === address)?.name || "Shop")}</dt><dd>${esc(before)} → ${esc(a.after[address])} BSUSD</dd>`,
          )
          .join("")}</dl>`
      : ""
  }${a?.status === "confirmed" ? `<a href="https://horizon-testnet.stellar.org/transactions/${esc(a.receipt.hash)}" target="_blank" rel="noreferrer noopener">Open independent Stellar testnet record ↗</a>` : ""}</details>`;
}
function receiptPanel(print = false) {
  const receipt = confirmedReceipt();
  if (!receipt) return "";
  const reference = `Transaction ${esc(receipt.hash)}<br>BSUSD issuer ${esc(order.proposal.binding.issuer)}<br>Recipient ${esc(order.proposal.binding.receiver)}`;
  const networkLink = `<a class="${print ? "no-print" : "btn secondary"}" href="https://horizon-testnet.stellar.org/transactions/${esc(receipt.hash)}" target="_blank" rel="noreferrer noopener">${print ? "Open independent Stellar testnet record" : "View testnet record"} ↗</a>`;
  return `<section class="receipt-card ${print ? "compact-receipt" : "panel"}"><div class="eyebrow">Stellar testnet · Independently confirmed</div><h2>Payment confirmed</h2>${print ? "" : `<div class="decision-amount">${testUnits(receipt.totalCents)}</div>`}<p>${esc(order.quote.supplier)} received all ${receipt.payments.length} shares in one payment. Awaiting supplier acceptance.</p><div class="receipt-grid"><div><span class="small">Ledger</span><strong>${receipt.ledger.toLocaleString("en-US")}</strong></div><div><span class="small">Confirmed (UTC)</span><strong>${esc(date(receipt.closedAt))}</strong></div><div><span class="small">Test network fee</span><strong>${feeXlm(receipt.fee)}</strong></div></div>${print ? `<details class="network-details no-print"><summary>Transaction and asset details</summary><p class="small hash-print">${reference}</p></details><p class="small hash-print print-only">${reference}</p>${networkLink}` : `<div class="actions"><a class="btn" href="?view=purchase" data-view="purchase">View supplier purchase</a>${networkLink}</div>`}</section>`;
}
function preparationView() {
  const group = order.group,
    lead = order.role === "lead",
    s = order.offers.find((o) => o.id === order.shopId),
    w = s ? group?.wallets[s.id] : null;
  if (!group?.ready)
    return `<div class="settlement-grid"><section class="panel"><div class="eyebrow">Payment setup · 1 / 2</div><h2>${lead ? "Set up the supplier account" : "Waiting for the lead buyer"}</h2><p>Create a receiving account for this order. A separate account covers the network fees.</p><div class="callout"><strong>Stellar testnet · 1 BSUSD per dollar of the quote.</strong><p>Account addresses and amounts are public. BSUSD has no cash value.</p></div>${lead ? btn(group ? "Resume setup" : "Prepare accounts", "prepare-group") : btn("Refresh order", "refresh", "secondary")}</section><section class="panel tint"><div class="eyebrow">What comes next</div><h3>Each shop prepares its own account.</h3><p>The private signing key stays in that shop's browser. Each shop will review and sign exactly its share.</p>${art(order.quote, true)}</section></div>`;
  if (lead) {
    const all = order.offers.every(readyShop);
    return `<div class="settlement-grid"><section class="panel"><div class="eyebrow">Payment setup · 2 / 2</div><h2>${all ? "All shop accounts are ready" : "Connect each shop"}</h2><p>${order.sample ? "Open each shop separately or invite its buyer from Shops." : "Invite each buyer to set up their account in their own browser."}</p>${order.offers.map((o) => `<div class="payment-row"><div><strong>${esc(o.name)}</strong><span class="small">${readyShop(o) ? "Budget available" : group.wallets[o.id] ? "Account setup in progress" : "Waiting for shop to create its key"}</span></div>${pill(readyShop(o) ? "Ready" : "To prepare", readyShop(o) ? "" : "warn")}${btn(order.sample ? "Open shop" : "Create invitation", order.sample ? "seat" : "invite", "secondary small-btn", `data-id="${esc(o.id)}" data-role="shop"`)}</div>`).join("")}<div class="actions">${all ? link("Review the order", "desk") : btn("Refresh preparation", "refresh", "secondary")}</div></section><section class="panel tint"><div class="eyebrow">Supplier account ready</div><h3>${esc(order.quote.supplier)}</h3><p>Ready to receive BSUSD. Network fees are covered separately.</p><details class="network-details"><summary>Account details</summary><dl class="technical"><dt>Asset issuer</dt><dd>${esc(group.issuer)}</dd><dt>Recipient</dt><dd>${esc(group.receiver)}</dd><dt>Fee account</dt><dd>${esc(group.coordinator)}</dd></dl></details></section></div>`;
  }
  return `<div class="settlement-grid"><section class="panel"><div class="eyebrow">Your payment account</div><h2>${readyShop(s) ? "Your account is ready" : "Set up your shop account"}</h2><p>Use this browser to sign your share when the group agrees.</p>${w ? `<p class="small" id="local-key-status" role="status">Checking signing access…</p>` : ""}${readyShop(s) ? `<div class="callout"><strong>${testUnits(w.fundedCents)} available</strong><p>Review the purchase when the lead buyer proposes it.</p></div>${link("Return to my offer", "mine")}` : w?.trust && w.trust.maxTime > Date.now() / 1000 ? `<div class="callout"><strong>Receive ${testUnits(s.totalBudget)}</strong><p>This sets up your shop’s budget on Stellar testnet. You’ll review the purchase separately.</p></div>${btn("Authorize account setup", "wallet-trust", "needs-key")}` : btn(w ? "Resume test account preparation" : "Create my account", "wallet-prepare", w ? "needs-key" : "")}</section><section class="panel tint"><div class="eyebrow">Independent control</div><h3>${esc(s?.name || "Your shop")}</h3><p>${w ? "Your account is tied to this shop and browser profile. Keep using this browser for signing." : "Your signing key stays in this browser. BeforeStock asks you separately when the exact purchase is ready."}</p>${w ? `<details class="network-details"><summary>Public test account</summary><p class="technical">${esc(w.address)}</p></details>` : ""}</section></div>`;
}
function paymentView() {
  if (!isTestnet())
    return `<section class="panel"><h2>Payment setup</h2><p>Choose a purchase on the order page first.</p>${testnetCopyPanel()}</section>`;
  const group = order.group,
    a = group?.attempt,
    p = order.proposal,
    lead = order.role === "lead",
    supplier = order.role === "supplier";
  if (!p) return preparationView();
  if (a?.status === "confirmed") return receiptPanel() + paymentDetails(a);
  const paying = p.plan.allocations.filter((x) => x.total > 0),
    own = p.plan.allocations.find((x) => x.id === order.shopId);
  const signed = a?.signedIds || [],
    allSigned = paying.every((x) => signed.includes(x.id));
  const expired = a && Date.now() / 1000 >= a.maxTime;
  const isCollecting = a?.status === "collecting";
  const unresolved = a && ["submitted", "uncertain"].includes(a.status);
  const terminal = a && ["declined", "failed", "expired"].includes(a.status);
  const canSign =
    isCollecting && !expired && own?.total > 0 && !signed.includes(own.id);
  const totalMoney = testUnits(p.plan.total);
  const summary = `<div class="payment-summary"><div><div class="eyebrow">Joint purchase · Quote ${p.revision} · Version ${p.version}</div><h2>${totalMoney}</h2><p>${p.plan.base} ${esc(p.quote.base.name)}${p.plan.accent ? ` · ${p.plan.accent} ${esc(p.quote.accent.name)}` : ""} · ${count(paying.length, "paying shop")}</p></div>${pill(a ? { collecting: paying.every((x) => signed.includes(x.id)) ? "Ready to submit" : "Awaiting signatures", submitted: "Submitted", uncertain: "Checking payment", declined: "Payment declined", failed: "Payment failed", expired: "Signing expired" }[a.status] : order.allAgreed ? "Agreed" : "Shop review", terminal || unresolved ? "warn" : "neutral")}</div>`;
  const rows = `<div class="payment-list">${p.plan.allocations.map((o) => `<div class="payment-row"><div><strong>${esc(o.name)}</strong><span class="small">${esc(p.quote.base.name)} × ${o.base}${o.accent ? " · " + esc(p.quote.accent.name) + " × " + o.accent : ""} · ${count(o.extraBase + o.extraAccent, "extra")}</span></div><strong>${testUnits(o.total)}</strong>${pill(o.total === 0 ? "No payment required" : a ? (signed.includes(o.id) ? "Signed" : "Not signed") : p.approvals[o.id] === "agreed" ? "Agreed" : "Awaiting review", a && !signed.includes(o.id) && o.total ? "warn" : "neutral")}${lead && order.sample && (!a || isCollecting) ? btn("Open shop", "seat", "subtle small-btn", `data-id="${esc(o.id)}"`) : ""}</div>`).join("")}</div>`;
  const ownSummary =
    own && !supplier
      ? `<section class="panel decision-card"><div class="eyebrow">Your payment · ${esc(own.name)}</div><div class="decision-amount">${testUnits(own.total)}</div><div class="stat-line"><span>Merchandise for customers</span><strong>${testUnits(own.total - own.stockCost)}</strong></div><div class="stat-line"><span>Extra stock included</span><strong>${testUnits(own.stockCost)}</strong></div><div class="stat-line"><span>Recipient</span><strong>${esc(p.quote.supplier)}<br><span class="small">${esc(p.binding.receiver.slice(0, 6))}…${esc(p.binding.receiver.slice(-6))}</span></strong></div><div class="stat-line"><span>Your network fee</span><strong>0 · paid by fee account</strong></div>${a && own.total > 0 ? `<p id="local-key-status" class="small" role="status">Checking signing access…</p>` : ""}${isCollecting ? `<p>Sign for this amount only. Your balance stays available until the lead buyer submits every share together. Declining stops the whole payment.</p><div class="actions">${canSign ? btn("Sign my share", "sign-payment", "needs-key") : signed.includes(own.id) ? pill("Your signature is recorded") : own.total === 0 ? pill("No payment required") : ""}${own.total > 0 ? btn("Decline payment", "decline-payment", "danger secondary") : ""}</div>` : !a ? `<p>Agreement and signing are separate decisions. Review and agree to the purchase first.</p>${link("Review my purchase", "purchase")}` : ""}</section>`
      : "";
  let controls = "";
  if (!a) {
    controls = order.allAgreed
      ? lead
        ? `<div class="callout"><strong>All shops have agreed.</strong><p>Prepare one time-limited transaction for all paying shops to sign separately.</p>${btn("Prepare joint payment", "begin-payment")}</div>`
        : `<p class="small">The lead buyer will prepare the exact signing request. Refresh this view when it is ready.</p>`
      : `<div class="callout"><strong>Wait for every shop to agree.</strong><p>No payment instruction is available until agreement is complete.</p>${link("Review purchase", "purchase")}</div>`;
  } else if (isCollecting) {
    controls = `<div class="callout"><strong>${signed.length} of ${count(paying.length, "paying shop")} signed</strong><p>Signing deadline · ${esc(date(new Date(a.maxTime * 1000).toISOString()))}. ${expired ? "The window has closed; check the network before reopening." : "The lead buyer submits once every shop has signed."}</p><div class="actions">${lead ? btn("Submit group payment", "submit-payment", "", !allSigned || expired ? "disabled" : "") : ""}${lead ? btn("Cancel signature collection", "decline-payment", "secondary danger") : ""}${expired ? btn("Check payment", "check-payment", "secondary") : ""}</div></div>`;
  } else if (unresolved) {
    controls = `<div class="callout"><strong>Checking whether the payment went through</strong><p>${esc(a.detail || "The exact signed transaction is saved.")} Do not start another payment. Use the same reference until the network confirms its outcome.</p><div class="actions">${!supplier ? btn("Check payment", "check-payment") : ""}${lead && !expired ? btn("Retry same payment", "submit-payment", "secondary") : ""}</div></div>`;
  } else if (terminal) {
    controls = `<div class="callout"><strong>${a.status === "declined" ? "Payment was declined" : a.status === "failed" ? "Network recorded a failed payment" : "Signing window closed safely"}</strong><p>${esc(a.detail || "No merchandise payment was confirmed.")} ${lead ? "Reopen the purchase to obtain fresh agreement and signatures." : ""}</p>${lead ? btn("Reopen to revise", "reopen", "secondary") : ""}</div>`;
  }
  return `${ownSummary}<div class="settlement-grid"><section class="panel">${summary}${rows}${controls}</section><section class="panel tint"><div class="eyebrow">One supplier receives the payment</div><h3>${esc(p.quote.supplier)}</h3><p>Each shop pays its own share directly. All shares arrive together or the supplier receives nothing. Network fees may still apply.</p><div class="stat-line"><span>Merchandise total</span><strong>${totalMoney}</strong></div><div class="stat-line"><span>Fee ceiling</span><strong>${feeXlm(paying.length * 1000)}</strong></div><p class="small">Shipping, taxes and exchange are excluded.</p>${paymentDetails(a)}</section></div>`;
}
async function showLocalKeyStatus() {
  const target = document.querySelector("#local-key-status"),
    w = order?.group?.wallets[order.shopId];
  if (!target || !w) return;
  const shownOrder = order.id,
    shownShop = order.shopId;
  try {
    const signing = await import("/payment-signing.js");
    const present = await signing.hasWallet(shownOrder, shownShop, w.address);
    if (!target.isConnected) return;
    target.textContent = present
      ? "You can sign from this browser."
      : "This browser does not hold the original test key. Return to the original browser or ask the lead buyer to start a fresh testnet copy.";
    if (!present)
      document
        .querySelectorAll(".needs-key")
        .forEach((b) => (b.disabled = true));
  } catch {
    if (target.isConnected)
      target.textContent =
        "This browser could not check the local signing key. Refresh or use the original browser.";
  }
}
function purchaseStatus() {
  if (!isTestnet()) return "";
  return (
    {
      collecting: "Waiting for signatures.",
      declined: "Payment declined. The lead buyer must reopen the order.",
      failed: "Payment failed.",
      expired: "Signing expired.",
      submitted: "Payment submitted. Awaiting confirmation.",
      uncertain: "Payment outcome unknown. Check the original payment.",
      confirmed: "Payment confirmed on Stellar testnet.",
    }[currentAttempt()?.status] || "Payment has not started."
  );
}
function individualComparison(own, p) {
  const shop = order.offers.find((o) => o.id === own.id);
  const base =
    p.extras && plans().find((a) => a && !a.extras && sameBuyers(a, p));
  const previous = base && base.allocations.find((a) => a.id === own.id).total;
  const diff = own.total - previous;
  return `<div class="small">Limits · ${money(shop.stockBudget)} stock / ${money(shop.totalBudget)} total</div>${base ? `<div class="stat-line"><span>Customer quantities only · ${money(previous)}</span><strong class="${diff > 0 ? "increase" : "difference"}">${diff ? money(Math.abs(diff)) + (diff > 0 ? " more" : " less") : "Unchanged"}</strong></div>` : ""}`;
}
function purchase() {
  const p = order.proposal;
  if (!p && order.role !== "supplier") return desk();
  if (!p)
    return `<section class="panel empty"><h2>Waiting for the buying group</h2><p>The lead buyer proposes an order once the quantities and prices fit. Each shop then reviews its share.</p>${order.role !== "supplier" ? link("Go to order desk", "desk") : ""}</section>`;
  const q = p.quote,
    plan = p.plan,
    own =
      order.role === "shop"
        ? plan.allocations.find((a) => a.id === order.shopId)
        : null,
    approval = own ? p.approvals[own.id] : null;
  const prior = p.prior;
  const revisionNote = prior
    ? `<div class="callout no-print"><strong>Review the revised purchase.</strong><p>Previous purchase ${prior.version} used quote ${prior.revision} and totaled ${money(prior.total)} for ${count(prior.base, "base unit")} and ${count(prior.accent, "accessory unit")}. ${prior.supplier !== q.supplier ? `Previous supplier: ${esc(prior.supplier)}. ` : ""}This version requires fresh decisions from every shop.${own && prior.shares[own.id] !== undefined ? ` Your previous share was ${money(prior.shares[own.id])}. Your new share is ${money(own.total)}.` : ""}</p></div>`
    : "";
  const decision = own
    ? `<section class="panel decision-card no-print"><div class="eyebrow">Your share · ${esc(own.name)}</div><h2>${approval === "agreed" ? "You agreed to this purchase." : approval === "change requested" ? "Your change request is recorded." : "Review your exact share."}</h2><div class="decision-amount">${isTestnet() ? testUnits(own.total) : money(own.total)}</div><div class="stat-line"><span>${esc(q.base.name)}</span><strong>${own.base} × ${money(plan.basePrice)}</strong></div>${q.accent ? `<div class="stat-line"><span>${esc(q.accent.name)}</span><strong>${own.accent} × ${money(plan.accentPrice)}</strong></div>` : ""}<div class="stat-line"><span>Extra stock you would buy</span><strong>${own.extraBase + own.extraAccent} · ${money(own.stockCost)}</strong></div>${individualComparison(own, plan)}<div class="stat-line"><span>Orders left out</span><strong>${own.excluded}</strong></div><p style="margin-top:13px">Supplier: ${esc(q.supplier)}. Quote ${p.revision}. Purchase version ${p.version}. Agreeing records your approval of these exact items and amount. ${isTestnet() ? ` Payment uses BSUSD on Stellar testnet. Recipient ${esc(p.binding.receiver.slice(0, 6))}…${esc(p.binding.receiver.slice(-6))}. ` : ""}</p>${isTestnet() ? paymentDetails(currentAttempt()) : ""}${!order.expired && !currentAttempt() ? `<form id="decision-form"><label class="field">Note to lead buyer (optional)<textarea name="note" maxlength="300" rows="2">${esc(p.notes[own.id] || "")}</textarea></label><div class="actions" style="margin-top:13px"><button class="btn" type="submit" value="agreed">${approval === "agreed" ? "Confirm agreement" : "Agree to my share"}</button><button class="btn secondary" type="submit" value="change requested">Request a change</button></div></form>` : ""}</section>`
    : "";
  return `${isTestnet() && !confirmedReceipt() && order.role !== "supplier" ? `<section class="panel test-copy no-print"><div><div class="eyebrow">Group payment</div><h3>${order.allAgreed ? "Review signing and payment" : "Agreement comes before payment"}</h3><p class="small">Each paying shop signs its own exact share.</p></div>${link("Open payment", "payment")}</section>` : ""}${revisionNote}${decision}<section class="section order-sheet"><div class="watermark ${confirmedReceipt() ? "confirmed-stamp" : ""}">${confirmedReceipt() ? "PAYMENT CONFIRMED · STELLAR TESTNET" : isTestnet() ? "DRAFT PURCHASE REQUEST · STELLAR TESTNET" : "DRAFT PURCHASE REQUEST"}</div><div class="eyebrow">BeforeStock / Purchase reference ${esc(id.slice(0, 8).toUpperCase())}</div><h1>${plan.base} × ${esc(q.base.name)}${plan.accent ? " and " + plan.accent + " × " + esc(q.accent.name) : ""}</h1><p>${order.allAgreed ? "All shops have agreed to this purchase request." : "Awaiting separate shop decisions."} ${confirmedReceipt() ? "Payment confirmed on Stellar testnet." : purchaseStatus()} Supplier acceptance and production are still pending.</p><div class="two-col"><div><h3>${esc(q.name)}</h3><p>Supplier: ${esc(q.supplier)}<br>Quote revision ${p.revision} · Purchase version ${p.version}<br>Closes ${esc(date(q.expires))}</p></div><div><h3>Merchandise total</h3><div class="decision-amount">${isTestnet() ? testUnits(plan.total) : money(plan.total)}</div><p class="small">${isTestnet() ? "BSUSD · Stellar testnet" : "USD"}</p></div></div>${confirmedReceipt() ? receiptPanel(true) : ""}${planStats(plan)}<h2 style="margin-top:25px">Shop allocations</h2>${allocationTable(plan, true)}${order.role !== "supplier" ? demandGroups(plan) : ""}<p class="print-note" style="margin-top:18px">Reference ${esc(id)} · Created ${esc(date(p.created))}. Stock spend is included in merchandise total. Shipping, taxes, exchange and network fees excluded. ${confirmedReceipt() ? "Stellar testnet payment recorded." : isTestnet() ? "See payment status above." : "Draft purchase request."}</p><div class="actions no-print" style="margin-top:18px">${order.role !== "shop" ? btn("Download allocation CSV", "csv", "secondary") : ""}${btn(confirmedReceipt() ? "Print purchase" : "Print draft purchase", "print", "secondary")}${order.role === "lead" && !paymentLocked() ? btn("Reopen to revise", "reopen", "danger") : ""}</div></section>${order.role === "lead" ? `<section class="section panel no-print"><h2>Shop decisions</h2><p class="muted">${confirmedReceipt() ? "All paying shops signed for the amounts shown above." : currentAttempt() ? purchaseStatus() : order.allAgreed ? (isTestnet() ? "Every shop has agreed. Collect each shop’s signature to pay together." : "Every shop has agreed. Set up payment to collect signatures on a new order.") : "Each shop reviews and agrees to its own share. Reopening clears every previous decision."}</p>${order.offers.map((s) => `<div class="stat-line"><span><strong>${esc(s.name)}</strong> · ${esc(p.approvals[s.id] || "Awaiting review")}</span>${btn(order.sample ? "Open shop" : "Create invitation", order.sample ? "seat" : "invite", "secondary small-btn", `data-id="${esc(s.id)}" data-role="shop"`)}</div>`).join("")}<div class="actions" style="margin-top:15px">${btn("Create supplier invitation", "invite", "secondary", 'data-role="supplier"')}</div></section>` : ""}`;
}
function render() {
  if (!order) {
    if (entry) landing();
    return;
  }
  const requested = view();
  const v =
    order.role === "supplier" && requested !== "quote" ? "purchase" : requested;
  let content;
  if (v === "quote") content = quoteView();
  else if (v === "shops" && order.role === "lead") content = shops();
  else if (v === "mine" && order.role === "shop") content = mine();
  else if (v === "purchase" || order.role === "supplier") content = purchase();
  else if (v === "payment")
    content = (!order.proposal ? commercialSummary(true) : "") + paymentView();
  else content = desk();
  main.innerHTML =
    header() +
    ((v === "desk" || v === "purchase") && order.role !== "supplier"
      ? commercialSummary()
      : "") +
    (!order.result.best &&
    (v === "desk" || (v === "purchase" && !order.proposal))
      ? isTestnet() && order.role === "lead" && !order.proposal
        ? `<section class="panel test-copy no-print"><div><div class="eyebrow">Stellar testnet preparation</div><h3>${order.group?.ready && order.offers.every(readyShop) ? "Shop accounts ready" : "Connect the shops"}</h3><p class="small">${order.offers.every(readyShop) ? (order.result.best ? "Review quantities before proposing." : "Review stock limits to meet the supplier minimum.") : "Each shop needs its own account before you propose."}</p></div>${link("Open payment preparation", "payment")}</section>`
        : testnetCopyPanel()
      : "") +
    content +
    (v === "purchase" && order.proposal ? testnetCopyPanel() : "") +
    (isTestnet() &&
    v === "payment" &&
    order.role === "lead" &&
    order.group &&
    !paymentLocked()
      ? `<section class="panel test-copy no-print" style="margin-top:19px"><div><h3>Need a fresh test group?</h3><p class="small">If a shop lost its browser key or the test network reset, make a separate copy with new disposable accounts. The old order stays saved.</p></div>${btn("Start fresh testnet copy", "test-copy", "secondary")}</section>`
      : "");
  document.querySelector("footer span:nth-child(2)").textContent = isTestnet()
    ? "Stellar testnet"
    : "Group orders";
  if (
    v === "desk" ||
    (v === "purchase" && !order.proposal && order.role !== "supplier")
  ) {
    const previewPanel = document.querySelector("#change-preview");
    if (previewPanel) {
      previewPanel.previousElementSibling.hidden = true;
      previewPanel.parentElement.prepend(previewPanel);
      document
        .querySelector(".desk + .section.panel")
        ?.setAttribute("hidden", "");
    }
  }
  showLocalKeyStatus();
  document.title = `${order.quote.name} · BeforeStock`;
}

function showInvite(r, role) {
  const url = location.origin + "/order/" + id + "#" + r.token,
    d = document.createElement("dialog");
  d.className = "panel";
  d.innerHTML = `<h2>${role === "supplier" ? "Supplier invitation" : "Private shop invitation"}</h2><p>Anyone with this link can open this seat. Share it only with the intended person. Revoke invitations from the Shops page.</p><label class="field">Invitation link<input readonly value="${esc(url)}"></label><div class="actions" style="margin-top:16px"><button class="btn" data-copy>Copy link</button><a class="btn secondary" href="${esc(url)}" target="_blank" rel="noreferrer noopener">Open in new tab</a><button class="btn subtle" data-close>Close</button></div>`;
  document.body.append(d);
  d.showModal();
  d.querySelector("[data-close]").onclick = () => d.close();
  d.querySelector("[data-copy]").onclick = async () => {
    try {
      await navigator.clipboard.writeText(url);
      d.querySelector("[data-copy]").textContent = "Copied";
    } catch {
      d.querySelector("input").select();
    }
  };
  d.addEventListener("close", () => d.remove(), { once: true });
}
const columns = [
  "name",
  "baseOnly",
  "pair1Qty",
  "pair1Ceiling",
  "pair2Qty",
  "pair2Ceiling",
  "extraBase",
  "extraAccent",
  "stockBudget",
  "totalBudget",
];
function parseCsv(text) {
  const rows = [];
  let row = [],
    value = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        value += '"';
        i++;
      } else if (c === '"') quoted = false;
      else value += c;
    } else if (c === '"' && value === "") quoted = true;
    else if (c === ",") {
      row.push(value);
      value = "";
    } else if (c === "\n") {
      row.push(value.replace(/\r$/, ""));
      if (row.some(Boolean)) rows.push(row);
      row = [];
      value = "";
    } else value += c;
  }
  if (quoted) throw Error("A quoted CSV cell was not closed.");
  row.push(value.replace(/\r$/, ""));
  if (row.some(Boolean)) rows.push(row);
  if (
    (rows.shift() || [])
      .map((x, i) => (i === 0 ? x.replace(/^\uFEFF/, "") : x))
      .join(",") !== columns.join(",")
  )
    throw Error(
      "The CSV headers do not match the example. Download the example and use those column names.",
    );
  if (!rows.length || rows.length > 6)
    throw Error("Import one to six shop rows at a time.");
  return rows.map((r, i) => {
    if (r.length !== columns.length)
      throw Error(
        "Row " + (i + 2) + " must have exactly " + columns.length + " columns.",
      );
    return r;
  });
}
function importPreview() {
  const target = document.querySelector("#import-preview");
  if (!target) return;
  target.innerHTML = `<form class="form" id="import-form" style="margin-top:18px"><h3>Review ${importRows.length} prepared offers</h3>${importRows.map((r, i) => `<fieldset><legend>Row ${i + 2}</legend><div class="fields">${r.map((v, j) => field(["Shop name", "Base-only customers", "Pair group 1 customers", "Pair group 1 maximum ($)", "Pair group 2 customers", "Pair group 2 maximum ($)", "Extra base limit", "Extra accessory limit", "Stock budget ($)", "Total budget ($)"][j], `row-${i}-${j}`, v, "text", "required")).join("")}</div></fieldset>`).join("")}<div class="actions"><button type="submit" class="btn">Save all prepared offers</button>${btn("Cancel import", "cancel-import", "secondary")}</div></form>`;
}
function toImport(form) {
  const f = new FormData(form);
  return importRows.map((r, i) => {
    try {
      const v = (j) => f.get(`row-${i}-${j}`);
      const n = (j) => {
        if (!/^\d+$/.test(v(j)))
          throw Error(columns[j] + " needs a whole number including zero.");
        return Number(v(j));
      };
      return {
        name: v(0),
        baseOnly: n(1),
        bundles: [
          { qty: n(2), ceiling: readMoney(v(3)) },
          { qty: n(4), ceiling: readMoney(v(5)) },
        ].filter((b) => b.qty),
        extraBase: n(6),
        extraAccent: n(7),
        stockBudget: readMoney(v(8)),
        totalBudget: readMoney(v(9)),
      };
    } catch (e) {
      throw Error("Row " + (i + 2) + ": " + e.message);
    }
  });
}
function download(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function safely(fn) {
  return async (...args) => {
    try {
      await fn(...args);
    } catch (e) {
      message(e.message || "Unable to complete this action.", true);
      notice.scrollIntoView({ block: "nearest" });
    }
  };
}
document.addEventListener(
  "click",
  safely(async (e) => {
    const a = e.target.closest("[data-view]");
    if (a) {
      message();
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      go(a.dataset.view);
      return;
    }
    const b = e.target.closest("[data-action]");
    if (!b || b.disabled) return;
    if (
      ["sample", "warm", "test-copy", "duplicate"].includes(b.dataset.action)
    ) {
      b.disabled = true;
      window.setTimeout(() => {
        if (b.isConnected) b.disabled = false;
      }, 3000);
    }
    message();
    const d = b.dataset;
    switch (d.action) {
      case "add-stock":
        landing(true);
        notice.textContent =
          document.querySelector(".workbench h2").textContent;
        break;
      case "undo-stock":
        landing();
        notice.textContent = "Original limits restored";
        document
          .querySelector('[data-action="add-stock"]')
          .focus({ preventScroll: true });
        break;
      case "review-stock": {
        b.disabled = true;
        try {
          const change = entry.changes[0];
          const lead = await api("/api/orders", { sample: "tidepool" }, null);
          remember(lead.id, lead.token, lead.name);
          const path = "/api/orders/" + lead.id;
          const fresh = await api(path + "/preview", undefined, lead.token);
          const match = fresh.changes.find(
            (r) =>
              r.id === change.id &&
              r.field === change.field &&
              r.from === change.from,
          );
          if (!match)
            throw Error(
              "The order changed. Open it to check the latest limits.",
            );
          const shop = await api(
            path + "/invite",
            { version: fresh.version, role: "shop", shopId: match.id },
            lead.token,
          );
          sessionStorage.setItem("bs-role:" + lead.id, shop.token);
          sessionStorage.setItem(
            "bs-preview:" + lead.id,
            JSON.stringify([{ ...match, to: match.from + 1 }]),
          );
          location.href = "/order/" + lead.id + "?view=mine";
        } catch (e) {
          b.disabled = false;
          throw e;
        }
        break;
      }
      case "retry":
        location.reload();
        break;
      case "warm":
        openOrder(
          await api("/api/orders", { sample: "tidepool", prepare: true }, null),
          "payment",
        );
        break;
      case "sample":
        openOrder(await api("/api/orders", { sample: d.kind }, null));
        break;
      case "import-jump":
        go("shops");
        document.querySelector("#import-file")?.focus();
        break;
      case "recent":
        document.querySelector(".recent button")?.focus();
        break;
      case "clear-quote":
        sessionStorage.removeItem("quote-draft");
        quoteForm(blankQuote(), true);
        break;
      case "custom":
        identity.textContent = "New order";
        window.scrollTo(0, 0);
        quoteForm(blankQuote(), true);
        break;
      case "resume": {
        const r = recents().find(
          (x) =>
            x.id === d.id &&
            (x.shopId || "") === d.shop &&
            (x.role || "lead") === (d.role || "lead"),
        );
        sessionStorage.setItem("bs-role:" + r.id, r.token);
        location.href = "/order/" + r.id;
        break;
      }
      case "lead": {
        const r = recents().find(
          (x) => x.id === id && (x.role || "lead") === "lead",
        );
        sessionStorage.setItem("bs-role:" + id, r.token);
        token = r.token;
        await reload();
        go("desk");
        break;
      }
      case "duplicate":
        openOrder(await mutate("duplicate", {}, false), "quote");
        break;
      case "test-copy":
        openOrder(
          await mutate("test-copy", { planIndex: selection }, false),
          "payment",
        );
        break;
      case "prepare-group":
      case "wallet-prepare":
      case "wallet-trust":
      case "begin-payment":
      case "sign-payment":
      case "decline-payment":
      case "submit-payment":
      case "check-payment": {
        b.disabled = true;
        const preparation = [
          "prepare-group",
          "wallet-prepare",
          "wallet-trust",
        ].includes(d.action);
        const original = b.textContent;
        b.setAttribute("aria-busy", "true");
        const progress =
          {
            "prepare-group": "Setting up the supplier and network fees",
            "wallet-prepare": "Creating your account",
            "wallet-trust": "Confirming your budget",
            "begin-payment": "Checking all shop balances",
            "submit-payment": "Submitting the signed payment",
            "check-payment": "Checking the original payment",
          }[d.action] || "Recording your decision";
        b.textContent = progress + "...";
        message(
          progress + " on Stellar testnet. You can return to this order later.",
        );
        try {
          const action = d.action,
            attemptId = currentAttempt()?.id;
          if (action === "wallet-prepare") {
            const signing = await import("/payment-signing.js");
            const registered = order.group?.wallets[order.shopId]?.address;
            const proof = await signing.registerWallet(
              id,
              order.shopId,
              registered,
            );
            if (!registered) await mutate("wallet-register", proof, false);
            await mutate("wallet-prepare");
          } else if (action === "wallet-trust") {
            const signing = await import("/payment-signing.js"),
              w = order.group.wallets[order.shopId];
            const signature = await signing.signTrust(
              id,
              order.shopId,
              w.address,
              order.group.issuer,
              w.trust,
              order.offers.find((o) => o.id === order.shopId).totalBudget,
            );
            await mutate("wallet-trust", { signature });
          } else if (action === "sign-payment") {
            const signing = await import("/payment-signing.js");
            const signature = await signing.signPurchase(
              id,
              order.shopId,
              order.proposal,
              currentAttempt(),
            );
            await mutate(action, { attemptId, signature });
          } else if (action === "decline-payment") {
            if (
              !confirm(
                "Stop this signature collection? The fee account has not signed. A revised purchase will need fresh decisions.",
              )
            ) {
              message();
              break;
            }
            await mutate(action, { attemptId });
          } else if (action === "submit-payment") {
            await mutate(action, { attemptId });
            if (["submitted", "uncertain"].includes(currentAttempt()?.status))
              await mutate("check-payment", { attemptId });
          } else await mutate(action, { attemptId });
          message(order.lastChange);
        } catch (error) {
          try {
            await reload();
          } catch {
            /* retain the last known local view */
          }
          throw Error(
            error.message === "Failed to fetch"
              ? preparation
                ? "Account setup was interrupted. Reopen Payment to check progress and continue with the same accounts."
                : "The connection was interrupted. Refresh this same order and check the saved payment reference before continuing."
              : error.message,
          );
        } finally {
          if (b.isConnected) {
            b.disabled = false;
            b.textContent = original;
            b.removeAttribute("aria-busy");
          }
        }
        break;
      }
      case "edit-quote":
        quoteForm(order.quote);
        break;
      case "add-tier": {
        const p = document.querySelector(`[data-tiers="${d.product}"]`);
        if (p.children.length >= 3)
          throw Error(
            "Enter a minimum and up to two volume discounts per product.",
          );
        p.insertAdjacentHTML(
          "beforeend",
          tierFields(d.product, { min: 1, price: 0 }, p.children.length),
        );
        break;
      }
      case "remove-tier":
        b.closest(".tier").remove();
        break;
      case "add-shop":
      case "edit-offer": {
        const add = d.action === "add-shop",
          s = add ? blankOffer() : order.offers.find((o) => o.id === d.id);
        main.innerHTML =
          header() +
          `<div class="form-shell"><section class="panel"><h2>${add ? "Prepare a shop offer" : "Edit prepared offer"}</h2>${offerFields(s, add)}</section></div>`;
        break;
      }
      case "invite": {
        const r = await mutate("invite", { role: d.role, shopId: d.id }, false);
        showInvite(r, d.role);
        break;
      }
      case "seat": {
        if (!order.sample)
          throw Error("Use a private invitation for independent shops.");
        const fromPreview = !!preview;
        const requests =
          preview?.requests ??
          (preview ? [{ ...preview, to: preview.from + 1 }] : []);
        const r = await mutate("invite", { role: "shop", shopId: d.id }, false);
        sessionStorage.setItem("bs-role:" + id, r.token);
        token = r.token;
        await reload();
        go(
          isTestnet() &&
            !d.edit &&
            !fromPreview &&
            (!order.proposal || currentAttempt())
            ? "payment"
            : order.proposal
              ? "purchase"
              : "mine",
        );
        if (fromPreview) {
          const f = document.querySelector("#offer-form");
          if (f) {
            for (const r of requests.filter((r) => r.id === d.id))
              f.elements[r.field].value = r.to;
            f.querySelector('[data-action="shop-preview"]').click();
          }
        }
        break;
      }
      case "revoke":
        if (
          confirm(
            "Revoke all invitations for this seat? You can create a new invitation later.",
          )
        ) {
          await mutate("revoke", { role: d.role, shopId: d.id }, false);
          message("Invitations revoked.");
        }
        break;
      case "remove-shop":
        if (confirm("Remove this shop and revoke its invitations?")) {
          await mutate("remove-shop", { shopId: d.id });
          message("Shop removed.");
        }
        break;
      case "preview": {
        const r = await api(endpoint("preview"));
        if (r.version !== order.version) {
          order = r;
          render();
          throw Error("The order changed. Check the latest version.");
        }
        if (!r.changes.length) {
          message(
            order.result.best
              ? "No improvement found by adding one piece. Compare the available quotes."
              : "No improvement found within the shop budgets and stock limits. Review the quote or invite another shop.",
          );
          break;
        }
        previewChoices = r.changes;
        preview = r.changes[0];
        render();
        document
          .querySelector("#change-preview")
          ?.focus({ preventScroll: true });
        document
          .querySelector("#change-preview")
          ?.scrollIntoView({ block: "nearest" });
        message(
          preview.requests
            ? "Suggested changes only. Review each shop’s limit."
            : `${preview.name} · ${preview.from} → ${preview.from + 1}`,
        );
        break;
      }
      case "clear-preview":
        preview = null;
        render();
        document.querySelector('[data-action="preview"]')?.focus();
        break;
      case "shop-preview": {
        const f = document.querySelector("#offer-form");
        if (!f.reportValidity()) return;
        clearTimeout(shopTimer);
        const seq = ++previewSequence;
        const r = await mutate("shop-preview", { offer: readOffer(f) }, false),
          own = r.best?.allocations.find((a) => a.id === order.shopId);
        if (!f.isConnected || seq !== previewSequence) return;
        document.querySelector("#shop-preview").innerHTML =
          `<div class="callout"><h3>Purchase preview</h3>${r.best ? `<p>${count(r.best.customerOrders, "customer order")} · ${r.best.accent ? money(r.best.basePrice + r.best.accentPrice) + " per pair" : ""}</p><p>Your share: <strong>${money(own.total)}</strong><br>Extra stock: ${count(own.extraBase + own.extraAccent, "piece")} · ${money(own.stockCost)}</p>` : "<p>These changes still leave a shortage or exceed a budget.</p>"}</div>`;
        break;
      }
      case "propose":
        await mutate("propose", { planIndex: selection });
        go("purchase");
        message("Purchase proposed. Each shop must review its share.");
        break;
      case "reopen":
        if (
          confirm(
            "Reopen this purchase? Every recorded shop decision will be cleared.",
          )
        ) {
          await mutate("reopen");
          go("desk");
          message("Purchase reopened. Previous decisions cleared.");
        }
        break;
      case "csv": {
        const r = await fetch(endpoint("csv"), {
          headers: { Authorization: "Bearer " + token },
        });
        if (!r.ok) throw Error((await r.json()).error);
        download(
          await r.blob(),
          confirmedReceipt()
            ? "beforestock-test-purchase.csv"
            : "beforestock-draft.csv",
        );
        break;
      }
      case "print":
        window.print();
        break;
      case "example":
        download(
          new Blob(
            [
              columns.join(",") +
                (order.quote.accent
                  ? '\n"Example shop",20,10,185,5,175,0,2,100,7000\n'
                  : '\n"Example shop",20,0,0,0,0,0,0,0,7000\n'),
            ],
            { type: "text/csv" },
          ),
          "beforestock-shop-example.csv",
        );
        break;
      case "cancel-import":
        importRows = null;
        document.querySelector("#import-preview").innerHTML = "";
        document.querySelector("#import-file").value = "";
        break;
      case "refresh":
        await reload();
        message("Latest order loaded.");
        break;
    }
  }),
);
document.addEventListener(
  "change",
  safely(async (e) => {
    if (e.target.name === "hasAccent") setAccent();
    if (e.target.name === "plan") {
      preview = null;
      selection = Number(e.target.value);
      sessionStorage.setItem(
        "choice:" + order.id,
        JSON.stringify([order.quoteRevision, plans()[selection]]),
      );
      render();
      document.querySelector("input[name=plan]:checked")?.focus();
    }
    if (e.target.name === "preview-choice") {
      preview = previewChoices[Number(e.target.value)];
      render();
      document.querySelector("#change-preview")?.focus();
    }
    if (e.target.id === "import-file") {
      const file = e.target.files[0];
      if (file) {
        if (file.size > 20000)
          throw Error("Choose a CSV file smaller than 20 KB.");
        importRows = parseCsv(await file.text());
        importPreview();
      }
    }
  }),
);
document.addEventListener(
  "submit",
  safely(async (e) => {
    const f = e.target;
    if (
      !["quote-form", "offer-form", "decision-form", "import-form"].includes(
        f.id,
      )
    )
      return;
    e.preventDefault();
    message();
    if (f.id === "quote-form") {
      const q = readQuote(f);
      if (f.dataset.new === "true") {
        const created = await api("/api/orders", { quote: q }, null);
        sessionStorage.removeItem("quote-draft");
        openOrder(created);
      } else {
        await mutate("quote", { quote: q });
        go("quote");
        message("Supplier quote revised.");
      }
    }
    if (f.id === "offer-form") {
      const offer = readOffer(f);
      await mutate(f.dataset.add === "true" ? "add-shop" : "offer", { offer });
      go(order.role === "shop" ? "mine" : "shops");
      message(
        order.role === "shop"
          ? "Your offer was saved. The order desk has been recalculated."
          : "Offer saved. Add another shop or compare prices on the order desk.",
      );
    }
    if (f.id === "decision-form") {
      if (isTestnet() && e.submitter.value === "agreed") {
        const signing = await import("/payment-signing.js");
        await signing.rememberReview(id, order.shopId, order.proposal);
      }
      await mutate("decision", {
        decision: e.submitter.value,
        note: new FormData(f).get("note"),
      });
      message("Decision saved.");
    }
    if (f.id === "import-form") {
      await mutate("import", { offers: toImport(f) });
      importRows = null;
      go("shops");
      message("All prepared offers imported together.");
    }
  }),
);
let shopTimer,
  previewSequence = 0;
document.addEventListener("input", (e) => {
  const f = e.target.closest("#offer-form"),
    panel = f?.querySelector("#shop-preview");
  if (!panel) return;
  clearTimeout(shopTimer);
  previewSequence++;
  panel.replaceChildren();
  shopTimer = setTimeout(() => {
    if (f.isConnected && f.checkValidity())
      f.querySelector('[data-action="shop-preview"]').click();
  }, 350);
});
window.addEventListener("popstate", () => {
  preview = null;
  selection = restoreChoice();
  render();
});
async function init() {
  const match = location.pathname.match(/^\/order\/([a-f\d-]{36})$/);
  if (!match) {
    entry = await api("/api/sample", undefined, null);
    if (!entry.commercial)
      throw Error(
        "This server is outdated. Start BeforeStock again with npm start.",
      );
    landing();
    return;
  }
  id = match[1];
  const invite = location.hash.slice(1);
  if (/^[A-Za-z0-9_-]{43}$/.test(invite)) {
    sessionStorage.setItem("bs-role:" + id, invite);
    history.replaceState({}, "", location.pathname + location.search);
  }
  token =
    sessionStorage.getItem("bs-role:" + id) ||
    recents().find((r) => r.id === id)?.token;
  await reload();
  const proposed = sessionStorage.getItem("bs-preview:" + id);
  if (proposed && view() === "mine") {
    sessionStorage.removeItem("bs-preview:" + id);
    const requests = JSON.parse(proposed);
    const form = document.querySelector("#offer-form");
    if (form) {
      for (const r of requests)
        if (
          r.id === order.shopId &&
          ["extraAccent", "extraBase"].includes(r.field)
        )
          form.elements[r.field].value = r.to;
      form.querySelector('[data-action="shop-preview"]').click();
    }
  }
}
init().catch((e) => {
  message(
    e.message === "Failed to fetch"
      ? "Connection lost. Reconnect to the local app and retry."
      : e.message,
    true,
  );
  main.innerHTML =
    '<section class="panel empty"><h2>We could not open the order.</h2><p>Check the invitation or return to your orders.</p><button class="btn" data-action="retry">Retry</button> <a class="btn secondary" href="/">All orders</a></section>';
});
