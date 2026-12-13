// Shopkeep owner app. Plain JS, no build step.
// Screens: Home, Inbox, Orders, Products, Enquiries, Test chat, Settings (hash routes).
// Everything a customer typed is escaped before it touches the page.

import { parseTable, rowsToProducts, productsToCsv, TEMPLATE_ROWS } from "./sheet.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const rupees = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
const view = $("#view");

// Postgres stores sizes as a JSON object and doesn't keep key order, so sort them:
// XS, S, M, L, XL, XXL, 3XL…, then numbers (UK 7, UK 8…), then anything else.
const SIZE_RANK = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "2XL", "XXXL", "3XL", "4XL", "5XL"];
function sortSizes(sizes) {
  const rank = (k) => {
    const i = SIZE_RANK.indexOf(String(k).toUpperCase().replace(/\s/g, ""));
    if (i >= 0) return [0, i];
    const n = parseFloat(String(k).replace(/[^\d.]/g, ""));
    return Number.isFinite(n) ? [1, n] : [2, 0];
  };
  return Object.fromEntries(Object.entries(sizes || {}).sort(([a], [b]) => {
    const [ga, ra] = rank(a), [gb, rb] = rank(b);
    return ga - gb || ra - rb || String(a).localeCompare(String(b));
  }));
}

const state = { me: null, config: null, route: "home", param: null, orderFilter: "open", inboxFilter: "all", openOrder: null };

// ── API ───────────────────────────────────────────────────────
async function api(path, { method = "GET", body } = {}) {
  const r = await fetch("/api/v1" + path, {
    method,
    headers: body !== undefined || method !== "GET" ? { "Content-Type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : method !== "GET" ? "{}" : undefined,
    credentials: "same-origin",
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && !path.startsWith("/auth/")) {
    showAuth();
    throw new Error("Please sign in");
  }
  if (!r.ok) throw new Error(data.error || `Error ${r.status}`);
  return data;
}

function toast(text, err = false) {
  const t = $("#toast");
  t.textContent = text;
  t.className = "toast" + (err ? " err" : "");
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), 3200);
}
const guard = (fn) => async (...a) => {
  try {
    await fn(...a);
  } catch (e) {
    if (e.message !== "Please sign in") toast(e.message, true);
  }
};

function ago(d) {
  const s = (Date.now() - new Date(d)) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return Math.floor(s / 60) + "m";
  if (s < 86400) return Math.floor(s / 3600) + "h";
  return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
const when = (d) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// ── auth ──────────────────────────────────────────────────────
let signup = false;
function showAuth() {
  $("#shell").hidden = true;
  $("#auth").hidden = false;
  setAuthMode(signup);
}
function setAuthMode(isSignup) {
  signup = isSignup;
  $("#auth-title").textContent = isSignup ? "Create your shop" : "Sign in";
  $("#auth-submit").textContent = isSignup ? "Create account" : "Sign in";
  $("#auth-switch-text").textContent = isSignup ? "Already have an account?" : "New to Shopkeep?";
  $("#auth-switch").textContent = isSignup ? "Sign in" : "Create an account";
  $$("[data-signup]").forEach((el) => (el.hidden = !isSignup || (el.hasAttribute("data-code") && (state.invite || !(state.config && state.config.signup_code_required)))));
  $("#auth-form [name=password]").autocomplete = isSignup ? "new-password" : "current-password";
  $("#auth-error").textContent = "";
  $("#forgot-wrap").hidden = isSignup;
  $("#forgot-help").hidden = true;
}
$("#forgot").onclick = (e) => {
  e.preventDefault();
  $("#forgot-help").hidden = !$("#forgot-help").hidden;
};

// Reset link from an admin: /app/#reset=<token>
function showReset(token) {
  $("#shell").hidden = true;
  $("#auth").hidden = false;
  $(".auth-card").hidden = true;
  $("#reset-card").hidden = false;
  $("#reset-form").onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    $("#reset-error").textContent = "";
    if (f.password !== f.again) return ($("#reset-error").textContent = "The two passwords don't match");
    const btn = $("button", e.target);
    btn.disabled = true;
    try {
      await api("/auth/reset", { method: "POST", body: { token, password: f.password } });
      history.replaceState(null, "", "/app/#home");
      $("#reset-card").hidden = true;
      $(".auth-card").hidden = false;
      toast("Password saved");
      await start();
    } catch (err) {
      $("#reset-error").textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  };
}
// Invite link from Shopkeep: the sign-up form without the invite-code box.
async function showInvite(token) {
  state.config = await fetch("/api/v1/config").then((r) => r.json()).catch(() => ({}));
  $("#shell").hidden = true;
  $("#auth").hidden = false;
  const r = await fetch(`/api/v1/invites/${encodeURIComponent(token)}`);
  const d = await r.json().catch(() => ({}));
  history.replaceState(null, "", "/app/");
  if (!r.ok) {
    setAuthMode(false);
    $("#auth-error").textContent = d.error || "This invite link isn't valid";
    return;
  }
  state.invite = token;
  setAuthMode(true);
  $("#auth-title").textContent = "You're invited to Shopkeep";
  if (d.shop_name) $("#auth-form [name=shop_name]").value = d.shop_name;
}
$("#auth-switch").onclick = (e) => {
  e.preventDefault();
  setAuthMode(!signup);
};
$("#auth-form").onsubmit = async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  $("#auth-submit").disabled = true;
  try {
    if (signup && state.invite) f.invite = state.invite;
    await api(signup ? "/auth/signup" : "/auth/login", { method: "POST", body: f });
    if (signup) {
      state.invite = null;
      history.replaceState(null, "", "#setup");
    }
    e.target.reset();
    await start();
  } catch (err) {
    $("#auth-error").textContent = err.message;
  } finally {
    $("#auth-submit").disabled = false;
  }
};
$("#logout").onclick = guard(async () => {
  await api("/auth/logout", { method: "POST" });
  if (events) events.close();
  state.me = null;
  showAuth();
});

