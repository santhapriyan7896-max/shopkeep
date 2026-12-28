// Shopkeep admin panel. Plain JS, no build step.
// Screens: Today, Leads, Shops, Payments, Tools (hash routes).
// Everything typed by shops or applicants is escaped before it touches the page.

import { parseTable } from "/app/sheet.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const n = (v) => Number(v || 0).toLocaleString("en-IN");
const rupees = (v) => "₹" + n(v);
const plural = (k, word) => `${n(k)} ${word}${k === 1 ? "" : "s"}`;
const view = $("#view");
const S = { me: null, shops: [], plans: [], leads: [], statuses: [], payments: [], webhook: null, today: "", leadFilter: "all", leadQuery: "" };

async function api(path, { method = "GET", body } = {}) {
  const r = await fetch("/api/v1" + path, {
    method,
    headers: method !== "GET" ? { "Content-Type": "application/json" } : {},
    body: method !== "GET" ? JSON.stringify(body || {}) : undefined,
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
  toast.timer = setTimeout(() => (t.hidden = true), 3600);
}
// Runs an async handler, shows errors as a toast, and spins the button that started it.
const guard = (fn) => async (e) => {
  const btn = e && (e.submitter || (e.currentTarget instanceof HTMLButtonElement ? e.currentTarget : null));
  if (btn) btn.classList.add("busy");
  try {
    await fn(e);
  } catch (err) {
    if (err.message !== "Please sign in") toast(err.message, true);
  } finally {
    if (btn) btn.classList.remove("busy");
  }
};
const copy = (text, what) => navigator.clipboard.writeText(text).then(() => toast(`${what} copied`), () => toast("Couldn't copy. Select the text and copy it.", true));
const wa = (phone, text = "") => `https://wa.me/${phone ? "91" + phone : ""}${text ? "?text=" + encodeURIComponent(text) : ""}`;
const link = (href, text, cls = "") => `<a class="${cls}" href="${esc(href)}" target="_blank" rel="noopener">${text}</a>`;
const ig = (h) => link(`https://instagram.com/${encodeURIComponent(h)}`, `@${esc(h)}`);

// Dates from the server are 'YYYY-MM-DD' in India time.
const day = (ymd) => (ymd ? new Date(ymd + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC", ...(ymd.slice(0, 4) !== S.today.slice(0, 4) ? { year: "numeric" } : {}) }) : "–");
const days = (ymd) => Math.round((Date.parse(ymd) - Date.parse(S.today)) / 86400_000); // from today
const inDays = (ymd) => ((d) => (d === 0 ? "today" : d === 1 ? "tomorrow" : d === -1 ? "yesterday" : d > 0 ? `in ${d} days` : `${-d} days ago`))(days(ymd));
const when = (d) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function openDialog(html, wire) {
  const d = $("#dialog");
  d.onclose = null;
  d.innerHTML = html;
  $$("[data-close]", d).forEach((b) => (b.onclick = () => d.close()));
  if (wire) wire(d);
  if (!d.open) d.showModal();
  return d;
}
const confirmDlg = (title, text, yes) =>
  new Promise((resolve) => {
    const d = openDialog(`<div class="dlg"><h2>${esc(title)}</h2><p class="muted">${esc(text)}</p><div class="dlg-foot"><button class="btn" data-close>Back</button><button class="btn primary" id="yes">${esc(yes)}</button></div></div>`);
    d.onclose = () => resolve(false);
    $("#yes", d).onclick = () => (resolve(true), d.close());
  });

// ── sign in ───────────────────────────────────────────────────
function showAuth(message = "") {
  $("#shell").hidden = true;
  $("#auth").hidden = false;
  $("#auth-error").textContent = message;
}
$("#auth-form").onsubmit = guard(async (e) => {
  e.preventDefault();
  $("#auth-error").textContent = "";
  try {
    await api("/auth/login", { method: "POST", body: Object.fromEntries(new FormData(e.target)) });
  } catch (err) {
    $("#auth-error").textContent = err.message;
    return;
  }
  e.target.reset();
  await start();
});
const signOut = guard(async () => {
  await api("/auth/logout", { method: "POST" });
  showAuth();
});
$("#logout").onclick = signOut;

async function start() {
  try {
    const me = await api("/me");
    if (!me.user.is_admin) return showAuth("This account isn't a Shopkeep admin.");
    S.me = me;
    $("#who").textContent = me.user.email;
    $("#auth").hidden = true;
    $("#shell").hidden = false;
    await route();
  } catch (err) {
    if (err.message !== "Please sign in") showAuth(err.message);
  } finally {
    $("#boot").classList.add("done");
  }
}

// ── data & routing ────────────────────────────────────────────
async function load() {
  const [s, a, p] = await Promise.all([api("/admin/shops"), api("/admin/applications"), api("/admin/payments")]);
  Object.assign(S, { shops: s.shops, plans: s.plans, today: s.today, leads: a.applications, statuses: a.statuses, payments: p.payments, webhook: p.webhook });
  const k = todos().length;
  $("#b-today").hidden = !k;
  $("#b-today").textContent = k;
}
const SCREENS = { today: todayScreen, leads: leadsScreen, shops: shopsScreen, payments: paymentsScreen, tools: toolsScreen };
const current = () => (SCREENS[location.hash.slice(1)] ? location.hash.slice(1) : "today");
async function route() {
  const id = current();
  $$(".nav a").forEach((a) => a.classList.toggle("on", a.dataset.view === id));
  document.body.classList.add("loading");
  try {
    await load();
    if (current() === id) SCREENS[id]();
  } catch (err) {
    if (err.message !== "Please sign in") view.innerHTML = `<section class="card"><p class="empty">${esc(err.message)}</p></section>`;
  } finally {
    document.body.classList.remove("loading");
  }
}
addEventListener("hashchange", () => (scrollTo(0, 0), route()));
const head = (title, sub, right = "") => `<div class="page-head"><div class="grow"><h1>${title}</h1><p class="page-sub">${sub}</p></div>${right}</div>`;

// ── billing words ─────────────────────────────────────────────
const STATUS = {
  free: ["Not billed", ""],
  trial: ["Trial", "blue"],
  active: ["Paid", "on"],
  due: ["Payment due", "needs"],
  stopped: ["Stopped: unpaid", "red"],
  paused: ["Paused by you", "red"],
};
const statusPill = (b) => `<span class="pill ${STATUS[b.status][1]}">${STATUS[b.status][0]}</span>`;
const dueLine = (b) =>
  !b.due_on ? "No payment date set"
  : b.status === "trial" ? `First payment ${day(b.due_on)} (${inDays(b.due_on)})`
  : b.status === "due" ? `Was due ${day(b.due_on)}, stops ${day(b.stops_on)} (${inDays(b.stops_on)})`
  : b.status === "stopped" ? `Was due ${day(b.due_on)}, stopped ${day(b.stops_on)}`
  : `Next payment ${day(b.due_on)}`;
const autopay = (s) => (s.subscription_id ? `AutoPay${s.subscription_status ? `: ${s.subscription_status}` : " linked"}` : "");
function payMessage(s) {
  const b = s.billing;
  const price = b.price ? ` of ${rupees(b.price)}` : "";
  if (b.status === "trial") return `Hi! Your Shopkeep free trial for ${s.name} ends on ${day(b.due_on)}. To keep the assistant replying, the first payment${price} is due that day. Shall I send you the payment link?`;
  if (b.status === "stopped") return `Hi! The Shopkeep payment${price} for ${s.name} was due on ${day(b.due_on)} and hasn't reached us, so the assistant has stopped replying. Your chats, orders and products are safe, and it starts again as soon as you pay. Shall I send you the payment link?`;
  return `Hi! The Shopkeep payment${price} for ${s.name} was due on ${day(b.due_on)}. The assistant stops replying on ${day(b.stops_on)} if it's still unpaid. Shall I send you the payment link?`;
}

// ── Today ─────────────────────────────────────────────────────
function todos() {
  const list = [];
  const shop = (s, title, tone) => list.push({ title, text: `${dueLine(s.billing)}${autopay(s) ? ` · ${autopay(s)}` : ""}`, tone, actions: `${link(wa(s.whatsapp, payMessage(s)), "WhatsApp", "btn sm")}<button class="btn sm primary" data-pay="${s.id}">Record payment</button>` });
  for (const s of S.shops.filter((x) => x.billing.status === "stopped")) shop(s, `<b>${esc(s.name)}</b> has stopped: unpaid`, "red");
  for (const s of S.shops.filter((x) => x.billing.status === "due")) shop(s, `<b>${esc(s.name)}</b> hasn't paid`, "needs");
  for (const p of S.payments.filter((x) => !x.shop_id && x.subscription_id))
    list.push({ title: `<b>${rupees(p.amount)}</b> from Razorpay isn't linked to a shop`, text: esc([p.note, p.subscription_id, day(p.paid_on)].filter(Boolean).join(" · ")), tone: "needs", actions: `<button class="btn sm primary" data-assign="${p.id}">Choose shop</button>` });
  for (const s of S.shops.filter((x) => x.billing.status === "trial" && days(x.billing.due_on) <= 3)) shop(s, `<b>${esc(s.name)}</b>'s trial is ending`, "blue");
  const lead = (a, title, text) => list.push({ title, text, tone: "", actions: `${a.whatsapp ? link(wa(a.whatsapp), "WhatsApp", "btn sm") : link(`https://ig.me/m/${encodeURIComponent(a.instagram)}`, "Instagram DM", "btn sm")}<button class="btn sm" data-lead="${a.id}">Open</button>` });
  for (const a of S.leads.filter((x) => x.next_on && x.next_on <= S.today)) lead(a, `Follow up with <b>${esc(a.shop_name)}</b>`, `${a.next_on < S.today ? `<span class="late">Since ${day(a.next_on)}</span>` : "Today"} · ${esc(a.status)}${a.notes ? ` · ${esc(a.notes.slice(0, 120))}` : ""}`);
  for (const a of S.leads.filter((x) => x.source === "website" && x.status === "new" && !x.next_on)) lead(a, `<b>${esc(a.shop_name)}</b> applied on the website`, esc([`@${a.instagram}`, a.sells, a.city, a.dms_per_day && `${a.dms_per_day} DMs a day`].filter(Boolean).join(" · ")));
  return list;
}
function todayScreen() {
  const month = S.today.slice(0, 7);
  const received = S.payments.filter((p) => p.paid_on.startsWith(month));
  const paying = S.shops.filter((s) => s.billing.due_on && !s.billing.trial && ["active", "due"].includes(s.billing.status));
  const trials = S.shops.filter((s) => s.billing.status === "trial");
  const open = S.leads.filter((a) => !["paying", "not a fit"].includes(a.status));
  const list = todos();
  view.innerHTML = `${head("Today", new Date(S.today + "T00:00:00Z").toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }))}
    <div class="stats">
      <a class="stat" href="#payments"><span>Received this month</span><b>${rupees(received.reduce((t, p) => t + p.amount, 0))}</b><small>${plural(received.length, "payment")}</small></a>
      <a class="stat" href="#shops"><span>Monthly income</span><b>${rupees(paying.reduce((t, s) => t + (s.billing.price || 0), 0))}</b><small>${plural(paying.length, "paying shop")}</small></a>
      <a class="stat" href="#shops"><span>On trial</span><b>${n(trials.length)}</b><small>${n(S.shops.length)} shops in all</small></a>
      <a class="stat" href="#leads"><span>Open leads</span><b>${n(open.length)}</b><small>${n(S.leads.filter((a) => a.status === "new").length)} not contacted</small></a>
    </div>
    <section class="card sec"><header><h2>To do</h2>${list.length ? `<span class="pill needs">${list.length}</span>` : ""}</header>
      ${list.length ? `<ul class="todo">${list.map((t) => `<li><div class="what">${t.title}<p>${t.text}</p></div>${t.actions}</li>`).join("")}</ul>` : `<p class="empty">Nothing needs you right now. Payments, trials ending and follow-ups show up here.</p>`}
    </section>`;
  wireRows();
}
function wireRows(root = view) {
  $$("[data-pay]", root).forEach((b) => (b.onclick = () => payDialog(S.shops.find((s) => s.id === b.dataset.pay))));
  $$("[data-assign]", root).forEach((b) => (b.onclick = () => assignDialog(S.payments.find((p) => p.id === b.dataset.assign))));
  $$("[data-lead]", root).forEach((b) => (b.onclick = () => leadDialog(S.leads.find((a) => a.id === b.dataset.lead))));
  $$("[data-shop]", root).forEach((b) => (b.onclick = () => shopDialog(S.shops.find((s) => s.id === b.dataset.shop))));
}

// ── Leads ─────────────────────────────────────────────────────
function leadsScreen() {
  const count = (st) => S.leads.filter((a) => a.status === st).length;
  view.innerHTML = `${head("Leads", "Shops you're talking to, from your list and the website form.", `<button class="btn" id="lead-import">Import a sheet</button><button class="btn primary" id="lead-add">Add lead</button>`)}
    <div class="filters"><input type="search" id="lead-q" placeholder="Search name, handle, city…" value="${esc(S.leadQuery)}">
      <div class="chips">${["all", ...S.statuses].map((st) => `<button data-st="${esc(st)}" class="${st === S.leadFilter ? "on" : ""}">${st === "all" ? "All" : esc(st[0].toUpperCase() + st.slice(1))}<i>${st === "all" ? S.leads.length : count(st)}</i></button>`).join("")}</div></div>
    <section class="card" id="lead-list"></section>`;
  $("#lead-add").onclick = () => leadDialog(null);
  $("#lead-import").onclick = importDialog;
  $("#lead-q").oninput = (e) => ((S.leadQuery = e.target.value), leadRows());
  $$("[data-st]").forEach((b) => (b.onclick = () => {
    S.leadFilter = b.dataset.st;
    $$("[data-st]").forEach((x) => x.classList.toggle("on", x === b));
    leadRows();
  }));
  leadRows();
}
function leadRows() {
  const q = S.leadQuery.trim().toLowerCase();
  const list = S.leads.filter((a) => (S.leadFilter === "all" || a.status === S.leadFilter) && (!q || [a.shop_name, a.instagram, a.city, a.sells, a.notes, a.whatsapp].join(" ").toLowerCase().includes(q)));
  const box = $("#lead-list");
  if (!list.length) {
    box.innerHTML = `<p class="empty">${S.leads.length ? "No leads match." : "No leads yet. Import your lead sheet or add one."}</p>`;
    return;
  }
  box.innerHTML = `<div class="scroll-x"><table class="table"><thead><tr><th>Shop</th><th>Contact</th><th>Stage</th><th>Follow up</th><th>Notes</th><th></th></tr></thead><tbody>
    ${list.map((a) => `<tr>
      <td><b>${esc(a.shop_name)}</b><div class="muted small">${esc([a.sells, a.city].filter(Boolean).join(" · "))}</div></td>
      <td>${ig(a.instagram)}<div class="small">${a.whatsapp ? link(wa(a.whatsapp), `WhatsApp ${esc(a.whatsapp)}`) : `<span class="muted">No number yet</span>`}</div></td>
      <td><select data-stage="${a.id}" aria-label="Stage">${S.statuses.map((st) => `<option${st === a.status ? " selected" : ""}>${esc(st)}</option>`).join("")}</select></td>
      <td class="nowrap">${a.next_on ? `<span class="${a.next_on < S.today ? "late" : ""}">${day(a.next_on)}</span>` : `<span class="muted">–</span>`}</td>
      <td><div class="notes-cell">${esc(a.notes)}</div></td>
      <td><button class="btn sm" data-lead="${a.id}">Open</button></td>
    </tr>`).join("")}</tbody></table></div>`;
  $$("[data-stage]", box).forEach((sel) => (sel.onchange = guard(async () => {
    await api(`/admin/applications/${sel.dataset.stage}`, { method: "POST", body: { status: sel.value } });
    toast(`Moved to ${sel.value}`);
    await load();
    leadsScreen();
  })));
  wireRows(box);
}
function leadDialog(a) {
  const v = a || { status: "new" };
  openDialog(`<form class="dlg" id="leadf"><h2>${a ? esc(a.shop_name) : "Add lead"}</h2>
    ${a ? `<p class="muted small">${a.source === "website" ? "Applied on the website" : "Added by you"} ${when(a.created_at)}${a.dms_per_day ? ` · ${esc(a.dms_per_day)} DMs a day` : ""}</p>
    <div class="row wrap">${link(`https://ig.me/m/${encodeURIComponent(a.instagram)}`, "Instagram DM", "btn sm")}${a.whatsapp ? link(wa(a.whatsapp), "WhatsApp", "btn sm") : ""}<button type="button" class="btn sm" id="lead-invite">Make invite link</button></div>` : ""}
    <div class="form-grid">
      <label>Shop name<input name="shop_name" required maxlength="80" value="${esc(v.shop_name)}"></label>
      <label>Instagram<input name="instagram" required placeholder="@yourshop" value="${esc(v.instagram)}"></label>
      <label>WhatsApp<input name="whatsapp" inputmode="tel" placeholder="10 digits" value="${esc(v.whatsapp)}"></label>
      <label>City<input name="city" value="${esc(v.city)}"></label>
      <label>Sells<input name="sells" value="${esc(v.sells)}"></label>
      <label>Stage<select name="status">${S.statuses.map((st) => `<option${st === v.status ? " selected" : ""}>${esc(st)}</option>`).join("")}</select></label>
      <label>Follow up on<input type="date" name="next_on" value="${esc(v.next_on)}"></label>
      <label class="full">Notes<textarea name="notes" rows="5" placeholder="What they said, what to do next">${esc(v.notes)}</textarea></label>
    </div>
    <div class="dlg-foot">${a ? `<button type="button" class="btn danger" id="lead-del">Delete</button>` : ""}<span class="grow"></span><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div></form>`, (d) => {
    $("#leadf", d).onsubmit = guard(async (e) => {
      e.preventDefault();
      await api(`/admin/applications${a ? `/${a.id}` : ""}`, { method: "POST", body: Object.fromEntries(new FormData(e.target)) });
      d.close();
      toast(a ? "Saved" : "Lead added");
      route();
    });
    if (!a) return;
    $("#lead-invite", d).onclick = guard(async () => {
      const { invite } = await api("/admin/invites", { method: "POST", body: { application_id: a.id, plan: "founding" } });
      inviteDialog(invite);
      route();
    });
    $("#lead-del", d).onclick = async () => {
      if (!(await confirmDlg(`Delete ${a.shop_name}?`, "The lead and its notes are removed for good.", "Delete"))) return;
      guard(async () => {
        await api(`/admin/applications/${a.id}`, { method: "DELETE" });
        toast("Lead deleted");
        route();
      })();
    };
  });
}

// A sheet of leads (CSV, or cells copied from Google Sheets) → leads.
const LEAD_COLS = {
  shop_name: ["shop name", "shop", "name", "business"],
  instagram: ["instagram", "handle", "instagram handle", "ig"],
  whatsapp: ["whatsapp / phone", "whatsapp", "phone", "mobile", "number"],
  city: ["city", "location", "place"],
  sells: ["sells", "category", "products"],
  status: ["status", "stage"],
  notes: ["notes", "note"],
  next_step: ["next step"],
  next_on: ["next step date", "follow up", "follow up on"],
  followers: ["followers"],
};
function rowsToLeads(rows) {
  const heads = (rows[0] || []).map((h) => h.toLowerCase().replace(/\s+/g, " ").trim());
  const col = Object.fromEntries(Object.entries(LEAD_COLS).map(([k, names]) => [k, heads.findIndex((h) => names.includes(h))]));
  if (col.shop_name < 0 || col.instagram < 0) throw new Error("The sheet needs a “Shop name” and an “Instagram” column.");
  return rows.slice(1).map((r) => {
    const get = (k) => (col[k] < 0 ? "" : r[col[k]] || "");
    const status = get("status").toLowerCase();
    return {
      shop_name: get("shop_name"), instagram: get("instagram"), whatsapp: get("whatsapp"), city: get("city"), sells: get("sells"),
      status: S.statuses.includes(status) ? status : "new",
      next_on: /^\d{4}-\d{2}-\d{2}$/.test(get("next_on")) ? get("next_on") : null,
      notes: [get("notes"), get("followers") && `Followers: ${get("followers")}`, get("next_step") && `Next: ${get("next_step")}`].filter(Boolean).join("\n"),
    };
  });
}
function importDialog() {
  let leads = [];
  openDialog(`<div class="dlg import"><h2>Import leads</h2><p class="muted small">Needs the columns <b>Shop name</b> and <b>Instagram</b>. City, Sells, WhatsApp, Status, Notes and Next step are picked up too. Shops already in your leads are left as they are.</p>
    <label class="file">Choose a .csv file<input type="file" id="lf" accept=".csv,.tsv,.txt,text/csv"></label>
    <textarea id="lp" rows="4" placeholder="…or paste the cells here, with the heading row"></textarea>
    <div id="lprev" class="small"></div>
    <div class="dlg-foot"><button class="btn" data-close>Cancel</button><button class="btn primary" id="lgo" disabled>Import</button></div></div>`, (d) => {
    const show = (text) => {
      try {
        leads = rowsToLeads(parseTable(text));
        $("#lprev", d).textContent = leads.length ? `${plural(leads.length, "lead")} found.` : "No rows under the headings.";
      } catch (err) {
        leads = [];
        $("#lprev", d).textContent = err.message;
      }
      $("#lgo", d).disabled = !leads.length;
    };
    $("#lf", d).onchange = async (e) => e.target.files[0] && show(await e.target.files[0].text());
    $("#lp", d).oninput = (e) => show(e.target.value);
    $("#lgo", d).onclick = guard(async () => {
      const r = await api("/admin/applications/import", { method: "POST", body: { leads } });
      d.close();
      toast(`${plural(r.added, "lead")} added${r.already ? `, ${r.already} already there` : ""}`);
      if (r.problems.length) openDialog(`<div class="dlg"><h2>${plural(r.problems.length, "row")} skipped</h2><ul class="problems">${r.problems.map((x) => `<li>${esc(x)}</li>`).join("")}</ul><div class="dlg-foot"><button class="btn primary" data-close>OK</button></div></div>`);
      route();
    });
  });
}

// ── Shops ─────────────────────────────────────────────────────
function shopsScreen() {
  view.innerHTML = `${head("Shops", "Every shop on Shopkeep: its plan, payments and use this month.")}
    <section class="card">${S.shops.length ? `<div class="scroll-x"><table class="table"><thead><tr><th>Shop</th><th>Billing</th><th>Plan</th><th>Conversations</th><th>Last customer</th><th></th></tr></thead><tbody>
    ${S.shops.map((s) => {
      const pct = s.limit ? Math.round((s.used / s.limit) * 100) : null;
      return `<tr>
        <td><b>${esc(s.name)}</b><div class="muted small">${s.instagram ? `@${esc(s.instagram)}` : "Instagram not connected"}</div></td>
        <td>${statusPill(s.billing)}<div class="muted small">${esc(dueLine(s.billing))}${autopay(s) ? ` · ${esc(autopay(s))}` : ""}</div></td>
        <td>${s.billing.plan_label ? `${esc(s.billing.plan_label)}<div class="muted small">${rupees(s.billing.price)}/month</div>` : `<span class="muted">None</span>`}</td>
        <td>${n(s.used)}${s.limit ? ` <span class="muted small">/ ${n(s.limit)}</span> <span class="pill ${pct >= 100 ? "red" : pct >= 80 ? "needs" : ""}">${pct}%</span>` : ""}<div class="muted small">Assistant ${s.bot_enabled ? "on" : "off"}</div></td>
        <td class="muted small">${s.last_customer_at ? when(s.last_customer_at) : "Never"}</td>
        <td class="nowrap"><button class="btn sm" data-shop="${s.id}">Open</button></td>
      </tr>`;
    }).join("")}</tbody></table></div>` : `<p class="empty">No shops yet.</p>`}</section>`;
  wireRows();
}
function shopDialog(s) {
  const b = s.billing;
  const paid = S.payments.filter((p) => p.shop_id === s.id);
  openDialog(`<form class="dlg" id="shopf"><div class="row"><h2 class="grow">${esc(s.name)}</h2>${statusPill(b)}</div>
    <p class="muted small">${esc(s.email || "")} · joined ${when(s.created_at)}<br>${esc(dueLine(b))}</p>
    <div class="row wrap"><button type="button" class="btn sm primary" id="sh-pay">Record payment</button>${link(wa(s.whatsapp, ["due", "stopped", "trial"].includes(b.status) ? payMessage(s) : ""), "WhatsApp", "btn sm")}<button type="button" class="btn sm" id="sh-pause">${s.paused_by_admin ? "Resume the assistant" : "Pause the assistant"}</button><button type="button" class="btn sm" id="sh-reset">Password reset link</button></div>
    <div class="form-grid">
      <label>Plan<select name="plan"><option value="">None</option>${S.plans.map((p) => `<option value="${p.id}"${p.id === s.plan ? " selected" : ""}>${esc(p.label)}, ${rupees(p.price)}/month</option>`).join("")}</select></label>
      <label>Next payment due<input type="date" name="due_on" value="${esc(s.due_on)}"><span class="hint">Unpaid 3 days after this, the assistant stops. Empty = never billed.</span></label>
      <label>Owner's WhatsApp<input name="owner_whatsapp" inputmode="tel" placeholder="10 digits" value="${esc(s.whatsapp)}"></label>
      <label>Razorpay subscription ID<input name="subscription_id" placeholder="sub_…" value="${esc(s.subscription_id)}"><span class="hint">Links AutoPay payments to this shop.</span></label>
      <label class="full wz-check"><input type="checkbox" name="on_trial" ${s.on_trial ? "checked" : ""}> On free trial (hasn't paid yet)</label>
      <label class="full">Notes, only you see these<textarea name="admin_notes" rows="3">${esc(s.admin_notes)}</textarea></label>
    </div>
    <h3>Payments</h3>${paid.length ? `<ul class="hist">${paid.map((p) => `<li><span>${day(p.paid_on)} · ${esc(p.method)}${p.note ? ` · ${esc(p.note)}` : ""}</span><b>${rupees(p.amount)}</b></li>`).join("")}</ul>` : `<p class="muted small">None yet.</p>`}
    <div class="dlg-foot"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div></form>`, (d) => {
    const save = (body, done) => guard(async (e) => {
      if (e && e.preventDefault) e.preventDefault();
      await api(`/admin/shops/${s.id}`, { method: "POST", body: typeof body === "function" ? body() : body });
      d.close();
      toast(done);
      route();
    });
    $("#shopf", d).onsubmit = save(() => {
      const f = new FormData($("#shopf", d));
      return { ...Object.fromEntries(f), on_trial: f.has("on_trial") };
    }, "Saved");
    $("#sh-pay", d).onclick = () => payDialog(s);
    $("#sh-pause", d).onclick = async (e) => {
      if (!s.paused_by_admin && !(await confirmDlg(`Pause ${s.name}?`, "Customers get no automatic replies until you resume it.", "Pause"))) return;
      save({ paused_by_admin: !s.paused_by_admin }, s.paused_by_admin ? "Assistant resumed" : "Assistant paused")(e);
    };
    $("#sh-reset", d).onclick = guard(async () => linkDialog("Password reset link", `For ${s.email}. Works once, for 24 hours. Check it's really them first.`, (await api("/admin/reset-link", { method: "POST", body: { email: s.email } })).url));
  });
}
function linkDialog(title, text, url) {
  openDialog(`<div class="dlg"><h2>${esc(title)}</h2><p class="muted small">${esc(text)}</p><div class="copy"><input readonly value="${esc(url)}"><button class="btn sm" id="lk">Copy</button></div><div class="dlg-foot"><button class="btn" data-close>Done</button></div></div>`, (d) => ($("#lk", d).onclick = () => copy(url, "Link")));
}

// ── Payments ──────────────────────────────────────────────────
// Same rule as the server: normally one month after the due date; after a stop, from the day they pay.
function addMonth(ymd) {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m, Math.min(d, new Date(Date.UTC(y, m + 1, 0)).getUTCDate()))).toISOString().slice(0, 10);
}
const coversTo = (s, paidOn) => addMonth(!s.due_on || paidOn >= s.billing.stops_on ? paidOn : s.due_on);
function payDialog(s) {
  openDialog(`<form class="dlg" id="payf"><h2>Record a payment</h2><p class="muted small">${esc(s.name)} · ${esc(dueLine(s.billing))}</p>
    <div class="form-grid">
      <label>Amount (₹)<input name="amount" type="number" min="1" required value="${s.billing.price || ""}"></label>
      <label>How they paid<select name="method"><option value="upi">UPI</option><option value="razorpay link">Razorpay link</option><option value="bank">Bank transfer</option><option value="cash">Cash</option><option value="other">Other</option></select></label>
      <label>Paid on<input name="paid_on" type="date" required max="${S.today}" value="${S.today}"></label>
      <label>Next payment due<input name="covers_until" type="date" required value="${coversTo(s, S.today)}"></label>
      <label class="full">Note<input name="note" placeholder="Optional, e.g. UPI reference"></label>
    </div>
    <div class="dlg-foot"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save payment</button></div></form>`, (d) => {
    const f = $("#payf", d);
    f.paid_on.onchange = () => f.paid_on.value && (f.covers_until.value = coversTo(s, f.paid_on.value));
    f.onsubmit = guard(async (e) => {
      e.preventDefault();
      const { shop } = await api(`/admin/shops/${s.id}/payments`, { method: "POST", body: Object.fromEntries(new FormData(f)) });
      d.close();
      toast(`Payment saved. Next one due ${day(shop.billing.due_on)}`);
      route();
    });
  });
}
function assignDialog(p) {
  openDialog(`<form class="dlg" id="asf"><h2>Whose payment is this?</h2><p class="muted small">${rupees(p.amount)} on ${day(p.paid_on)} · ${esc([p.note, p.subscription_id].filter(Boolean).join(" · "))}</p>
    <label>Shop<select name="shop_id" required><option value="">Choose…</option>${S.shops.map((s) => `<option value="${s.id}">${esc(s.name)}${s.email ? ` (${esc(s.email)})` : ""}</option>`).join("")}</select></label>
    <p class="muted small">Later payments from this subscription go to the same shop by themselves.</p>
    <div class="dlg-foot"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Link</button></div></form>`, (d) => {
    $("#asf", d).onsubmit = guard(async (e) => {
      e.preventDefault();
      await api(`/admin/payments/${p.id}/shop`, { method: "POST", body: Object.fromEntries(new FormData(e.target)) });
      d.close();
      toast("Payment linked");
      route();
    });
  });
}
function paymentsScreen() {
  const months = {};
  for (const p of S.payments) months[p.paid_on.slice(0, 7)] = (months[p.paid_on.slice(0, 7)] || 0) + p.amount;
  const label = (m) => new Date(m + "-01T00:00:00Z").toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
  view.innerHTML = `${head("Payments", "What shops have paid you for Shopkeep.")}
    ${Object.keys(months).length ? `<div class="stats">${Object.entries(months).sort().reverse().slice(0, 4).map(([m, t]) => `<div class="stat"><span>${label(m)}</span><b>${rupees(t)}</b></div>`).join("")}</div>` : ""}
    <section class="card sec">${S.payments.length ? `<div class="scroll-x"><table class="table"><thead><tr><th>Date</th><th>Shop</th><th>How</th><th class="num">Amount</th><th>Paid until</th><th></th></tr></thead><tbody>
      ${S.payments.map((p) => `<tr><td class="nowrap">${day(p.paid_on)}</td>
        <td>${p.shop_name ? `<b>${esc(p.shop_name)}</b>` : `<span class="muted">Not linked</span>`}${p.note ? `<div class="muted small">${esc(p.note)}</div>` : ""}</td>
        <td>${esc(p.method === "upi" ? "UPI" : p.method === "razorpay" ? "Razorpay AutoPay" : p.method[0].toUpperCase() + p.method.slice(1))}</td><td class="num"><b>${rupees(p.amount)}</b></td><td class="nowrap">${day(p.covers_until)}</td>
        <td class="nowrap">${!p.shop_id && p.subscription_id ? `<button class="btn sm" data-assign="${p.id}">Choose shop</button>` : !p.ref ? `<button class="btn danger sm" data-undo="${p.id}">Remove</button>` : ""}</td></tr>`).join("")}
    </tbody></table></div>` : `<p class="empty">No payments yet. Open a shop and choose “Record payment”.</p>`}</section>
    <section class="card scard"><header><h2>Take in Razorpay AutoPay payments automatically</h2><p>Set this up once in your own Razorpay account. Shops are then marked paid by themselves, and failed charges show up under Today.</p></header>
      <div class="scard-body"><ol class="how small">
        <li>In Razorpay, switch to <b>Live Mode</b> and open <b>Account &amp; Settings → Webhooks → Add new webhook</b>.</li>
        <li>Paste this URL:<div class="copy"><input readonly value="${esc(S.webhook.url)}"><button class="btn sm" data-copy="url">Copy</button></div>and this secret:<div class="copy"><input readonly type="password" value="${esc(S.webhook.secret)}"><button class="btn sm" data-copy="secret">Copy</button></div></li>
        <li>Tick these events: <b>subscription.charged</b>, <b>subscription.pending</b>, <b>subscription.halted</b>, <b>subscription.cancelled</b>. Save.</li>
        <li>After you create a shop's subscription, paste its ID (sub_…) in <b>Shops → Open</b>.</li>
      </ol></div></section>`;
  wireRows();
  $$("[data-copy]").forEach((b) => (b.onclick = () => copy(S.webhook[b.dataset.copy], b.dataset.copy === "url" ? "URL" : "Secret")));
  $$("[data-undo]").forEach((b) => (b.onclick = async () => {
    const p = S.payments.find((x) => x.id === b.dataset.undo);
    if (!(await confirmDlg("Remove this payment?", `${rupees(p.amount)}${p.shop_name ? ` from ${p.shop_name}. Their due date goes back to ${p.prev_due_on ? day(p.prev_due_on) : "not set"}, unless you changed it since.` : ""}`, "Remove"))) return;
    guard(async () => {
      await api(`/admin/payments/${p.id}`, { method: "DELETE" });
      toast("Payment removed");
      route();
    })();
  }));
}

// ── Tools: invite links, password resets, AI usage ────────────
const inviteMessage = (inv) =>
  `Hi! Here's your Shopkeep invite${inv.shop_name ? ` for ${inv.shop_name}` : ""}:\n${inv.url}\n\nIt works once and is valid for 14 days. After you sign up, the setup walks you through connecting Instagram, adding products and payments.${inv.plan ? "\n\nYour 14-day free trial starts when you sign up. After that, if a monthly payment is more than 3 days late, the assistant pauses until it's paid." : ""}\n\nMessage me here if you get stuck.\n\nCoGe, Shopkeep`;
function inviteDialog(inv) {
  const phone = inv.application && inv.application.whatsapp;
  openDialog(`<div class="dlg"><h2>Invite link${inv.shop_name ? ` for ${esc(inv.shop_name)}` : ""}</h2><p class="muted small">Creates one account, then stops working. Valid for 14 days.${inv.plan ? " Their free trial starts when they sign up." : ""}</p>
    <div class="copy"><input readonly value="${esc(inv.url)}"><button class="btn sm" id="icopy">Copy</button></div>
    <div class="dlg-foot"><button class="btn" id="imsg">Copy message</button>${link(wa(phone, inviteMessage(inv)), "Send on WhatsApp", "btn primary")}</div></div>`, (d) => {
    $("#icopy", d).onclick = () => copy(inv.url, "Link");
    $("#imsg", d).onclick = () => copy(inviteMessage(inv), "Message");
  });
}
function toolsScreen() {
  view.innerHTML = `${head("Tools", "Invite links, password resets and AI use.", `<button class="btn" id="tools-out">Sign out</button>`)}
    <div class="settings">
    <section class="card scard"><header><h2>Invite links</h2><p>Each link creates one shop account. With a plan, a 14-day free trial starts when they sign up.</p></header>
      <div class="scard-body"><form id="invf" class="row wrap"><input name="shop_name" class="grow" placeholder="Shop name (optional)"><select name="plan" aria-label="Plan">${S.plans.map((p) => `<option value="${p.id}">${esc(p.label)}</option>`).join("")}<option value="">Not billed (your own test shops)</option></select><button class="btn primary">Make invite link</button></form></div>
      <div id="invites"></div></section>
    <section class="card scard"><header><h2>AI usage</h2><p>Requests today: shops' assistants, the website demo, and checks when the server starts.</p></header><div class="scard-body" id="aiusage"></div></section>
    <section class="card scard"><header><h2>Password reset link</h2><p>For an owner who forgot their password. Check it's really them, then send it. It works once, for 24 hours.</p></header>
      <div class="scard-body"><form id="rstf" class="row"><input name="email" type="email" class="grow" placeholder="Owner's account email" required><button class="btn primary">Make link</button></form></div></section>
    </div>`;
  $("#tools-out").onclick = signOut;
  $("#invf").onsubmit = guard(async (e) => {
    e.preventDefault();
    const { invite } = await api("/admin/invites", { method: "POST", body: Object.fromEntries(new FormData(e.target)) });
    e.target.reset();
    inviteDialog(invite);
    loadInvites();
  });
  $("#rstf").onsubmit = guard(async (e) => {
    e.preventDefault();
    const { url, email } = await api("/admin/reset-link", { method: "POST", body: Object.fromEntries(new FormData(e.target)) });
    linkDialog("Password reset link", `For ${email}. Works once, for 24 hours.`, url);
  });
  const quietly = (fn, box) => fn().catch((err) => ($(box).innerHTML = `<p class="empty">${esc(err.message)}</p>`));
  quietly(loadInvites, "#invites");
  quietly(loadAiUsage, "#aiusage");
}
async function loadInvites() {
  const { invites } = await api("/admin/invites");
  const box = $("#invites");
  if (!box) return;
  const status = (i) =>
    i.status === "used" ? `<span class="pill on">Used</span><div class="muted small">${esc(i.used_by_email || "")} · ${when(i.used_at)}</div>`
    : i.status === "expired" ? `<span class="pill">Expired</span>`
    : `<span class="pill needs">Open</span><div class="muted small">until ${new Date(i.expires_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</div>`;
  box.innerHTML = !invites.length ? `<p class="empty">No invite links yet.</p>` : `<div class="scroll-x"><table class="table"><thead><tr><th>Shop</th><th>Plan</th><th>Made</th><th>Status</th><th></th></tr></thead><tbody>
    ${invites.map((i) => `<tr><td><b>${esc(i.shop_name) || `<span class="muted">–</span>`}</b>${i.application ? `<div class="muted small">@${esc(i.application.instagram)}</div>` : ""}</td>
      <td>${esc(i.plan || "not billed")}</td><td class="muted small">${when(i.created_at)}</td><td>${status(i)}</td>
      <td class="nowrap">${i.status === "open" ? `<button class="btn sm" data-inv="${i.id}">Link</button> <button class="btn danger sm" data-revoke="${i.id}">Cancel</button>` : ""}</td></tr>`).join("")}
  </tbody></table></div>`;
  $$("[data-inv]", box).forEach((b) => (b.onclick = () => inviteDialog(invites.find((i) => i.id === b.dataset.inv))));
  $$("[data-revoke]", box).forEach((b) => (b.onclick = async () => {
    if (!(await confirmDlg("Cancel this invite link?", "Nobody will be able to sign up with it.", "Cancel link"))) return;
    guard(async () => {
      await api(`/admin/invites/${b.dataset.revoke}`, { method: "DELETE" });
      toast("Invite cancelled");
      loadInvites();
    })();
  }));
}
async function loadAiUsage() {
  const d = await api("/admin/ai-usage");
  const box = $("#aiusage");
  if (!box) return;
  const t = d.today;
  const max = Math.max(1, ...d.days.map((x) => x.requests));
  const label = (day) => new Date(day + "T12:00:00").toLocaleDateString("en-IN", { weekday: "short" });
  box.innerHTML = `
    <div class="ai-line">
      <div class="ai-big"><b>${n(t.requests)}</b><span>AI requests today</span></div>
      <div class="ai-split"><span><i class="dot shops"></i>${n(t.shops)} for shops</span><span><i class="dot demo"></i>${n(t.demo)} website demo</span>${t.startup ? `<span><i class="dot boot"></i>${n(t.startup)} server start checks</span>` : ""}</div>
      <span class="pill ${t.limit_hits ? "needs" : "on"}">${t.limit_hits ? `Hit the limit ${n(t.limit_hits)}×` : "No limit hits"}</span>
    </div>
    ${t.limit_hits ? `<p class="ai-warn">The free daily limit ran out ${n(t.limit_hits)} time${t.limit_hits > 1 ? "s" : ""} today. Shopkeep switched to another model where it could; otherwise customers got your holding message and the chat was flagged. Time to turn on billing in Google AI Studio.</p>` : ""}
    <div class="ai-days">${d.days.map((x) => `<div class="ai-day${x.limit_hits ? " hit" : ""}" title="${n(x.requests)} requests${x.limit_hits ? `, ${x.limit_hits} limit hits` : ""}"><div class="bar"><i style="height:${Math.round((x.requests / max) * 100)}%"></i></div><b>${n(x.requests)}</b><span>${label(x.day)}</span></div>`).join("")}</div>
    <p class="muted small" style="margin:12px 0 0">${d.ai ? `Using ${esc(d.ai.provider === "gemini" ? "Gemini" : "Claude")}${d.ai.via ? ` via ${esc(d.ai.via)}` : ""} · <span class="mono">${esc(d.ai.model)}</span>. ` : ""}${d.ai && d.ai.via ? `Shops' replies are paid from the ${esc(d.ai.via)} wallet; the website demo uses your Google key.` : "Your daily limit is in Google AI Studio → Usage."} A customer reply usually takes 1 request; taking an order takes 2–3.</p>`;
}

start();
