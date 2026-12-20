export function checkout({ main, esc, money, date, desk, getPlan }) {
  const signerPath = "/signer.js";
  const signer = () => import(signerPath);
  let state,
    link,
    busy = false;
  const started = new WeakMap();
  const key = "beforestock-purchases";
  const valid = /^[a-f0-9]{64}$/;
  const recent = () =>
    JSON.parse(localStorage.getItem(key) || "[]").filter(
      (x) => valid.test(x.id) && x.until > Date.now(),
    );
  const saved = document.querySelector("#saved");
  saved.hidden = !recent().length;
  function saveRef() {
    const { id, until, quote } = state;
    history.replaceState(null, "", "#purchase/" + id);
    localStorage.setItem(
      key,
      JSON.stringify(
        [
          { id, name: quote.name, until },
          ...recent().filter((x) => x.id !== id),
        ].slice(0, 24),
      ),
    );
    saved.hidden = false;
  }
  const button = (title, op, shop = "", cls = "") =>
    `<button class="btn ${cls}" data-pay="${op}" data-shop="${shop}">${esc(title)}</button>`;
  function shell(title, content) {
    main.innerHTML = `<div class="checkout"><div class="catalog-title"><div><div class="eyebrow">Stellar testnet · Supplier purchase</div><h1>${esc(title)}</h1></div><div class="actions">${state ? button("Refresh", "read", "", "secondary small-btn") : ""}${button("Back to planner", "back", "", "subtle small-btn")}</div></div><div id="feedback" role="status"></div>${content}<p class="small">Stellar testnet · BSUSD has no cash value. Amounts and addresses are public on the test network. Payment does not guarantee delivery.</p></div>`;
    window.scrollTo(0, 0);
    main.querySelector("h1").setAttribute("tabindex", "-1");
    main.querySelector("h1").focus({ preventScroll: true });
  }
  function breakdown({
    quote: q,
    plan: p,
    offers,
    group: g,
    approved,
    declined,
  }) {
    const a = g?.attempt;
    return `<section class="panel"><div class="section-head"><h2>${esc(q.supplier)}</h2><strong>${money(p.total)} total</strong></div><div>${p.base} × ${esc(q.base.name)} at ${money(p.basePrice)}${p.accent ? " + " + p.accent + " × " + esc(q.accent.name) + " at " + money(p.accentPrice) : ""}</div>
<p>${p.customerOrders} customer orders · ${p.extras ? p.extras + " extra " + (p.extras === 1 ? "unit" : "units") + " costing " + money(p.stockCost) + " included" : "No extra stock"}${p.excluded ? " · " + p.excluded + " excluded" : ""}</p>
${p.allocations
  .map((x) => {
    const w = g?.wallets[x.id];
    const label = a?.receipt
      ? "Confirmed"
      : declined === x.id
        ? "Declined"
        : a?.signedIds.includes(x.id)
          ? "Signed"
          : approved?.includes(x.id)
            ? "Approved"
            : w?.ready
              ? "Ready"
              : w
                ? "Joined"
                : "";
    return `<div class="stat-line"><span><b>${esc(x.name)}</b> · ${x.base} × ${esc(q.base.name)}${x.accent ? " + " + x.accent + " × " + esc(q.accent.name) : ""}<br><small>${x.extraBase + x.extraAccent} extra · ${money(x.stockCost)} stock${label ? " · " + label : ""}</small></span><strong>${money(x.total)}</strong></div>`;
  })
  .join("")}
<details><summary>Terms and shop limits</summary><p>Quote closes ${date(q.expires)}. Merchandise only, before shipping and taxes.</p>${offers.map((o) => `<p>${esc(o.name)} · ${money(o.stockBudget)} stock limit · ${money(o.totalBudget)} total limit</p>`).join("")}</details></section>`;
  }
  async function runExisting(id) {
    shell("Opening purchase", "");
    await call("read", { id });
    render();
  }
  async function choose() {
    state = null;
    const plan = getPlan();
    const previous = started.get(plan.plan);
    if (previous) return runExisting(previous);
    shell(
      plan.quote.name,
      `<section class="panel tint"><h2>Who will sign?</h2><div class="pay-options"><div><p>You control a separate test identity for each shop. Review and sign one share at a time.</p>${button("Prepare all shop accounts", "solo")}</div><div><p>Each shop joins from a different browser and signs its own share. You coordinate the purchase.</p>${button("Invite separate shops", "shared", "", "secondary")}</div></div><p class="small">Use fictional details only. Shops see the order and limits. Preparation creates disposable accounts. Keep this browser profile. Open purchases last 24 hours, submitted purchases seven days.</p></section>${breakdown(plan)}`,
    );
  }
  function reference(s, a) {
    const g = s.group;
    return `<details><summary>Stellar testnet details</summary><p>BSUSD issuer · ${g.issuer}</p><p>Supplier · ${g.receiver}</p><p>Fee account · ${g.coordinator}</p>${s.offers.map((o) => `<p>${esc(o.name)} · ${g.wallets[o.id]?.address || "Waiting for shop"}</p>`).join("")}${a ? `<p>Transaction · ${a.hash}</p><p>Purchase fingerprint · ${a.digest}</p>` : ""}</details>`;
  }
  function controls(s) {
    const { group: g, plan: p, lead, own, solo, offers } = s,
      a = g.attempt,
      r = a?.receipt;
    const mine = p.allocations.filter((o) => own.includes(o.id));
    const waiting = offers.filter((o) => !g.wallets[o.id]);
    const payers = p.allocations.filter((o) => o.total > 0);
    const fee = `<p class="small">The coordinator covers the network fee, up to ${(payers.length * 0.0001).toFixed(4)} test XLM for the purchase.</p>`;
    const stop = (shop) => button("Decline", "decline", shop, "subtle");
    if (r)
      return `<h2>Supplier payment confirmed</h2><p>${esc(s.quote.supplier)} received <b>${money(r.totalCents).slice(1)} BSUSD</b> from ${r.payments.length} paying shop${r.payments.length === 1 ? "" : "s"}.</p><p>Ledger ${r.ledger} · ${date(r.closedAt)} · ${(Number(r.fee) / 1e7).toFixed(7)} test XLM fee paid by the coordinator</p><div class="actions"><a class="btn" target="_blank" rel="noreferrer" href="https://horizon-testnet.stellar.org/transactions/${r.hash}">View transaction ↗</a><a target="_blank" rel="noreferrer" href="https://horizon-testnet.stellar.org/transactions/${r.hash}/operations">Check payments ↗</a>${button("Export CSV", "csv", "", "secondary")}${button("Print purchase", "print", "", "subtle")}</div><p>Transaction · ${r.hash}</p>`;
    if (s.busy)
      return `<h2>${esc(s.stage || "Preparing purchase")}</h2><p>Refresh shortly to see the next step.</p>`;
    if (s.declined || ["failed", "expired"].includes(a?.status))
      return `<h2>${s.declined ? "Purchase stopped" : a.status === "expired" ? "Signing window closed" : "Payment failed"}</h2><p>All shops must agree again. To change the terms, start a new purchase from the planner.</p>${lead ? button("Request fresh reviews", "reopen") : "Wait for the organizer to reopen."}`;
    if (a && ["submitted", "uncertain"].includes(a.status))
      return `<h2>Waiting for network confirmation</h2><p>Check this transaction before doing anything else. Do not start a replacement.</p><div class="actions">${button("Check payment", "check")}${lead && Date.now() < a.maxTime * 1000 ? button("Resend same transaction", "submit", "", "secondary") : ""}</div>`;
    if (!g.ready) {
      if (!lead)
        return "<h2>You’ve joined the purchase</h2><p>Refresh after the organizer prepares the group accounts.</p>";
      if (!solo && waiting.length)
        return `<h2>Invite each shop</h2><p>Send each private link to one shop. It works once for 30 minutes. Generating a new link replaces the previous one.</p><div class="actions">${waiting.map((o) => button("Invite " + o.name, "invite", o.id)).join("")}</div><div id="invite"></div><p>Refresh after the shops join.</p>`;
      return `<h2>Prepare the group on Stellar testnet</h2>${button(solo ? "Resume preparation" : "Prepare group accounts", "prepare")}`;
    }
    if (!s.proposal) {
      if (mine.some((o) => !g.wallets[o.id].ready))
        return `<h2>Receive test balances</h2><p>This sets up the shop accounts. You’ll review the purchase separately.</p>${button(solo ? "Resume preparation" : "Prepare my account", "fund")}`;
      return "<h2>Waiting for the shops to prepare their accounts</h2><p>Each shop must open the purchase and choose Prepare my account. Refresh to check progress.</p>";
    }
    if (a && Date.now() >= a.maxTime * 1000)
      return `<h2>Signing window closed</h2>${button("Check expiry", "check")}`;
    const due = mine.find((o) =>
      a ? o.total && !a.signedIds.includes(o.id) : !s.approved.includes(o.id),
    );
    const deadline = a
      ? `<p>Sign by ${new Date(a.maxTime * 1000).toUTCString()}.</p>`
      : "";
    if (due) {
      const x = due;
      return `<div class="eyebrow">${a ? "Sign payment" : "Review purchase"} · ${mine.indexOf(x) + 1} of ${mine.length}</div><h2>${esc(x.name)} · ${money(x.total)}</h2><p>${x.customers} customer orders. ${x.stockCost ? "Extra stock costs " + money(x.stockCost) + " and is included in this share." : "No extra stock."}</p><p>${a ? "Sign this shop’s share of" : "Approve this shop’s share of"} the ${money(p.total)} purchase from ${esc(s.quote.supplier)}. ${a ? "The organizer submits after all signatures are in." : "Signing comes after approval."}</p>${fee}${deadline}<div class="actions">${button((a ? "Sign " : "Approve ") + money(x.total), a ? "sign" : "approve", x.id)}${stop(x.id)}</div>`;
    }
    if (lead && !a && s.approved.length === offers.length)
      return `<h2>Every shop has agreed</h2>${fee}${button("Prepare joint payment", "begin")}`;
    if (lead && a && payers.every((o) => a.signedIds.includes(o.id)))
      return `<h2>All shares signed</h2><p>Submit ${money(p.total)} in BSUSD to ${esc(s.quote.supplier)} in one transaction.</p>${fee}${deadline}<div class="actions">${button("Submit payment", "submit")}${button("Cancel signing", "decline", "", "secondary")}</div>`;
    return `<h2>${a ? "Waiting for signatures" : "Waiting for the group"}</h2><p>Refresh to check progress. ${a ? "The organizer submits when everyone has signed." : "Signing begins after all shops agree and the organizer prepares payment."}</p>${deadline}${lead ? button("Stop purchase", "decline", "", "secondary") : mine.length && (!a || mine[0].total) ? stop(mine[0].id) : ""}`;
  }
  function render() {
    const s = state;
    shell(
      s.quote.name,
      `<section class="panel tint"><div class="eyebrow">${s.solo ? "Guided purchase · You control every shop" : s.lead ? "Organizer" : "Shop participant"} · Round ${s.version}</div>${controls(s)}${reference(s, s.group.attempt)}</section>${breakdown(s)}<p class="small">Available in this browser until ${date(new Date(s.until).toISOString())}.</p>`,
    );
  }
  function feedback(message) {
    const el = document.querySelector("#feedback");
    if (el) el.textContent = message;
  }
  async function call(op, extra = {}) {
    if (["join", "create"].includes(op)) {
      const init = await fetch("/purchase", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-BeforeStock": "1" },
        body: JSON.stringify({ op: "session" }),
        signal: AbortSignal.timeout(15000),
      });
      if (!init.ok)
        throw Error("Payment setup is offline. You can still plan orders.");
    }
    const response = await fetch("/purchase", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-BeforeStock": "1" },
      body: JSON.stringify({
        op,
        id: state?.id,
        version: state?.version,
        attempt: state?.group.attempt?.id,
        ...extra,
      }),
      signal: AbortSignal.timeout(85000),
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error);
    state = result;
    saveRef();
  }
  async function fund() {
    feedback(
      "Preparing each shop’s test balance. You will review and sign the purchase separately.",
    );
    const ids = state.own.filter((id) => !state.group.wallets[id].ready);
    if (
      ids.some(
        (id) =>
          !(state.group.wallets[id].trust?.maxTime > Date.now() / 1000 + 15),
      )
    )
      await call("refreshTrust");
    const wallet = await signer(),
      signatures = {};
    for (const id of ids) {
      const w = state.group.wallets[id];
      if (!w.ready)
        signatures[id] = await wallet.signTrust(
          state.id,
          id,
          w.address,
          state.group.issuer,
          w.trust,
          state.offers.find((o) => o.id === id).totalBudget,
        );
    }
    if (Object.keys(signatures).length) await call("fund", { signatures });
  }
  function csv() {
    const { group: g, plan: p, quote: q } = state,
      r = g.attempt.receipt;
    const rows = [
      [
        "Supplier",
        "Order",
        "Shop",
        q.base.name,
        q.accent?.name || "Accessory",
        "Extra base",
        "Extra accessory",
        "Stock USD",
        "Paid BSUSD",
        "Source",
        "Destination",
        "Issuer",
        "Transaction",
        "Ledger",
        "Confirmed UTC",
        "Fee stroops (group)",
      ],
    ];
    for (const x of p.allocations)
      rows.push([
        q.supplier,
        q.name,
        x.name,
        x.base,
        x.accent,
        x.extraBase,
        x.extraAccent,
        (x.stockCost / 100).toFixed(2),
        (x.total / 100).toFixed(2),
        g.wallets[x.id].address,
        g.receiver,
        g.issuer,
        r.hash,
        r.ledger,
        r.closedAt,
        "",
      ]);
    rows.push([
      "",
      "",
      "Total",
      p.base,
      p.accent,
      "",
      "",
      (p.stockCost / 100).toFixed(2),
      (p.total / 100).toFixed(2),
      "",
      g.receiver,
      g.issuer,
      r.hash,
      r.ledger,
      r.closedAt,
      r.fee,
    ]);
    const cell = (v) =>
      '"' +
      String(v)
        .replace(/^[\s]*[=+@-]/, "'$&")
        .replaceAll('"', '""') +
      '"';
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([rows.map((row) => row.map(cell).join(",")).join("\r\n")], {
        type: "text/csv",
      }),
    );
    a.download = "beforestock-purchase.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  async function run(op, shop) {
    if (busy) return;
    busy = true;
    document.body.classList.add("processing");
    try {
      if (op === "choose") return await choose();
      if (op === "back") {
        leave();
        desk();
        return;
      }
      if (op === "saved") {
        state = null;
        return shell(
          "Saved purchases",
          `<section class="panel"><p>Open a purchase in this browser profile.</p><div class="actions">${
            recent()
              .map((x) => button(x.name, "open", x.id, "secondary"))
              .join("") || "No recent purchases."
          }</div></section>`,
        );
      }
      if (op === "print") return window.print();
      if (op === "csv") return csv();
      if (op === "copy") {
        await navigator.clipboard.writeText(
          document.querySelector("#private-link").value,
        );
        return feedback("Link copied. Send it only to this shop.");
      }
      feedback(
        {
          submit:
            "Submitting one payment. If interrupted, reopen this purchase to check the same transaction.",
          begin: "Checking each shop’s balance and the supplier account…",
          check: "Checking the ledger and reconciling every share…",
        }[op] || "Updating purchase…",
      );
      if (op === "open") {
        state = null;
        await call("read", { id: shop });
      } else if (op === "join") {
        const wallet = await signer();
        await call("join", {
          ...link,
          ...(await wallet.registerWallet(link.id, link.shop)),
        });
      } else if (op === "invite") {
        await call(op, { shop });
        render();
        document.querySelector("#invite").innerHTML =
          `<label class="field">Private link for ${esc(state.offers.find((o) => o.id === shop).name)}<input id="private-link" readonly value="${location.origin}/#join/${state.id}/${shop}/${state.code}"></label>${button("Copy invitation", "copy", "", "secondary")}`;
        return;
      } else if (op === "solo" || op === "shared" || op === "prepare") {
        if (op !== "prepare") {
          const plan = getPlan();
          await call("create", { ...plan, solo: op === "solo" });
          started.set(plan.plan, state.id);
          render();
        }
        if (op !== "shared") {
          feedback(
            "Creating separate Stellar testnet accounts. This can take a minute. Your order is saved.",
          );
          const wallets = {};
          if (state.solo) {
            const wallet = await signer();
            for (const id of state.own)
              wallets[id] = await wallet.registerWallet(
                state.id,
                id,
                state.group.wallets[id]?.address,
              );
          }
          await call("prepare", { wallets });
          if (state.solo) {
            render();
            await fund();
          }
        }
      } else if (op === "fund") await fund();
      else if (op === "approve") {
        await (await signer()).rememberReview(state.id, shop, state.proposal);
        await call(op, { shop });
      } else if (op === "sign") {
        const signature = await (
          await signer()
        ).signPurchase(state.id, shop, state.proposal, state.group.attempt);
        await call(op, { shop, signature });
      } else if (op === "decline") {
        if (
          !confirm(
            "Stop the purchase for all shops? Everyone will need to agree again.",
          )
        )
          return;
        await call(op, { shop: shop || null });
      } else {
        await call(op);
        if (
          op === "submit" &&
          ["submitted", "uncertain"].includes(state.group.attempt.status)
        ) {
          render();
          feedback("Checking the transaction against the ledger…");
          await call("check");
        }
      }
      render();
    } catch (error) {
      if (state && op === "submit") {
        try {
          await call("read");
        } catch {
          /* keep saved hash and recovery controls */
        }
      }
      if (state) render();
      feedback(
        error.message?.startsWith("This shop") ||
          error.message?.startsWith("This purchase") ||
          (error.message?.length < 180 &&
            !/fetch|json|abort|timeout|unexpected/i.test(error.message))
          ? error.message
          : "Connection interrupted. Reopen the saved purchase and check its status before continuing.",
      );
    } finally {
      busy = false;
      document.body.classList.remove("processing");
    }
  }
  function leave() {
    history.replaceState(null, "", location.pathname);
    state = null;
  }
  document.addEventListener(
    "click",
    (e) => {
      const hit = e.target.closest("[data-pay]");
      if (busy && e.target.closest("button,.brand")) {
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
      }
      if (hit) {
        e.preventDefault();
        run(hit.dataset.pay, hit.dataset.shop);
      } else if (e.target.closest(".brand,#identity button,.reset button"))
        leave();
    },
    true,
  );
  const [kind, id, shop, code] = location.hash.slice(1).split("/");
  if (kind === "purchase" && valid.test(id)) {
    shell("Opening purchase", "");
    run("open", id);
  }
  if (
    kind === "join" &&
    valid.test(id) &&
    /^shop[0-5]$/.test(shop) &&
    valid.test(code)
  ) {
    link = { id, shop, code, version: 1 };
    shell(
      "Join a supplier purchase",
      `<section class="panel"><h2>Use this browser for your shop</h2><p>Only continue if the organizer sent you this link. Joining creates your disposable signing identity here. You can inspect the purchase and decline before signing.</p>${button("Join as a shop", "join")}</section>`,
    );
  }
}