// ── start & routing ───────────────────────────────────────────
async function start() {
  const reset = location.hash.match(/^#reset=([\w.-]+)$/);
  if (reset) return showReset(reset[1]);
  const join = location.hash.match(/^#join=([\w-]+)$/);
  if (join) return showInvite(join[1]);
  state.config = await fetch("/api/v1/config").then((r) => r.json()).catch(() => ({}));
  try {
    state.me = await api("/me");
  } catch {
    return;
  }
  $("#auth").hidden = true;
  $("#shell").hidden = false;
  paintShell();
  connectLive();
  route();
}

function paintShell() {
  const s = state.me.shop;
  $("#shop-name").textContent = s.name;
  const b = $("#bot-state");
  b.textContent = s.bot_enabled ? "Assistant on" : "Assistant off";
  b.className = s.bot_enabled ? "on" : "";
}

window.addEventListener("hashchange", () => {
  const join = location.hash.match(/^#join=([\w-]+)$/);
  if (join) return showInvite(join[1]);
  route();
});
function route() {
  if (!state.me) return;
  const [name, param] = (location.hash.slice(1) || "home").split(/[/?]/);
  state.route = SCREENS[name] ? name : "home";
  state.param = param || null;
  $$(".nav a").forEach((a) => a.classList.toggle("on", a.dataset.view === state.route));
  render();
}
// A thin bar at the top shows a click registered while the next screen loads.
let loadingTimer = null;
const render = guard(async () => {
  clearTimeout(loadingTimer);
  loadingTimer = setTimeout(() => document.body.classList.add("loading"), 120);
  state.freshStats = null;
  try {
    await SCREENS[state.route]();
  } finally {
    clearTimeout(loadingTimer);
    document.body.classList.remove("loading");
  }
  refreshBadges(state.freshStats);
});

// ── live updates ─────────────────────────────────────────────
let events = null;
let refreshTimer = null;
function connectLive() {
  if (events) events.close();
  events = new EventSource("/api/v1/events");
  events.onopen = () => $("#live").classList.add("on");
  events.onerror = () => $("#live").classList.remove("on");
  events.onmessage = (e) => {
    const { kind } = JSON.parse(e.data);
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(async () => {
      if (kind === "settings") {
        state.me = await api("/me");
        paintShell();
      }
      // Don't redraw a form the owner is typing in.
      if (["settings", "products"].includes(state.route) && kind !== "settings") return refreshBadges();
      if (document.activeElement && document.activeElement.closest("#view form, .composer")) return SCREENS[state.route].live ? SCREENS[state.route].live() : refreshBadges();
      render();
    }, 250);
  };
}
async function refreshBadges(known) {
  const s = known || (await api("/stats").catch(() => null));
  if (!s) return;
  const set = (id, n) => {
    const el = $(id);
    el.hidden = !n;
    el.textContent = n;
  };
  set("#badge-inbox", s.needs_human);
  set("#badge-orders", s.to_review);
  set("#badge-leads", s.new_leads);
}

// ── Home ──────────────────────────────────────────────────────
async function home() {
  const [stats, { alerts }, { products }] = await Promise.all([api("/stats"), api("/alerts"), api("/products")]);
  state.freshStats = stats;
  const s = state.me.shop;
  const d = setupDone(s, products.length);
  const steps = [
    { done: d.instagram, label: "Connect your Instagram account", href: "#setup/instagram" },
    { done: d.products, label: "Add your products and prices", href: "#setup/products" },
    { done: d.shop, label: "Answer a few questions about your shop", href: "#setup/shop" },
    { done: d.payments, label: "Set up payments (UPI ID)", href: "#setup/payments" },
    { done: false, label: "Try your assistant in the test chat", href: "#test", optional: true },
    { done: d.golive, label: "Turn on the assistant", href: "#setup/golive" },
  ];
  const left = steps.filter((x) => !x.done && !x.optional).length;
  view.innerHTML = `
    <div class="page-head"><h1 class="grow">Good ${greeting()}, ${esc((state.me.user.name || "").split(" ")[0] || "there")}</h1>
      ${state.me.ai ? "" : `<span class="pill needs">No AI key on the server</span>`}</div>
    <div class="stats">
      <a class="stat" href="#orders"><span>Orders today</span><b>${stats.orders_24h}</b></a>
      <a class="stat" href="#orders"><span>Paid today</span><b>${rupees(stats.revenue_24h)}</b></a>
      <a class="stat ${stats.to_review ? "warn" : ""}" href="#orders"><span>COD to review</span><b>${stats.to_review}</b></a>
      <a class="stat ${stats.needs_human ? "warn" : ""}" href="#inbox"><span>Chats needing you</span><b>${stats.needs_human}</b></a>
    </div>
    ${usageCard(stats.usage)}
    <div class="two">
      <section class="card pad">
        <div class="row"><h2 class="grow">${left ? `Get set up · ${left} step${left > 1 ? "s" : ""} left` : "You're all set"}</h2>${left ? `<a class="btn primary sm" href="#setup">Continue setup</a>` : ""}</div>
        <ol class="steps">${steps.map((x) => `<li class="${x.done ? "done" : ""}"><span class="tick">${x.done ? "✓" : ""}</span><span class="label">${esc(x.label)}</span><a class="btn sm" href="${x.href}">${x.done ? "Edit" : "Open"}</a></li>`).join("")}</ol>
      </section>
      <section class="card pad">
        <div class="row"><h2 class="grow">Activity</h2>${alerts.some((a) => !a.read) ? `<button class="btn sm" id="read-all">Mark all read</button>` : ""}</div>
        ${alerts.length ? `<ul class="alerts">${alerts.slice(0, 12).map(alertItem).join("")}</ul>` : `<p class="empty">New orders, payments and chats that need you will show up here.</p>`}
      </section>
    </div>`;
  const ra = $("#read-all");
  if (ra) ra.onclick = guard(async () => (await api("/alerts/read", { method: "POST" }), render()));
}
function usageCard(u) {
  if (!u) return "";
  const n = (v) => Number(v).toLocaleString("en-IN");
  const month = new Date().toLocaleDateString("en-IN", { month: "long" });
  if (!u.limit)
    return `<section class="card pad usage"><div class="row"><h2 class="grow">Conversations in ${month}</h2><b class="usage-num">${n(u.used)}</b></div>
      <p class="muted small">One conversation is one customer chatting within 24 hours, however many messages they send.</p></section>`;
  const pct = Math.round((u.used / u.limit) * 100);
  const tone = pct >= 100 ? "over" : pct >= 80 ? "near" : "";
  const note = pct >= 100 ? "You're over this month's limit. Shopkeep keeps replying; we'll message you about the right plan." : pct >= 80 ? "You're close to this month's limit. Shopkeep keeps replying even if you go over." : "One conversation is one customer chatting within 24 hours, however many messages they send.";
  return `<section class="card pad usage ${tone}">
    <div class="row"><h2 class="grow">Conversations in ${month}</h2><span class="pill">${esc(u.plan_label)} plan</span></div>
    <div class="usage-line"><b class="usage-num">${n(u.used)}</b><span class="muted">of ${n(u.limit)}</span><span class="grow"></span><span class="muted small">${pct}%</span></div>
    <div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="${u.limit}" aria-valuenow="${u.used}"><i style="width:${Math.min(100, pct)}%"></i></div>
    <p class="muted small">${note}</p></section>`;
}
function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
}
function alertItem(a) {
  const link = a.conversation_id ? `#inbox/${a.conversation_id}` : a.order_id ? "#orders" : null;
  return `<li class="${a.read ? "" : "unread"}"><b>${esc(a.title)}</b>${a.body ? `<span class="sub">${esc(a.body)}</span>` : ""}
    <span class="sub">${ago(a.created_at)}${link ? ` · <a href="${link}">Open</a>` : ""}</span></li>`;
}

// ── Inbox ─────────────────────────────────────────────────────
async function inbox() {
  const { conversations } = await api(`/conversations?filter=${state.inboxFilter}`);
  const list = conversations.filter((c) => c.channel === "instagram");
  const openId = state.param;
  view.innerHTML = `
    <div class="page-head"><h1 class="grow">Inbox</h1>
      ${state.me.shop.instagram.connected ? `<span class="muted small">@${esc(state.me.shop.instagram.username)}</span>` : `<a class="btn sm" href="#settings">Connect Instagram</a>`}</div>
    <div class="card inbox ${openId ? "open" : ""}">
      <div class="conv-list">
        <div class="chips">${[["all", "All"], ["needs_human", "Needs you"], ["unread", "Unread"]].map(([k, l]) => `<button data-f="${k}" class="${state.inboxFilter === k ? "on" : ""}">${l}</button>`).join("")}</div>
        ${list.length ? list.map((c) => `
          <a class="conv ${c.id === openId ? "on" : ""} ${c.unread ? "unread" : ""}" href="#inbox/${c.id}">
            <div class="conv-top"><b>${esc(c.customer_name || (c.username ? "@" + c.username : "Customer"))}</b>${c.needs_human ? `<span class="pill needs">Needs you</span>` : ""}<time>${ago(c.last_message_at)}</time></div>
            <p>${c.last_sender === "customer" ? "" : c.last_sender === "bot" ? "Assistant: " : "You: "}${esc(c.last_text || "")}</p>
          </a>`).join("") : `<p class="empty">${state.me.shop.instagram.connected ? "No chats yet." : "Connect Instagram in Settings to see your DMs here. Until then, try the Test chat."}</p>`}
      </div>
      <div class="thread" id="thread">${openId ? "" : `<p class="empty">Pick a chat</p>`}</div>
    </div>`;
  $$(".conv-list .chips button").forEach((b) => (b.onclick = () => ((state.inboxFilter = b.dataset.f), render())));
  if (openId) await thread(openId);
}
inbox.live = () => state.param && thread(state.param, { keepDraft: true });

async function thread(id, { keepDraft = false } = {}) {
  const box = $("#thread");
  if (!box) return;
  const { conversation: c, messages, orders } = await api(`/conversations/${id}`);
  const draft = keepDraft && $("#reply") ? $("#reply").value : "";
  const paused = c.bot_paused_until && new Date(c.bot_paused_until) > new Date();
  const windowOpen = c.last_customer_message_at && Date.now() - new Date(c.last_customer_message_at) < 24 * 3600 * 1000;
  box.innerHTML = `
    <div class="thread-head">
      <a class="btn sm hide-lg" href="#inbox" style="display:none" id="back">←</a>
      <div class="who"><b>${esc(c.customer_name || "Customer")}</b><span class="sub">${c.username ? "@" + esc(c.username) : "Instagram"}</span></div>
      ${orders.map((o) => `<a class="pill ${o.status}" href="#orders" title="${esc(o.product_name)}">${esc(o.number)}</a>`).join(" ")}
      ${c.needs_human ? `<button class="btn sm" id="resolve">Mark handled</button>` : ""}
      <button class="btn sm" id="botbtn">${paused ? "Resume assistant" : "Pause assistant"}</button>
    </div>
    ${paused ? `<div class="banner"><span class="grow">You're handling this chat. The assistant stays quiet until ${when(c.bot_paused_until)}.</span></div>` : ""}
    <div class="bubbles" id="bubbles">${bubbles(messages)}</div>
    ${windowOpen ? `<form class="composer" id="composer"><textarea id="reply" placeholder="Reply as the shop…" rows="1"></textarea><button class="btn primary">Send</button></form>`
      : `<div class="banner"><span class="grow">Instagram only allows replies within 24 hours of the customer's last message. Reply from the Instagram app if needed.</span></div>`}`;
  if (matchMedia("(max-width: 900px)").matches) $("#back").style.display = "";
  const bb = $("#bubbles");
  bb.scrollTop = bb.scrollHeight;
  $("#botbtn").onclick = guard(async () => (await api(`/conversations/${id}/bot`, { method: "POST", body: { paused: !paused } }), thread(id)));
  if ($("#resolve")) $("#resolve").onclick = guard(async () => (await api(`/conversations/${id}/resolve`, { method: "POST" }), render()));
  const form = $("#composer");
  if (form) {
    const ta = $("#reply");
    ta.value = draft;
    ta.onkeydown = (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        form.requestSubmit();
      }
    };
    form.onsubmit = guard(async (e) => {
      e.preventDefault();
      const text = ta.value.trim();
      if (!text) return;
      ta.disabled = true;
      try {
        await api(`/conversations/${id}/reply`, { method: "POST", body: { text } });
        ta.value = "";
        await thread(id);
      } finally {
        ta.disabled = false;
      }
    });
  }
}

function bubbles(messages) {
  let lastDay = "";
  return messages.map((m) => {
    const day = new Date(m.created_at).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
    const sep = day !== lastDay ? `<div class="day">${day}</div>` : "";
    lastDay = day;
    const atts = (m.attachments || []).map((a) =>
      a.type === "button" ? `<a class="paybtn" href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener">${esc(a.title)}</a>`
        : `<span class="att">${a.type === "share" || a.type === "ig_post" || a.type === "ig_reel" ? "Shared a post" : "Sent a " + esc(a.type)}${a.url ? ` · <a href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener">open</a>` : ""}</span>`).join("");
    const who = m.sender === "bot" ? "Assistant" : m.sender === "staff" ? "Team" : "";
    return `${sep}<div class="b ${m.sender}">${atts && m.sender === "customer" ? atts : ""}${esc(m.text)}${atts && m.sender !== "customer" ? atts : ""}<span class="meta">${who ? who + " · " : ""}${new Date(m.created_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span></div>`;
  }).join("");
}
const safeUrl = (u) => (/^https?:\/\//i.test(String(u || "")) ? u : "#");

// ── Orders ────────────────────────────────────────────────────
const STATUS = { awaiting_payment: "Waiting for payment", review: "COD · review", paid: "Paid", confirmed: "Confirmed", shipped: "Shipped", delivered: "Delivered", cancelled: "Cancelled" };
async function orders() {
  const f = state.orderFilter;
  const { orders } = await api(`/orders${f === "all" ? "" : `?status=${f}`}`);
  view.innerHTML = `
    <div class="page-head"><h1 class="grow">Orders</h1>
      <div class="chips">${[["open", "Open"], ["review", "COD review"], ["awaiting_payment", "Unpaid"], ["paid", "Paid"], ["confirmed", "Confirmed"], ["shipped", "Shipped"], ["all", "All"]].map(([k, l]) => `<button data-f="${k}" class="${f === k ? "on" : ""}">${l}</button>`).join("")}</div></div>
    <div class="card">${orders.length ? `<table class="table"><thead><tr><th>Order</th><th>Customer</th><th class="hide-sm">Item</th><th>Status</th><th class="num">Total</th></tr></thead>
      <tbody>${orders.map((o) => `
        <tr class="click" data-id="${o.id}"><td><b>${esc(o.number)}</b><span class="sub">${ago(o.created_at)}</span></td>
          <td>${esc(o.customer_name)}<span class="sub">${esc(o.phone)}</span></td>
          <td class="hide-sm">${esc(o.product_name)}<span class="sub">${[o.version, o.size, o.quantity > 1 ? "× " + o.quantity : ""].filter(Boolean).map(esc).join(" · ")}</span></td>
          <td><span class="pill ${o.status}">${STATUS[o.status]}</span><span class="sub">${o.payment}</span></td>
          <td class="num"><b>${rupees(o.total)}</b></td></tr>
        ${state.openOrder === o.id ? orderDetail(o) : ""}`).join("")}</tbody></table>` : `<p class="empty">No orders here yet.</p>`}</div>`;
  $$(".page-head .chips button").forEach((b) => (b.onclick = () => ((state.orderFilter = b.dataset.f), render())));
  $$("tr.click").forEach((tr) => (tr.onclick = () => ((state.openOrder = state.openOrder === tr.dataset.id ? null : tr.dataset.id), render())));
  $$("[data-act]").forEach((b) => (b.onclick = guard(() => orderAction(b.dataset.order, b.dataset.act))));
  $$("[data-pin]").forEach((b) => (b.onclick = guard(() => verifyPin(b))));
}
function orderDetail(o) {
  const flags = (o.checks && o.checks.flags) || [];
  const acts = {
    review: [["confirmed", "Confirm order", "primary"], ["cancelled", "Cancel", "danger"]],
    awaiting_payment: [["paid", "Mark as paid"], ["cancelled", "Cancel", "danger"]],
    paid: [["shipped", "Mark shipped", "primary"], ["cancelled", "Cancel", "danger"]],
    confirmed: [["shipped", "Mark shipped", "primary"], ["cancelled", "Cancel", "danger"]],
    shipped: [["delivered", "Mark delivered"]],
  }[o.status] || [];
  return `<tr class="detail"><td colspan="5"><div class="detail-grid">
    <div><h3>Deliver to</h3>${esc(o.customer_name)}<br>${esc(o.address)}<br>${esc(o.pincode)} · ${esc(o.phone)}
      ${flags.length ? `<ul class="flags">${flags.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<span class="sub">Phone and address checks passed</span>`}
      <div class="acts" style="margin-top:8px"><button class="btn sm" data-pin="${esc(o.pincode)}">Check pincode with India Post</button></div></div>
    <div><h3>Item</h3>${esc(o.product_name)}${o.version ? ` (${esc(o.version)})` : ""}${o.size ? `, size ${esc(o.size)}` : ""} × ${o.quantity}
      ${o.personalization ? `<br>Print: ${esc(o.personalization)}` : ""}
      <span class="sub">Items ${rupees(o.item_total)} · delivery ${rupees(o.delivery_fee)}${o.cod_fee ? ` · COD ${rupees(o.cod_fee)}` : ""}</span>
      ${o.payment_link_url ? `<span class="sub">Payment link: <a href="${esc(safeUrl(o.payment_link_url))}" target="_blank" rel="noopener">${esc(o.payment_link_url)}</a></span>` : ""}
      ${o.payment_id ? `<span class="sub mono">${esc(o.payment_id)}</span>` : ""}
      ${o.tracking ? `<span class="sub">Tracking: ${esc(o.tracking)}</span>` : ""}</div>
    <div><h3>History</h3><ul class="history">${(o.history || []).map((h) => `<li><span class="muted">${when(h.at)}</span> · ${esc(h.text)}</li>`).join("")}</ul>
      ${o.conversation_id ? `<a class="btn sm" style="margin-top:8px" href="#inbox/${o.conversation_id}">Open chat</a>` : ""}</div>
  </div>${acts.length ? `<div class="acts">${acts.map(([s, l, cls]) => `<button class="btn ${cls || ""}" data-order="${o.id}" data-act="${s}">${l}</button>`).join("")}<span class="muted small" style="align-self:center">The customer gets a DM about the change.</span></div>` : ""}</td></tr>`;
}
async function orderAction(id, status) {
  let body = { status };
  if (status === "shipped") {
    const tracking = await ask("Mark as shipped", "Courier and tracking number (optional). The customer gets it in a DM.", "e.g. DTDC D12345678");
    if (tracking === null) return;
    body.tracking = tracking;
  }
  if (status === "cancelled" && !(await confirmDlg("Cancel this order?", "The stock goes back and the customer gets a DM saying it's cancelled."))) return;
  const r = await api(`/orders/${id}/status`, { method: "POST", body });
  toast(r.told ? "Updated, customer told" : "Updated");
  render();
}
async function verifyPin(btn) {
  btn.disabled = true;
  const r = await fetch(`/api/pincode/${btn.dataset.pin}`).then((x) => x.json()).catch(() => ({ ok: false, error: "Couldn't reach India Post" }));
  btn.outerHTML = r.ok ? `<span class="pill on">✓ ${esc(r.district)}, ${esc(r.state)}</span>` : `<span class="pill needs">${esc(r.error)}</span>`;
}

// ── Products ──────────────────────────────────────────────────
async function products() {
  const { products } = await api("/products");
  view.innerHTML = `
    <div class="page-head"><h1 class="grow">Products</h1>${products.length ? `<button class="btn" id="export">Download sheet</button>` : ""}<button class="btn" id="import">Import from sheet</button><button class="btn primary" id="add">Add product</button></div>
    ${products.length ? `<div class="prod-grid">${products.map((p) => `
      <div class="card prod" data-id="${p.id}">
        <div class="row"><h3 class="grow">${esc(p.name)}</h3>${p.active ? "" : `<span class="pill">Hidden</span>`}</div>
        ${p.category ? `<span class="sub">${esc(p.category)}</span>` : ""}
        <div class="prices">${Object.entries(p.prices).map(([k, v]) => (Object.keys(p.prices).length > 1 ? `${esc(k)} ${rupees(v)}` : rupees(v))).join(" · ")}</div>
        <div class="sizes">${Object.entries(sortSizes(p.sizes)).map(([k, v]) => `<span class="${v === 0 ? "out" : v <= 2 ? "low" : ""}" title="${v} left">${esc(k)} · ${v}</span>`).join("")}</div>
      </div>`).join("")}</div>`
      : `<div class="card"><p class="empty">Add what you sell, with prices and stock per size. The assistant only ever quotes what's here.</p></div>`}`;
  $("#add").onclick = () => productDialog(null);
  $("#import").onclick = () => importDialog(products);
  if ($("#export")) $("#export").onclick = () => downloadCsv(`${state.me.shop.name} products.csv`, productsToCsv(products));
  $$(".prod").forEach((el) => (el.onclick = () => productDialog(products.find((p) => p.id === el.dataset.id))));
}

function downloadCsv(filename, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" }));
  a.download = filename.replace(/[\\/:*?"<>|]/g, "");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function importDialog(current) {
  const d = $("#dialog");
  const known = new Set(current.map((p) => p.name.trim().toLowerCase()));
  let ready = [];
  d.innerHTML = `<div class="dlg import">
    <h2>Import products from a sheet</h2>
    <p class="muted small">One product per row, with a heading row. Columns: <b>name</b>, <b>price</b>, and optionally category, sizes, description, other words, personalisation price, instagram posts, show.
      Prices like <span class="mono">599</span> or <span class="mono">fan 599; player 899</span>. Sizes with stock like <span class="mono">S 5; M 3; L 0</span>.
      <button type="button" class="link" id="tpl">Download a sample sheet</button></p>
    <ol class="how small">
      <li>Google Sheets: <b>File → Download → Comma-separated values (.csv)</b>, then choose the file below. Or select the cells (with the heading row), copy, and paste below.</li>
      <li>Excel: <b>File → Save as → CSV</b>, then choose the file.</li>
    </ol>
    <label class="file">Choose a .csv file<input type="file" id="csvfile" accept=".csv,.tsv,.txt,text/csv"></label>
    <textarea id="csvpaste" rows="5" placeholder="…or paste the cells here"></textarea>
    <div id="preview" class="muted small"></div>
    <div class="dlg-foot"><span class="grow"></span><button type="button" class="btn" id="icancel">Cancel</button><button type="button" class="btn primary" id="igo" disabled>Import</button></div>
  </div>`;
  const show = (text) => {
    const { products, problems } = rowsToProducts(parseTable(text));
    ready = products;
    const fresh = products.filter((p) => !known.has(p.name.trim().toLowerCase())).length;
    $("#preview", d).innerHTML = (products.length
      ? `<p class="ok">✓ ${products.length} product${products.length === 1 ? "" : "s"} ready: ${fresh} new, ${products.length - fresh} to update (same name).</p>`
      : "") + (problems.length ? `<ul class="problems">${problems.slice(0, 12).map((x) => `<li>${esc(x)}</li>`).join("")}${problems.length > 12 ? `<li>…and ${problems.length - 12} more</li>` : ""}</ul>` : "");
    $("#igo", d).disabled = !products.length;
  };
  $("#tpl", d).onclick = () => downloadCsv("shopkeep-products-sample.csv", productsToCsv(TEMPLATE_ROWS));
  $("#csvfile", d).onchange = async (e) => {
    const file = e.target.files[0];
    if (file) show(await file.text());
  };
  $("#csvpaste", d).oninput = (e) => show(e.target.value);
  $("#icancel", d).onclick = () => d.close();
  $("#igo", d).onclick = guard(async () => {
    $("#igo", d).disabled = true;
    try {
      const { added, updated } = await api("/products/import", { method: "POST", body: { products: ready } });
      d.close();
      toast(`Imported: ${added} added, ${updated} updated`);
      render();
    } finally {
      $("#igo", d).disabled = false;
    }
  });
  d.showModal();
}

function productDialog(p) {
  const d = $("#dialog");
  const prices = p ? Object.entries(p.prices) : [["standard", ""]];
  const sizes = p ? Object.entries(sortSizes(p.sizes)) : [];
  const row = (k, v, kp, vp) => `<div class="r"><input value="${esc(k)}" placeholder="${kp}"><input type="number" min="0" value="${esc(v)}" placeholder="${vp}"><button type="button" title="Remove">×</button></div>`;
  d.innerHTML = `<form class="dlg" method="dialog" id="pform">
    <h2>${p ? "Edit product" : "Add product"}</h2>
    <div class="form-grid">
      <label class="full">Name<input name="name" required value="${esc(p?.name)}" placeholder="e.g. Ferrari F1 Jersey 2026"></label>
      <label>Category<input name="category" value="${esc(p?.category)}" placeholder="e.g. F1 jerseys"></label>
      <label>Personalisation price<input name="personalization_price" type="number" min="0" value="${esc(p?.personalization_price ?? "")}" placeholder="Leave empty if not offered"><span class="hint">e.g. name &amp; number printing</span></label>
      <label class="full">Description<textarea name="description" placeholder="Material, fit, what's included…">${esc(p?.description)}</textarea></label>
      <div class="full"><label>Prices<span class="hint">One row per version, e.g. "fan" and "player". Use "standard" if there's only one price.</span></label>
        <div class="rows" id="prices">${prices.map(([k, v]) => row(k, v, "Version", "₹")).join("")}</div>
        <button type="button" class="link small" id="add-price">+ Add a price</button></div>
      <div class="full"><label>Sizes and stock<span class="hint">Units left per size. Leave empty for products without sizes.</span></label>
        <div class="rows" id="sizes">${sizes.map(([k, v]) => row(k, v, "Size", "Stock")).join("")}</div>
        <button type="button" class="link small" id="add-size">+ Add a size</button>
        ${p ? "" : `<button type="button" class="link small" id="std-sizes" style="margin-left:12px">Add S–XXL</button>`}</div>
      <label class="full">Other words customers use<input name="keywords" value="${esc((p?.keywords || []).join(", "))}" placeholder="e.g. scuderia, leclerc, red jersey"></label>
      <label class="full">Instagram post links<textarea name="post_urls" placeholder="One per line. When a customer shares one of these posts, the assistant knows which product it is.">${esc((p?.post_urls || []).join("\n"))}</textarea></label>
      <label class="full" style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" name="active" ${!p || p.active ? "checked" : ""} style="width:auto;margin:0"> Show to customers</label>
    </div>
    <p class="form-error" id="perr"></p>
    <div class="dlg-foot">${p ? `<button type="button" class="btn danger" id="pdel">Delete</button>` : ""}<span class="grow"></span>
      <button type="button" class="btn" id="pcancel">Cancel</button><button class="btn primary">Save</button></div>
  </form>`;
  const wireRows = (box) => $$(".r button", box).forEach((b) => (b.onclick = () => b.parentElement.remove()));
  const addRow = (box, kp, vp, k = "", v = "") => {
    box.insertAdjacentHTML("beforeend", row(k, v, kp, vp));
    wireRows(box);
  };
  wireRows($("#prices", d));
  wireRows($("#sizes", d));
  $("#add-price", d).onclick = () => addRow($("#prices", d), "Version", "₹");
  $("#add-size", d).onclick = () => addRow($("#sizes", d), "Size", "Stock");
  if ($("#std-sizes", d)) $("#std-sizes", d).onclick = () => ["S", "M", "L", "XL", "XXL"].forEach((s) => addRow($("#sizes", d), "Size", "Stock", s, 5));
  $("#pcancel", d).onclick = () => d.close();
  if ($("#pdel", d))
    $("#pdel", d).onclick = guard(async () => {
      if (!(await confirmDlg("Delete this product?", "Orders already placed keep their details."))) return productDialog(p);
      await api(`/products/${p.id}`, { method: "DELETE" });
      d.close();
      render();
    });
  $("#pform", d).onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const pairs = (box) => Object.fromEntries($$(".r", box).map((r) => [$$("input", r)[0].value.trim(), $$("input", r)[1].value]).filter(([k]) => k));
    const body = {
      name: f.get("name"), category: f.get("category"), description: f.get("description"),
      personalization_price: f.get("personalization_price"), keywords: f.get("keywords"),
      post_urls: f.get("post_urls"), active: f.get("active") === "on",
      prices: pairs($("#prices", d)), sizes: pairs($("#sizes", d)),
    };
    try {
      await api(p ? `/products/${p.id}` : "/products", { method: p ? "PUT" : "POST", body });
      d.close();
      toast("Saved");
      render();
    } catch (err) {
      $("#perr", d).textContent = err.message;
    }
  };
  d.showModal();
}

// ── Enquiries ─────────────────────────────────────────────────
async function leads() {
  const { leads } = await api("/leads");
  view.innerHTML = `
    <div class="page-head"><h1 class="grow">Enquiries</h1><span class="muted small">Bulk and custom orders the assistant collected</span></div>
    <div class="card">${leads.length ? `<table class="table"><thead><tr><th>Enquiry</th><th class="hide-sm">Details</th><th>Contact</th><th>Status</th></tr></thead><tbody>
      ${leads.map((l) => `<tr><td><b>${esc(l.data.summary)}</b><span class="sub">${l.data.quantity ? esc(l.data.quantity) + " pcs · " : ""}by ${esc(l.data.deadline || "—")} · ${ago(l.created_at)}</span></td>
        <td class="hide-sm">${esc(l.data.details)}</td>
        <td>${esc(l.data.contact_name)}<span class="sub">${esc(l.data.phone || "")}</span>${l.conversation_id ? `<a class="sub" href="#inbox/${l.conversation_id}">Open chat</a>` : ""}</td>
        <td><select data-lead="${l.id}">${["new", "contacted", "won", "lost"].map((s) => `<option ${l.status === s ? "selected" : ""}>${s}</option>`).join("")}</select></td></tr>`).join("")}
    </tbody></table>` : `<p class="empty">${state.me.shop.settings.bulk_orders ? "No enquiries yet." : `Bulk / custom orders are off. Describe what you offer under <a href="#settings">Settings → Bulk orders</a> and the assistant will collect enquiries.`}</p>`}</div>`;
  $$("[data-lead]").forEach((s) => (s.onchange = guard(async () => (await api(`/leads/${s.dataset.lead}`, { method: "POST", body: { status: s.value } }), toast("Saved"), refreshBadges()))));
}

// ── Test chat ─────────────────────────────────────────────────
async function test() {
  const { messages } = await api("/test-chat");
  view.innerHTML = `
    <div class="page-head"><h1 class="grow">Test chat</h1><button class="btn" id="reset">Start over</button></div>
    <div class="test-wrap">
      <div class="card phone">
        <div class="thread-head"><div class="who"><b>You, as a customer</b><span class="sub">Nothing here goes to Instagram</span></div></div>
        <div class="bubbles" id="bubbles">${messages.length ? bubbles(messages) : `<p class="empty">Message your assistant the way a customer would.</p>`}</div>
        <form class="composer" id="tform"><textarea id="ttext" rows="1" placeholder="e.g. Ferrari jersey price?"></textarea><button class="btn primary">Send</button></form>
      </div>
      <div class="card pad"><h2>Things to try</h2>
        <ul class="tips">
          <li>Ask a price the way customers do: <i>"price??"</i>, <i>"XL iruka?"</i></li>
          <li>Go all the way to an order with a name, phone and address</li>
          <li>Give a wrong phone number or pincode and see it ask again</li>
          <li>Ask something not in your shop info. It should hand over to you, not make things up</li>
        </ul>
        <p class="muted small">Orders you place here are real orders in your dashboard (marked from the test chat). Cancel them after.</p>
        ${state.me.ai ? `<p class="muted small">AI: ${esc(state.me.ai.provider)} · ${esc(state.me.ai.model)}</p>` : `<p class="pill needs">No AI key on the server yet</p>`}
      </div>
    </div>`;
  const bb = $("#bubbles");
  bb.scrollTop = bb.scrollHeight;
  $("#reset").onclick = guard(async () => (await api("/test-chat/reset", { method: "POST" }), render()));
  const ta = $("#ttext");
  ta.focus();
  ta.onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      $("#tform").requestSubmit();
    }
  };
  $("#tform").onsubmit = guard(async (e) => {
    e.preventDefault();
    const text = ta.value.trim();
    if (!text) return;
    ta.value = "";
    bb.insertAdjacentHTML("beforeend", `<div class="b customer">${esc(text)}</div><div class="day" id="typing">typing…</div>`);
    bb.scrollTop = bb.scrollHeight;
    try {
      const r = await api("/test-chat", { method: "POST", body: { text } });
      bb.innerHTML = bubbles(r.messages);
      bb.scrollTop = bb.scrollHeight;
    } catch (err) {
      $("#typing")?.remove();
      throw err;
    }
    ta.focus();
  });
}
test.live = () => {};

// ── Settings ──────────────────────────────────────────────────
async function settings() {
  state.me = await api("/me");
  paintShell();
  const s = state.me.shop;
  const st = s.settings;
  const q = new URLSearchParams(location.hash.split("?")[1] || "");
  if (q.get("ig") === "connected") toast("Instagram connected");
  const igError = q.get("ig") === "error" ? q.get("reason") || "Couldn't connect" : null;
  if (q.get("ig") === "cancelled") toast("Instagram connection cancelled");
  if (q.get("ig") === "need_id") toast("Almost there: enter your Instagram account ID");
  if (q.get("ig")) history.replaceState(null, "", "#settings");
  const f = (name, label, opts = {}) => {
    const v = st[name] ?? "";
    const input = opts.area
      ? `<textarea name="${name}" placeholder="${esc(opts.ph || "")}" ${opts.rows ? `rows="${opts.rows}"` : ""}>${esc(v)}</textarea>`
      : `<input name="${name}" ${opts.type ? `type="${opts.type}" min="0"` : ""} value="${esc(v)}" placeholder="${esc(opts.ph || "")}">`;
    return `<label class="${opts.full ? "full" : ""}">${label}${input}${opts.hint ? `<span class="hint">${opts.hint}</span>` : ""}</label>`;
  };
  const canGoLive = s.instagram.connected && state.me.ai;
  view.innerHTML = `
    <div class="page-head"><h1 class="grow">Settings</h1></div>
    <div class="settings">
      <section class="card pad"><div class="row">
        <div class="grow"><h2>Assistant</h2><p class="muted small" style="margin:4px 0 0">${s.bot_enabled ? "Replying to your Instagram DMs." : canGoLive ? "Off. Turn it on to start replying to DMs." : "Connect Instagram first" + (state.me.ai ? "." : ", and add an AI key to the server.")}</p></div>
        <label class="switch"><input type="checkbox" id="bot" ${s.bot_enabled ? "checked" : ""} ${canGoLive || s.bot_enabled ? "" : "disabled"}><span></span></label></div>
      </section>

      <section class="card pad"><h2>Instagram</h2>
        ${s.instagram.connected
          ? `<div class="row" style="margin-top:10px"><span class="pill on">Connected</span><b class="grow">@${esc(s.instagram.username)} <span class="muted small mono" style="font-weight:400">${esc(s.instagram.account_id || "")}</span></b><button class="btn danger sm" id="ig-off">Disconnect</button></div>
             <p class="muted small">Connection renews automatically${s.instagram.expires_at ? ` (current one valid until ${new Date(s.instagram.expires_at).toLocaleDateString("en-IN")})` : ""}.</p>`
          : s.instagram.needs_account_id
            ? `<p class="muted small" style="margin-top:8px">Meta connected Shopkeep to your business, but didn't say which Instagram account to use. Enter its ID once:</p>
               <ol class="how small">
                 <li>Open <b>business.facebook.com → Settings → Accounts → Instagram accounts</b>.</li>
                 <li>Click your account (e.g. coge.in). Copy the long number shown as its <b>ID</b>.</li>
               </ol>
               <form id="igidform" class="row" style="margin-top:10px">
                 <input name="ig_user_id" class="grow mono" inputmode="numeric" placeholder="e.g. 17841400000000000" required>
                 <button class="btn primary">Use this account</button>
               </form>
               <p class="form-error" id="igid-err"></p>
               <p class="muted small">Or <button type="button" class="link" id="ig-on">connect again</button>.</p>`
          : (igError ? `<p class="banner" style="margin:10px 0;border-radius:9px">Couldn't connect: ${esc(igError)}</p>` : "") + (state.me.instagram_available
            ? `<p class="muted small">Needs an Instagram professional account (Business or Creator). ${state.me.instagram_mode === "unified"
                ? "You'll sign in with Facebook or Instagram, pick your business and your Instagram account, and allow Shopkeep to manage messages."
                : "You'll sign in on Instagram and allow Shopkeep to read and reply to messages."}
               Also turn on <b>Allow access to messages</b> in the Instagram app (Settings → Messages and story replies → Message controls → Connected tools).</p>
               <button class="btn primary" id="ig-on">Connect Instagram</button>`
            : `<p class="muted small">Instagram isn't set up on this server yet. The server owner needs to add META_APP_ID, META_APP_SECRET and META_CONFIG_ID (see SETUP-INSTAGRAM.md).</p>`)}
      </section>

      <form class="card pad" id="shopform">
        <h2>Shop details</h2><p class="muted small" style="margin:4px 0 0">The assistant answers only from what's written here and in Products.</p>
        <div class="form-grid">
          <label>Shop name<input name="__name" value="${esc(s.name)}" required></label>
          ${f("handle", "Instagram handle", { ph: "e.g. yourshop" })}
          ${f("location", "City / area", { ph: "e.g. Gandhipuram, Coimbatore" })}
          ${f("phone", "Shop phone", { ph: "+91 …" })}
          ${f("about", "About the shop", { area: true, full: true, ph: "What you sell, what you're known for" })}
          ${f("address", "Store address", { full: true, ph: "Leave empty if online only" })}
          ${f("staff_hours", "Team hours", { ph: "9 AM – 9 PM", hint: "When a person is around to take over" })}
          <label>Order number prefix<input name="__prefix" value="${esc(s.order_prefix)}" maxlength="8"><span class="hint">Orders look like ${esc(s.order_prefix)}-1001</span></label>
        </div>
        <h2 style="margin-top:22px">Delivery &amp; payment</h2>
        <div class="form-grid">
          ${f("delivery_time", "Delivery time", { ph: "2–3 days in your state, 4–6 days elsewhere" })}
          ${f("delivery_fee", "Delivery fee (₹)", { type: "number" })}
          ${f("free_delivery_above", "Free delivery above (₹)", { type: "number", hint: "0 = never free" })}
          ${f("cod_fee", "COD fee (₹)", { type: "number" })}
          <div class="full"><label>Payment methods</label><div class="checks">
            <label><input type="checkbox" name="pay_upi" ${st.payments.upi ? "checked" : ""}> UPI (paid before shipping)</label>
            <label><input type="checkbox" name="pay_cod" ${st.payments.cod ? "checked" : ""}> Cash on delivery</label></div></div>
          ${f("upi_id", "Your UPI ID", { ph: "shopname@okaxis", hint: "Sent for UPI orders when Razorpay isn't connected" })}
          ${f("returns_policy", "Returns / exchange", { area: true, ph: "Size exchange within 7 days if unused, with tags" })}
        </div>
        <h2 style="margin-top:22px">What the assistant should know</h2>
        <div class="form-grid">
          ${f("offers", "Current offers", { area: true, full: true, ph: "e.g. 3 jerseys for ₹1499 till Sunday" })}
          ${f("bulk_orders", "Bulk / custom orders", { area: true, full: true, ph: "e.g. Team kits from 10 pieces, ₹450–650 per set, 7–10 days. Leave empty if you don't take them.", hint: "If filled in, the assistant collects these enquiries for you" })}
          ${f("faq", "Other answers", { area: true, full: true, rows: 5, ph: "Anything customers often ask: fabric, sizing advice, store timings, how long printing takes…" })}
          ${f("holding_message", "Message when the assistant can't answer", { full: true, ph: "Thanks for your message! Our team will get back to you soon 🙏" })}
          ${f("human_pause_hours", "Stay quiet after a person replies (hours)", { type: "number", hint: "When your team replies in a chat, the assistant waits this long before replying there again" })}
          ${f("debounce_seconds", "Wait for more messages (seconds)", { type: "number", hint: "Customers often send 2–3 messages in a row; the assistant answers them together" })}
        </div>
        <div class="dlg-foot"><button class="btn primary">Save</button></div>
      </form>

      <section class="card pad" id="pay"><h2>Razorpay <span class="muted small" style="font-weight:400">(optional: confirm UPI payments automatically)</span></h2>
        ${razorpayBlock(s)}
      </section>

      <section class="card pad"><h2>Your account</h2>
        <p class="muted small" style="margin:4px 0 0">Signed in as <b>${esc(state.me.user.email)}</b>. Changing the password signs you out on other devices.</p>
        <form id="pwform" class="form-grid">
          <label>Current password<input name="current_password" type="password" required autocomplete="current-password"></label>
          <label>New password<input name="new_password" type="password" required minlength="8" autocomplete="new-password"><span class="hint">At least 8 characters</span></label>
          <div style="align-self:end"><button class="btn primary">Change password</button></div>
        </form>
      </section>

      ${state.me.user.is_admin ? `<section class="card pad"><h2>Admin: password reset link</h2>
        <p class="muted small" style="margin:4px 0 0">For a shop owner who forgot their password. Make a link, check it's really them, and send it on WhatsApp. It works once, for 24 hours.</p>
        <form id="resetlinkform" class="row" style="margin-top:10px">
          <input name="email" type="email" class="grow" placeholder="owner's account email" required>
          <button class="btn primary">Make link</button>
        </form>
        <div class="copy" id="resetlink" hidden style="margin-top:10px"><input readonly><button type="button" class="btn sm">Copy</button></div>
      </section>
      <section class="card" id="invites-card"><div class="pad"><h2>Admin: invite links</h2>
        <p class="muted small" style="margin:4px 0 0">Each link creates one shop account, then stops working. Unused links expire after 14 days. The shop starts on the plan you pick.</p>
        <form id="inviteform" class="row wrap" style="margin-top:10px">
          <input name="shop_name" class="grow" placeholder="Shop name (optional, fills in their form)">
          <select name="plan" id="inviteplan"><option value="founding">Founding</option></select>
          <button class="btn primary">Make invite link</button>
        </form>
        <div id="invitenew" hidden></div></div>
        <div id="invites"><p class="empty">Loading…</p></div>
      </section>
      <section class="card"><div class="pad"><h2>Admin: shops, plans and usage</h2>
        <p class="muted small" style="margin:4px 0 0">Set each shop's plan once they pay. Conversations are counted for this month (India time). Shops get an alert at 80% and 100%.</p></div>
        <div id="adminshops"><p class="empty">Loading…</p></div>
      </section>
      <section class="card"><div class="pad"><h2>Admin: founding-spot applications</h2>
        <p class="muted small" style="margin:4px 0 0">From the form on the website. Message them on WhatsApp and keep the status up to date.</p></div>
        <div id="applications"><p class="empty">Loading…</p></div>
      </section>` : ""}
    </div>`;

  $("#bot").onchange = guard(async (e) => {
    try {
      await api("/shop", { method: "PUT", body: { bot_enabled: e.target.checked } });
      toast(e.target.checked ? "Assistant is on" : "Assistant is off");
    } catch (err) {
      e.target.checked = !e.target.checked;
      throw err;
    }
    render();
  });
  if ($("#ig-on")) $("#ig-on").onclick = guard(async () => (location.href = (await api("/instagram/connect", { method: "POST" })).url));
  if ($("#igidform"))
    $("#igidform").onsubmit = async (e) => {
      e.preventDefault();
      const btn = $("button", e.target);
      btn.disabled = true;
      $("#igid-err").textContent = "";
      try {
        await api("/instagram/account", { method: "POST", body: { ig_user_id: new FormData(e.target).get("ig_user_id") } });
        toast("Instagram connected");
        render();
      } catch (err) {
        $("#igid-err").textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    };
  if ($("#ig-off")) $("#ig-off").onclick = guard(async () => {
    if (!(await confirmDlg("Disconnect Instagram?", "The assistant stops replying until you connect again."))) return;
    await api("/instagram/disconnect", { method: "POST" });
    render();
  });
  bindRazorpay(s);
  $("#shopform").onsubmit = guard(async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const out = {};
    for (const [k, v] of fd) if (!k.startsWith("__") && !k.startsWith("pay_")) out[k] = v;
    out.payments = { upi: fd.get("pay_upi") === "on", cod: fd.get("pay_cod") === "on" };
    if (!out.payments.upi && !out.payments.cod) throw new Error("Pick at least one payment method");
    await api("/shop", { method: "PUT", body: { name: fd.get("__name"), order_prefix: fd.get("__prefix"), settings: out } });
    toast("Saved");
    render();
  });
  $("#pwform").onsubmit = guard(async (e) => {
    e.preventDefault();
    await api("/auth/password", { method: "POST", body: Object.fromEntries(new FormData(e.target)) });
    e.target.reset();
    toast("Password changed");
  });
  if ($("#resetlinkform"))
    $("#resetlinkform").onsubmit = guard(async (e) => {
      e.preventDefault();
      const { url, email } = await api("/admin/reset-link", { method: "POST", body: Object.fromEntries(new FormData(e.target)) });
      const box = $("#resetlink");
      box.hidden = false;
      $("input", box).value = url;
      $("button", box).onclick = () => navigator.clipboard.writeText(url).then(() => toast(`Link for ${email} copied`));
    });
  if ($("#applications")) loadApplications();
  if ($("#invites")) {
    loadInvites();
    $("#inviteform").onsubmit = guard(async (e) => {
      e.preventDefault();
      const { invite } = await api("/admin/invites", { method: "POST", body: Object.fromEntries(new FormData(e.target)) });
      e.target.reset();
      showNewInvite(invite);
      loadInvites();
    });
  }
  if ($("#adminshops")) loadAdminShops();
}

async function loadAdminShops() {
  const box = $("#adminshops");
  let data;
  try {
    data = await api("/admin/shops");
  } catch (err) {
    box.innerHTML = `<p class="empty">${esc(err.message)}</p>`;
    return;
  }
  const { shops, plans } = data;
  if (!shops.length) {
    box.innerHTML = `<p class="empty">No shops yet.</p>`;
    return;
  }
  const n = (v) => Number(v).toLocaleString("en-IN");
  box.innerHTML = `<div class="scroll-x"><table class="table"><thead><tr><th>Shop</th><th>Owner</th><th>Assistant</th><th>Conversations</th><th>Plan</th></tr></thead><tbody>
    ${shops.map((s) => {
      const pct = s.limit ? Math.round((s.used / s.limit) * 100) : null;
      const tone = pct >= 100 ? "needs" : pct >= 80 ? "review" : "";
      return `<tr>
        <td><b>${esc(s.name)}</b>${s.instagram ? `<div class="muted small">@${esc(s.instagram)}</div>` : ""}</td>
        <td class="small">${esc(s.email || "–")}</td>
        <td><span class="pill">${s.bot_enabled ? "On" : "Off"}</span></td>
        <td>${n(s.used)}${s.limit ? ` <span class="muted small">/ ${n(s.limit)}</span> <span class="pill ${tone}">${pct}%</span>` : ""}</td>
        <td><select data-shop="${s.id}"><option value="">Trial / none</option>${plans.map((p) => `<option value="${p.id}"${p.id === s.plan ? " selected" : ""}>${esc(p.label)} (${n(p.limit)})</option>`).join("")}</select></td>
      </tr>`;
    }).join("")}
  </tbody></table></div>`;
  box.querySelectorAll("select[data-shop]").forEach((sel) => {
    sel.onchange = guard(async () => {
      await api(`/admin/shops/${sel.dataset.shop}/plan`, { method: "POST", body: { plan: sel.value || null } });
      toast(sel.value ? `Plan set to ${sel.selectedOptions[0].textContent}` : "Plan cleared");
      loadAdminShops();
    });
  });
}

async function loadApplications() {
  const box = $("#applications");
  let data;
  try {
    data = await api("/admin/applications");
  } catch (err) {
    box.innerHTML = `<p class="empty">${esc(err.message)}</p>`;
    return;
  }
  const { applications: list, statuses } = data;
  if (!list.length) {
    box.innerHTML = `<p class="empty">No applications yet.</p>`;
    return;
  }
  const hello = (a) => encodeURIComponent(`Hi, this is CoGe from Shopkeep. Thanks for applying for a founding spot for ${a.shop_name}! When's a good time for a quick 15-minute demo?`);
  box.innerHTML = `<div class="scroll-x"><table class="table"><thead><tr><th>Shop</th><th>Contact</th><th>Sells</th><th>DMs a day</th><th>Applied</th><th>Status</th><th></th></tr></thead><tbody>
    ${list.map((a) => `<tr>
      <td><b>${esc(a.shop_name)}</b>${a.city ? `<div class="muted small">${esc(a.city)}</div>` : ""}</td>
      <td><a href="https://instagram.com/${encodeURIComponent(a.instagram)}" target="_blank" rel="noopener">@${esc(a.instagram)}</a>
        <div class="small"><a href="https://wa.me/91${esc(a.whatsapp)}?text=${hello(a)}" target="_blank" rel="noopener">WhatsApp ${esc(a.whatsapp)}</a></div></td>
      <td>${esc(a.sells) || `<span class="muted">–</span>`}</td>
      <td>${esc(a.dms_per_day) || `<span class="muted">–</span>`}</td>
      <td class="muted small">${when(a.created_at)}</td>
      <td><select data-app="${a.id}">${statuses.map((st) => `<option${st === a.status ? " selected" : ""}>${st}</option>`).join("")}</select></td>
      <td><button class="btn sm" data-invite="${a.id}">Invite</button></td>
    </tr>`).join("")}
  </tbody></table></div>`;
  box.querySelectorAll("select[data-app]").forEach((sel) => {
    sel.onchange = guard(async () => {
      await api(`/admin/applications/${sel.dataset.app}`, { method: "POST", body: { status: sel.value } });
      toast(`Marked ${sel.value}`);
    });
  });
  box.querySelectorAll("[data-invite]").forEach((b) => {
    b.onclick = guard(async () => {
      const { invite } = await api("/admin/invites", { method: "POST", body: { application_id: b.dataset.invite, plan: "founding" } });
      showNewInvite(invite);
      loadInvites();
      loadApplications();
      $("#invites-card").scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
}

// ── invite links (admin) ──────────────────────────────────────
const inviteMessage = (inv) =>
  `Hi! Here's your Shopkeep invite${inv.shop_name ? ` for ${inv.shop_name}` : ""}:\n${inv.url}\n\nIt works once and is valid for 14 days. After you sign up, the setup walks you through connecting Instagram, adding products and payments. Message me here if you get stuck.\n\nCoGe, Shopkeep`;
const inviteWhatsApp = (inv) => `https://wa.me/${inv.application && inv.application.whatsapp ? "91" + inv.application.whatsapp : ""}?text=${encodeURIComponent(inviteMessage(inv))}`;

function showNewInvite(inv) {
  const box = $("#invitenew");
  box.hidden = false;
  box.innerHTML = `<div class="invite-new">
    <p><b>Invite link${inv.shop_name ? ` for ${esc(inv.shop_name)}` : ""}</b> · ${esc(inv.plan || "no plan")}</p>
    <div class="copy"><input readonly value="${esc(inv.url)}"><button type="button" class="btn sm" id="invcopy">Copy</button></div>
    <div class="row" style="margin-top:8px;gap:8px"><a class="btn primary sm" href="${esc(inviteWhatsApp(inv))}" target="_blank" rel="noopener">Send on WhatsApp${inv.application && inv.application.whatsapp ? ` to ${esc(inv.application.whatsapp)}` : ""}</a><button type="button" class="btn sm" id="invcopymsg">Copy message</button></div>
  </div>`;
  $("#invcopy").onclick = () => navigator.clipboard.writeText(inv.url).then(() => toast("Link copied"));
  $("#invcopymsg").onclick = () => navigator.clipboard.writeText(inviteMessage(inv)).then(() => toast("Message copied"));
}

async function loadInvites() {
  const box = $("#invites");
  let data;
  try {
    data = await api("/admin/invites");
  } catch (err) {
    box.innerHTML = `<p class="empty">${esc(err.message)}</p>`;
    return;
  }
  const sel = $("#inviteplan");
  if (sel && sel.options.length < 2) sel.innerHTML = data.plans.map((p) => `<option value="${p.id}">${esc(p.label)}</option>`).join("") + `<option value="">No plan (trial)</option>`;
  const list = data.invites;
  if (!list.length) {
    box.innerHTML = `<p class="empty">No invite links yet.</p>`;
    return;
  }
  const status = (i) =>
    i.status === "used" ? `<span class="pill on">Used</span><div class="muted small">${esc(i.used_by_email || "")} · ${when(i.used_at)}</div>`
    : i.status === "expired" ? `<span class="pill">Expired</span>`
    : `<span class="pill needs">Open</span><div class="muted small">until ${new Date(i.expires_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</div>`;
  box.innerHTML = `<div class="scroll-x"><table class="table"><thead><tr><th>Shop</th><th>Plan</th><th>Made</th><th>Status</th><th></th></tr></thead><tbody>
    ${list.map((i) => `<tr>
      <td><b>${esc(i.shop_name) || `<span class="muted">–</span>`}</b>${i.application ? `<div class="muted small">@${esc(i.application.instagram)}</div>` : ""}</td>
      <td>${esc(i.plan || "trial")}</td>
      <td class="muted small">${when(i.created_at)}</td>
      <td>${status(i)}</td>
      <td class="nowrap">${i.status === "open" ? `<button class="btn sm" data-show="${i.id}">Link</button> <button class="btn danger sm" data-revoke="${i.id}">Cancel</button>` : ""}</td>
    </tr>`).join("")}
  </tbody></table></div>`;
  box.querySelectorAll("[data-show]").forEach((b) => (b.onclick = () => {
    showNewInvite(list.find((i) => i.id === b.dataset.show));
    $("#invites-card").scrollIntoView({ behavior: "smooth", block: "start" });
  }));
  box.querySelectorAll("[data-revoke]").forEach((b) => (b.onclick = guard(async () => {
    if (!(await confirmDlg("Cancel this invite link?", "Nobody will be able to sign up with it."))) return;
    await api(`/admin/invites/${b.dataset.revoke}`, { method: "DELETE" });
    toast("Invite cancelled");
    loadInvites();
  })));
}


// ── Setup wizard ──────────────────────────────────────────────
// One question at a time for new shops: Instagram → products → shop basics →
// payments → test and go live. Every step can be skipped and revisited.
const SETUP_STEPS = [
  { id: "instagram", label: "Instagram" },
  { id: "products", label: "Products" },
  { id: "shop", label: "Your shop" },
  { id: "payments", label: "Payments" },
  { id: "golive", label: "Go live" },
];
function setupDone(s, productCount) {
  const st = s.settings;
  return {
    instagram: s.instagram.connected,
    products: productCount > 0,
    shop: !!(st.delivery_time && (st.address || st.about || st.location)),
    payments: !!s.payments || !!st.upi_id || !!(st.payments && st.payments.cod && !st.payments.upi),
    golive: s.bot_enabled,
  };
}

async function setup() {
  state.me = await api("/me");
  paintShell();
  const s = state.me.shop;
  const st = s.settings;
  const { products: list } = await api("/products");
  const done = setupDone(s, list.length);
  const q = new URLSearchParams(location.hash.split("?")[1] || "");
  let step = SETUP_STEPS.findIndex((x) => x.id === state.param);
  if (step < 0) step = Math.max(0, SETUP_STEPS.findIndex((x) => !done[x.id]));
  const cur = SETUP_STEPS[step];
  if (q.get("ig")) {
    if (q.get("ig") === "connected") toast("Instagram connected");
    if (q.get("ig") === "cancelled") toast("Instagram connection cancelled");
    history.replaceState(null, "", `#setup/${cur.id}`);
  }
  const igError = q.get("ig") === "error" ? q.get("reason") || "Couldn't connect" : null;
  const go = (i) => (location.hash = i >= SETUP_STEPS.length ? "#home" : `#setup/${SETUP_STEPS[i].id}`);
  const n = (v) => esc(v ?? "");

  let body = "";
  let next = "Next";
  if (cur.id === "instagram") {
    body = `<h2>Connect your Instagram</h2>
      <p class="muted">Shopkeep replies to DMs on your shop's Instagram. It uses Meta's official login: we never see your password, and you can disconnect anytime.</p>
      ${s.instagram.connected
        ? `<p class="wz-ok">✓ Connected as <b>@${n(s.instagram.username)}</b></p>`
        : s.instagram.needs_account_id
          ? `<p class="banner">Almost done: Meta needs to know which Instagram account to use. <a href="#settings">Finish this in Settings</a>.</p>`
          : `${igError ? `<p class="banner">Couldn't connect: ${n(igError)}</p>` : ""}
             <ol class="how">
               <li>Your Instagram must be a <b>Business</b> or <b>Creator</b> account.</li>
               <li>In the Instagram app: Settings → Messages and story replies → Message controls → Connected tools → turn on <b>Allow access to messages</b>.</li>
               <li>Click the button and pick your shop's Instagram account.</li>
             </ol>
             ${state.me.instagram_available ? `<button class="btn primary" id="wz-ig">Connect Instagram</button>` : `<p class="muted small">Instagram isn't set up on this server yet.</p>`}`}`;
  } else if (cur.id === "products") {
    body = `<h2>Add your products</h2>
      <p class="muted">The assistant only quotes prices and sizes you add here. The fastest way is a sheet: one row per product.</p>
      <div class="row wz-actions"><button class="btn primary" id="wz-import">Import from a sheet</button><button class="btn" id="wz-add">Add one product</button></div>
      ${list.length
        ? `<p class="wz-ok">✓ ${list.length} product${list.length > 1 ? "s" : ""} added</p>
           <ul class="wz-list">${list.slice(0, 6).map((p) => `<li>${esc(p.name)}</li>`).join("")}${list.length > 6 ? `<li class="muted">and ${list.length - 6} more</li>` : ""}</ul>`
        : `<p class="muted small">Tip: in the import window you can download a sample sheet, fill it in Google Sheets or Excel, and upload it.</p>`}`;
  } else if (cur.id === "shop") {
    next = "Save and continue";
    body = `<h2>About your shop</h2>
      <p class="muted">A few answers customers ask about all the time. You can add more later in Settings.</p>
      <form id="wz-form" class="form-grid">
        <label>Shop name<input name="__name" value="${n(s.name)}" required></label>
        <label>City / area<input name="location" value="${n(st.location)}" placeholder="e.g. Andheri West, Mumbai"></label>
        <label class="full">What do you sell?<input name="about" value="${n(st.about)}" placeholder="e.g. Football jerseys, boots and team kits"></label>
        <label class="full">How long does delivery take?<input name="delivery_time" value="${n(st.delivery_time)}" required placeholder="e.g. 2–3 days in your state, 4–6 days elsewhere"></label>
        <label>Delivery fee (₹)<input name="delivery_fee" type="number" min="0" value="${n(st.delivery_fee)}"></label>
        <label>Free delivery above (₹)<input name="free_delivery_above" type="number" min="0" value="${n(st.free_delivery_above)}"><span class="hint">0 = never free</span></label>
        <label class="full">Returns or exchange<input name="returns_policy" value="${n(st.returns_policy)}" placeholder="e.g. Size exchange within 7 days if unused, with tags"></label>
      </form>`;
  } else if (cur.id === "payments") {
    next = "Save and continue";
    body = `<h2>How should customers pay?</h2>
      <p class="muted">The money always goes straight to you. Shopkeep takes no commission.</p>
      <form id="wz-form" class="form-grid">
        <label class="full">Your UPI ID<input name="upi_id" value="${n(st.upi_id)}" placeholder="e.g. yourshop@okaxis" autocomplete="off"><span class="hint">The assistant sends this for UPI orders. You check your bank app and confirm the payment.</span></label>
        <label class="full wz-check"><input type="checkbox" name="cod" ${st.payments && st.payments.cod ? "checked" : ""}> Also take cash on delivery</label>
        <label>COD fee (₹)<input name="cod_fee" type="number" min="0" value="${n(st.cod_fee)}"><span class="hint">0 if you don't charge extra</span></label>
      </form>
      <details class="wz-more" ${s.payments ? "open" : ""}><summary>Confirm UPI payments automatically with Razorpay <span class="muted">(optional)</span></summary>
        ${razorpayBlock(s)}
      </details>`;
  } else {
    next = "Finish";
    const items = [
      [done.instagram, "Instagram connected", "instagram"],
      [done.products, `${list.length} product${list.length === 1 ? "" : "s"} added`, "products"],
      [done.shop, "Shop details filled in", "shop"],
      [done.payments, "Payments set up", "payments"],
    ];
    const canGoLive = s.instagram.connected && state.me.ai;
    body = `<h2>Test it, then go live</h2>
      <ul class="wz-check-list">${items.map(([ok, label, id]) => `<li class="${ok ? "ok" : ""}"><span class="tick">${ok ? "✓" : ""}</span><span class="grow">${esc(label)}</span>${ok ? "" : `<a class="btn sm" href="#setup/${id}">Finish</a>`}</li>`).join("")}</ul>
      <p class="muted">Ask the assistant a few questions the way your customers do, and check the answers.</p>
      <div class="row wz-actions"><a class="btn" href="#test">Open the test chat</a></div>
      <div class="row wz-live"><div class="grow"><b>Turn on the assistant</b><p class="muted small">${s.bot_enabled ? "It's replying to your Instagram DMs." : canGoLive ? "It starts replying to new Instagram DMs right away. You can turn it off anytime in Settings." : "Connect Instagram first."}</p></div>
        <label class="switch"><input type="checkbox" id="wz-bot" ${s.bot_enabled ? "checked" : ""} ${canGoLive || s.bot_enabled ? "" : "disabled"}><span></span></label></div>`;
  }

  view.innerHTML = `
    <div class="page-head"><h1 class="grow">Set up Shopkeep</h1><a class="btn sm" href="#home">Do this later</a></div>
    <ol class="wz-steps">${SETUP_STEPS.map((x, i) => `<li class="${i === step ? "on" : ""} ${done[x.id] ? "done" : ""}"><a href="#setup/${x.id}"><span class="dot">${done[x.id] ? "✓" : i + 1}</span><span class="lbl">${x.label}</span></a></li>`).join("")}</ol>
    <section class="card pad wz">
      <p class="wz-count">Step ${step + 1} of ${SETUP_STEPS.length}</p>
      ${body}
      <div class="wz-foot">
        ${step > 0 ? `<button class="btn" id="wz-back">Back</button>` : ""}
        <span class="grow"></span>
        ${step < SETUP_STEPS.length - 1 && !done[cur.id] ? `<button class="link" id="wz-skip">Skip for now</button>` : ""}
        <button class="btn primary" id="wz-next">${next}</button>
      </div>
    </section>`;

  if ($("#wz-back")) $("#wz-back").onclick = () => go(step - 1);
  if ($("#wz-skip")) $("#wz-skip").onclick = () => go(step + 1);
  if ($("#wz-ig")) $("#wz-ig").onclick = guard(async () => (location.href = (await api("/instagram/connect", { method: "POST", body: { return_to: "setup" } })).url));
  if ($("#wz-import")) $("#wz-import").onclick = () => importDialog(list);
  if ($("#wz-add")) $("#wz-add").onclick = () => productDialog(null);
  if ($("#rzpform")) bindRazorpay(s);
  if ($("#wz-bot"))
    $("#wz-bot").onchange = guard(async (e) => {
      try {
        await api("/shop", { method: "PUT", body: { bot_enabled: e.target.checked } });
        toast(e.target.checked ? "Assistant is on 🎉" : "Assistant is off");
      } catch (err) {
        e.target.checked = !e.target.checked;
        throw err;
      }
      render();
    });
  $("#wz-next").onclick = guard(async () => {
    const form = $("#wz-form");
    if (form) {
      if (!form.reportValidity()) return;
      const fd = new FormData(form);
      if (cur.id === "shop") {
        const out = {};
        for (const [k, v] of fd) if (!k.startsWith("__")) out[k] = v;
        await api("/shop", { method: "PUT", body: { name: fd.get("__name"), settings: out } });
      } else {
        const upi = String(fd.get("upi_id") || "").trim();
        const cod = fd.get("cod") === "on";
        if (upi && !/^[\w.-]{2,}@[a-zA-Z][\w.-]*$/.test(upi)) throw new Error("A UPI ID looks like name@bank, for example yourshop@okaxis");
        if (!upi && !cod && !s.payments) throw new Error("Add your UPI ID, or tick cash on delivery");
        await api("/shop", { method: "PUT", body: { settings: { upi_id: upi, cod_fee: fd.get("cod_fee"), payments: { upi: !!upi || !!s.payments, cod } } } });
      }
      toast("Saved");
    }
    go(step + 1);
  });
}

// Razorpay card: used in the wizard and in Settings.
function razorpayBlock(s) {
  const copy = (id, value) => `<div class="copy"><input readonly value="${esc(value)}"><button type="button" class="btn sm" data-copy="${id}">Copy</button></div>`;
  return `<div class="rzp">
    ${s.payments ? `<div class="row" style="margin:10px 0"><span class="pill on">Connected</span><span class="grow mono">${esc(s.payments.key_id)}</span>${s.payments.test_mode ? `<span class="pill needs">Test keys</span>` : ""}<button type="button" class="btn danger sm" id="rzp-off">Remove</button></div>` : ""}
    <p class="muted small">With Razorpay, the assistant sends a payment link instead of your UPI ID. When the customer pays, the order confirms itself. You need your own Razorpay account (free to open).</p>
    <ol class="how small">
      <li>In Razorpay, open <b>Account &amp; Settings → Webhooks → Add new webhook</b>. Paste this URL:${copy("hook", s.urls.razorpay_webhook)}
        and this secret:${copy("secret", s.urls.razorpay_webhook_secret)}
        Under events, tick <b>payment_link.paid</b>, then save.</li>
      <li>Open <b>Account &amp; Settings → API Keys → Generate key</b>. Copy the <b>Key ID</b> and <b>Key secret</b> into the boxes below.</li>
    </ol>
    <form id="rzpform" class="form-grid">
      <label>Key ID<input name="key_id" placeholder="rzp_live_…" required value="${esc(s.payments?.key_id || "")}" autocomplete="off"></label>
      <label>Key secret<input name="key_secret" type="password" required autocomplete="off"></label>
      <div class="full"><button class="btn primary">${s.payments ? "Check and update" : "Check and connect"}</button></div>
    </form>
  </div>`;
}
function bindRazorpay(s) {
  $$("[data-copy]").forEach((b) => (b.onclick = () => navigator.clipboard.writeText(b.dataset.copy === "hook" ? s.urls.razorpay_webhook : s.urls.razorpay_webhook_secret).then(() => toast("Copied"))));
  if ($("#rzp-off"))
    $("#rzp-off").onclick = guard(async () => {
      if (!(await confirmDlg("Remove Razorpay?", "UPI orders will use your UPI ID instead, and you confirm payments by hand."))) return;
      await api("/payments/razorpay", { method: "DELETE" });
      render();
    });
  $("#rzpform").onsubmit = guard(async (e) => {
    e.preventDefault();
    const btn = $("button", e.target);
    btn.disabled = true;
    btn.textContent = "Checking…";
    try {
      await api("/payments/razorpay", { method: "PUT", body: Object.fromEntries(new FormData(e.target)) });
      toast("Razorpay connected ✓");
      render();
    } finally {
      btn.disabled = false;
    }
  });
}

// ── small dialogs ─────────────────────────────────────────────
function confirmDlg(title, text) {
  return new Promise((resolve) => {
    const d = $("#dialog");
    d.innerHTML = `<div class="dlg"><h2>${esc(title)}</h2><p class="muted">${esc(text)}</p><div class="dlg-foot"><button class="btn" id="no">Back</button><button class="btn primary" id="yes">Yes</button></div></div>`;
    $("#no", d).onclick = () => (d.close(), resolve(false));
    $("#yes", d).onclick = () => (d.close(), resolve(true));
    d.onclose = () => resolve(false);
    d.showModal();
  });
}
function ask(title, text, placeholder) {
  return new Promise((resolve) => {
    const d = $("#dialog");
    d.innerHTML = `<form class="dlg" id="askf"><h2>${esc(title)}</h2><p class="muted">${esc(text)}</p><input id="askv" style="width:100%" placeholder="${esc(placeholder)}"><div class="dlg-foot"><button type="button" class="btn" id="no">Back</button><button class="btn primary">Done</button></div></form>`;
    let done = false;
    $("#no", d).onclick = () => d.close();
    $("#askf", d).onsubmit = (e) => {
      e.preventDefault();
      done = true;
      const v = $("#askv", d).value.trim();
      d.close();
      resolve(v);
    };
    d.onclose = () => !done && resolve(null);
    d.showModal();
    $("#askv", d).focus();
  });
}

const SCREENS = { home, inbox, orders, products, leads, test, settings, setup };
start();
