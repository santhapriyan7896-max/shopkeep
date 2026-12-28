// Shopkeep, the real product: accounts, the owner app's API, Instagram connect,
// Instagram + Razorpay webhooks, live updates and background jobs.
//
//   const app = createApp({ db, ai, config });
//   if (await app.handle(req, res, url)) return;   // inside the HTTP server
//
// Routes
//   /api/v1/...                    owner app API (login cookie)
//   /auth/instagram/callback       Instagram OAuth return
//   /auth/google/start, /callback  "Continue with Google"
//   /webhooks/instagram            Meta webhook (GET verify, POST events)
//   /webhooks/razorpay/<shopId>    Razorpay webhook (per shop, own secret)

import { EventEmitter } from "node:events";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { makeCrypto, hashPassword, checkPassword, hmacMatches } from "./crypto.mjs";
import { makeInstagram, parseWebhook } from "./instagram.mjs";
import { makeRazorpay } from "./razorpay.mjs";
import { makeInbox } from "./inbox.mjs";
import * as repo from "./repo.mjs";
import { aiMeter } from "./ai-meter.mjs";
import { makeGoogle, hasPassword, noPassword } from "./google.mjs";

const COOKIE = "sk_session";
const SESSION_DAYS = 30;

export function createApp({ db, ai, config, fetchImpl = fetch, log = console, debounceOverrideMs }) {
  const crypto = makeCrypto(config.appSecret);
  const publicUrl = String(config.publicUrl || "").replace(/\/$/, "");
  const ig = makeInstagram({ mode: config.igMode, appId: config.igAppId, appSecret: config.igAppSecret, configId: config.igConfigId, redirectUri: `${publicUrl}/auth/instagram/callback`, version: config.igApiVersion, fetchImpl, retryDelayMs: config.igRetryDelayMs });
  const rzp = makeRazorpay({ fetchImpl });
  const bus = new EventEmitter();
  bus.setMaxListeners(0);
  const emit = (shopId, kind) => bus.emit(`shop:${shopId}`, kind);
  const inbox = makeInbox({ db, ai, ig, rzp, crypto, publicUrl, bus: { emit }, log, debounceOverrideMs });
  const google = makeGoogle({ db, config, crypto, publicUrl, fetchImpl, log });

  // ── helpers ─────────────────────────────────────────────────
  const send = (res, code, body, headers = {}) => {
    res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers });
    res.end(JSON.stringify(body));
  };
  const fail = (status, message) => Object.assign(new Error(message), { status });

  async function rawBody(req, limit) {
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > limit) throw fail(413, "Request too large");
      chunks.push(c);
    }
    return Buffer.concat(chunks);
  }
  async function jsonBody(req, limit = 200_000) {
    const raw = await rawBody(req, limit);
    try {
      return raw.length ? JSON.parse(raw.toString("utf8")) : {};
    } catch {
      throw fail(400, "Invalid JSON");
    }
  }

  const hits = new Map();
  function limited(req, kind, perMinute) {
    const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress || "?";
    const key = `${kind}:${ip}`;
    const now = Date.now();
    const recent = (hits.get(key) || []).filter((t) => now - t < 60_000);
    recent.push(now);
    hits.set(key, recent);
    return recent.length > perMinute;
  }
  const hitsTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (!v.some((t) => now - t < 60_000)) hits.delete(k);
  }, 5 * 60_000);
  hitsTimer.unref();

  function cookieHeader(value, maxAge) {
    const secure = publicUrl.startsWith("https://") ? "; Secure" : "";
    return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
  }
  function readCookie(req) {
    const m = String(req.headers.cookie || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
    return m ? m[1] : null;
  }
  // A short fingerprint of the password hash goes into login cookies and reset links:
  // changing the password signs out other devices and makes old reset links useless.
  const passwordStamp = (hash) => createHash("sha256").update(String(hash)).digest("base64url").slice(0, 12);
  const sessionCookie = (user, hash) => cookieHeader(crypto.sign({ uid: user.id, pv: passwordStamp(hash) }, SESSION_DAYS * 86400), SESSION_DAYS * 86400);
  const adminEmails = new Set(String(config.adminEmails || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean));

  async function session(req) {
    const data = crypto.verify(readCookie(req));
    if (!data || !data.uid) return null;
    const s = await repo.sessionFor(db, data.uid);
    if (!s || (data.pv && passwordStamp(s.passwordHash) !== data.pv)) return null;
    return s.shop ? { user: { ...s.user, has_password: hasPassword(s.passwordHash) }, shop: s.shop } : null;
  }

  // A webhook secret made for each shop, so owners copy it into Razorpay instead of inventing one.
  const tokenHash = (token) => createHash("sha256").update(token).digest("hex");
  const inviteUrl = (token) => `${publicUrl}/app/#join=${token}`;

  const webhookSecretFor = (shopId) => "sk_" + createHmac("sha256", String(config.appSecret)).update(`razorpay-webhook:${shopId}`).digest("base64url").slice(0, 24);

  async function shopView(shop) {
    const [acct, pay, logoDate] = await Promise.all([repo.getInstagram(db, shop.id), repo.getPaymentAccount(db, shop.id), repo.getLogoDate(db, shop.id)]);
    return {
      id: shop.id,
      name: shop.name,
      order_prefix: shop.order_prefix,
      bot_enabled: shop.bot_enabled,
      // a new address for every shop and upload, so browsers can keep the picture
      logo_url: logoDate ? `/api/v1/shop/logo?v=${shop.id.slice(0, 8)}-${new Date(logoDate).getTime()}` : null,
      settings: { ...repo.defaultSettings(), ...shop.settings },
      instagram: acct
        ? { connected: true, username: acct.username, account_id: acct.ig_user_id, expires_at: acct.token_expires_at }
        : { connected: false, needs_account_id: !!shop.pending_ig_token_enc },
      payments: pay ? { provider: "razorpay", key_id: pay.key_id, test_mode: pay.key_id.startsWith("rzp_test_") } : null,
      urls: { razorpay_webhook: `${publicUrl}/webhooks/razorpay/${shop.id}`, razorpay_webhook_secret: webhookSecretFor(shop.id) },
    };
  }

  // ── public routes ───────────────────────────────────────────
  async function instagramWebhook(req, res, url) {
    if (req.method === "GET") {
      const ok = url.searchParams.get("hub.mode") === "subscribe" && config.igVerifyToken && url.searchParams.get("hub.verify_token") === config.igVerifyToken;
      log.log(`Instagram webhook verification from Meta: ${ok ? "accepted" : "refused (verify token doesn't match IG_VERIFY_TOKEN)"}`);
      res.writeHead(ok ? 200 : 403, { "Content-Type": "text/plain" });
      return res.end(ok ? url.searchParams.get("hub.challenge") || "" : "Forbidden");
    }
    const raw = await rawBody(req, 1_000_000);
    if (!hmacMatches(raw, config.igAppSecret, req.headers["x-hub-signature-256"])) {
      log.warn("Instagram webhook with a bad signature, ignored");
      res.writeHead(401);
      return res.end();
    }
    res.writeHead(200);
    res.end("EVENT_RECEIVED"); // answer fast; Meta retries slow webhooks
    let body;
    try {
      body = JSON.parse(raw.toString("utf8"));
    } catch {
      return;
    }
    const events = parseWebhook(body);
    const ids = [...new Set((body.entry || []).map((e) => String(e.id)))];
    log.log(`Instagram webhook: ${events.length} message event(s) for account ${ids.join(", ") || "?"} (fields: ${[...new Set((body.entry || []).flatMap((e) => [...(e.messaging ? ["messaging"] : []), ...(e.changes || []).map((c) => c.field)]))].join(", ") || "none"})`);
    for (const ev of events) {
      handleInstagramEvent(ev).catch((err) => log.error("Instagram event failed:", err));
    }
  }

  async function handleInstagramEvent(ev) {
    const acct = await repo.getInstagramByAccount(db, ev.igAccountId);
    if (!acct) {
      const known = (await db.query("select ig_user_id, username from instagram_accounts")).map((a) => `${a.ig_user_id} (@${a.username})`);
      log.warn(`Instagram webhook ignored: account ${ev.igAccountId} isn't connected to any shop. Connected: ${known.join(", ") || "none"}`);
      return;
    }
    const shop = await repo.getShop(db, acct.shop_id);
    if (!shop) return;
    if (ev.isEcho) return inbox.receiveEcho({ shop, customerId: ev.recipientId, text: ev.text, mid: ev.mid });
    if (ev.senderId === acct.ig_user_id) return;
    return inbox.receive({ shop, channel: "instagram", externalId: ev.senderId, text: ev.text, attachments: ev.attachments, mid: ev.mid });
  }

  async function razorpayWebhook(req, res, shopId) {
    const raw = await rawBody(req, 1_000_000);
    const pay = /^[0-9a-f-]{36}$/.test(shopId) ? await repo.getPaymentAccount(db, shopId) : null;
    if (!pay || !hmacMatches(raw, crypto.decrypt(pay.webhook_secret_enc), req.headers["x-razorpay-signature"])) {
      res.writeHead(400);
      return res.end();
    }
    const paid = rzp.parsePaid(JSON.parse(raw.toString("utf8")));
    if (paid) {
      const shop = await repo.getShop(db, shopId);
      await inbox.paymentReceived(shop, paid);
    }
    return send(res, 200, { ok: true });
  }

  async function instagramCallback(req, res, url) {
    const rawState = url.searchParams.get("state");
    const state = crypto.verify(rawState);
    const back = (q) => {
      res.writeHead(302, { Location: `/app/#${state && state.ret === "setup" ? "setup/instagram" : "settings"}?${q}` });
      res.end();
    };
    const bail = (why, msg) => {
      log.warn(`Instagram connect: ${why} | params: ${[...url.searchParams.keys()].join(",") || "none"}`);
      return back("ig=error&reason=" + encodeURIComponent(msg));
    };
    if (url.searchParams.get("error")) return back("ig=cancelled");
    if (!rawState) return bail("no state", "Instagram didn't send the connect details back. Click Connect Instagram again.");
    if (!state) return bail("state invalid or expired", "The connect link expired. Click Connect Instagram again and finish within 30 minutes.");
    // The signed state already says which shop and person started this, so a missing
    // cookie (some browsers drop it on the way back from Facebook/Instagram) is fine.
    const s = await session(req);
    if (s && s.shop.id !== state.shop) return bail("different shop signed in", "You're signed in to a different shop than the one that started connecting. Switch back and try again.");
    const shopId = state.shop;
    if (!s) {
      const member = await db.one("select 1 as ok from shop_members where shop_id = $1 and user_id = $2", [shopId, state.uid]);
      if (!member) return bail("state user not in shop", "Sign in again and retry");
      log.log("Instagram connect: no session cookie on return, using the signed state");
    }
    try {
      const c = await ig.connect(url.searchParams.get("code"));
      await repo.saveInstagram(db, shopId, { igUserId: c.igUserId, username: c.username, tokenEnc: crypto.encrypt(c.token), expiresAt: c.expiresAt });
      await repo.setPendingInstagram(db, shopId, null);
      if (c.otherAccounts.length)
        await repo.addAlert(db, shopId, { kind: "system", title: `Connected @${c.username}`, body: `You also shared ${c.otherAccounts.join(", ")}. Shopkeep answers one account per shop; make another shop account for the others.` });
      emit(shopId, "settings");
      return back("ig=connected");
    } catch (err) {
      log.error("Instagram connect failed:", err.message, err.details ? `| ${err.details.join(" | ")}` : "");
      if (err.code === "NO_ACCOUNT" && err.token) {
        await repo.setPendingInstagram(db, shopId, crypto.encrypt(err.token));
        emit(shopId, "settings");
        return back("ig=need_id");
      }
      return back("ig=error&reason=" + encodeURIComponent(err.message.slice(0, 200)));
    }
  }

  // Who may open an account, and with what, is the same with a password or with Google.
  async function openAccount(b, { email, passwordHash, name, googleSub }) {
    // An invite link replaces the shared invite code.
    const inviteHash = b.invite ? tokenHash(String(b.invite)) : null;
    if (!inviteHash && config.signupCode && b.signup_code !== config.signupCode) throw fail(403, "Invite code is wrong");
    const shopName = String(b.shop_name || "").trim().slice(0, 80);
    if (!shopName) throw fail(400, "Enter your shop's name");
    if (await repo.findUserByEmail(db, email)) throw fail(409, "An account with this email already exists");
    const { user, invite } = await repo.createAccount(db, { email, passwordHash, name, shopName, inviteHash, googleSub });
    if (invite) log.log(`Invite used: ${shopName}${invite.plan ? ` (${invite.plan})` : ""}`);
    return user;
  }

  // ── owner API ───────────────────────────────────────────────
  async function api(req, res, url) {
    const path = url.pathname.slice("/api/v1".length);
    let m0;
    const method = req.method;
    if (method !== "GET" && !String(req.headers["content-type"] || "").startsWith("application/json"))
      throw fail(415, "Send JSON"); // also blocks cross-site form posts

    // accounts
    if (path === "/auth/signup" && method === "POST") {
      if (limited(req, "auth", 10)) throw fail(429, "Too many attempts, wait a minute");
      const b = await jsonBody(req);
      const email = String(b.email || "").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw fail(400, "Enter a valid email");
      if (String(b.password || "").length < 8) throw fail(400, "Password needs at least 8 characters");
      const passwordHash = await hashPassword(b.password);
      const user = await openAccount(b, { email, passwordHash, name: String(b.name || "").slice(0, 80) });
      return send(res, 200, { ok: true }, { "Set-Cookie": sessionCookie(user, passwordHash) });
    }
    if (path === "/auth/login" && method === "POST") {
      if (limited(req, "auth", 10)) throw fail(429, "Too many attempts, wait a minute");
      const b = await jsonBody(req);
      const user = await repo.findUserByEmail(db, b.email || "");
      if (!user || !(await checkPassword(b.password || "", user.password_hash))) throw fail(401, "Email or password is wrong");
      return send(res, 200, { ok: true }, { "Set-Cookie": sessionCookie(user, user.password_hash) });
    }
    // The last step of "Continue with Google", when there is one (see google.mjs).
    if (path === "/auth/google/pending" && method === "GET") {
      const g = google.pending(req);
      if (!g) throw fail(410, "That took too long. Click Continue with Google again.");
      const inv = g.invite ? await repo.findInvite(db, tokenHash(g.invite)) : null;
      return send(res, 200, { step: g.step, email: g.email, name: g.name, shop_name: inv ? inv.shop_name : "", code_required: g.step === "signup" && !g.invite && !!config.signupCode });
    }
    if ((path === "/auth/google/link" || path === "/auth/google/signup") && method === "POST") {
      if (limited(req, "auth", 10)) throw fail(429, "Too many attempts, wait a minute");
      const b = await jsonBody(req);
      const g = google.pending(req);
      if (!g || path !== `/auth/google/${g.step}`) throw fail(410, "That took too long. Click Continue with Google again.");
      let user, stamp;
      if (g.step === "link") {
        user = await repo.findUserByEmail(db, g.email);
        if (!user || !(await checkPassword(b.password || "", user.password_hash))) throw fail(400, "That password is wrong");
        await repo.linkGoogle(db, user.id, g.sub);
        stamp = user.password_hash;
      } else {
        stamp = noPassword();
        user = await openAccount({ shop_name: b.shop_name, signup_code: b.signup_code, invite: g.invite }, { email: g.email, passwordHash: stamp, name: g.name, googleSub: g.sub });
      }
      return send(res, 200, { ok: true }, { "Set-Cookie": [google.clear(req), sessionCookie(user, stamp)] });
    }
    // Reset link made by an admin (Settings → Admin) and sent to the owner.
    if (path === "/auth/reset" && method === "POST") {
      if (limited(req, "auth", 10)) throw fail(429, "Too many attempts, wait a minute");
      const b = await jsonBody(req);
      const data = crypto.verify(b.token);
      const auth = data && data.reset ? await repo.getUserAuth(db, data.reset) : null;
      if (!auth || passwordStamp(auth.password_hash) !== data.pv) throw fail(400, "This reset link has expired or was already used. Ask for a new one.");
      if (String(b.password || "").length < 8) throw fail(400, "Password needs at least 8 characters");
      const passwordHash = await hashPassword(b.password);
      await repo.setPassword(db, auth.id, passwordHash);
      return send(res, 200, { ok: true }, { "Set-Cookie": sessionCookie(auth, passwordHash) });
    }
    // Founding-spot application from the landing page (public, no account needed)
    if (path === "/apply" && method === "POST") {
      if (limited(req, "apply", 5)) throw fail(429, "Too many tries, wait a minute");
      const b = await jsonBody(req, 10_000);
      if (b.website) return send(res, 200, { ok: true }); // hidden field only bots fill in
      const clean = (v, n) => String(v || "").replace(/\s+/g, " ").trim().slice(0, n);
      const shopName = clean(b.shop_name, 80);
      const instagram = clean(b.instagram, 200).replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/[/?#].*$/, "").toLowerCase();
      let whatsapp = String(b.whatsapp || "").replace(/\D/g, "");
      if (whatsapp.length === 12 && whatsapp.startsWith("91")) whatsapp = whatsapp.slice(2);
      if (whatsapp.length === 11 && whatsapp.startsWith("0")) whatsapp = whatsapp.slice(1);
      if (!shopName) throw fail(400, "Enter your shop's name");
      if (!/^[a-z0-9._]{1,30}$/.test(instagram)) throw fail(400, "Enter your shop's Instagram handle, like @yourshop");
      if (!/^[6-9]\d{9}$/.test(whatsapp)) throw fail(400, "Enter a 10-digit WhatsApp number");
      const dms = ["under 10", "10–50", "50–200", "200+"];
      await repo.saveApplication(db, { shopName, instagram, whatsapp, sells: clean(b.sells, 120), dmsPerDay: dms.includes(b.dms_per_day) ? b.dms_per_day : "", city: clean(b.city, 60) });
      log.log(`New founding-spot application: @${instagram}`);
      return send(res, 200, { ok: true });
    }
    // What the sign-up form shows for an invite link (shop name), or why it can't be used.
    if ((m0 = path.match(/^\/invites\/([\w-]{20,80})$/)) && method === "GET") {
      if (limited(req, "invite", 30)) throw fail(429, "Too many attempts, wait a minute");
      const inv = await repo.findInvite(db, tokenHash(m0[1]));
      if (!inv) throw fail(404, "This invite link isn't valid. Check you copied all of it, or ask Shopkeep for a new one.");
      if (inv.used_at) throw fail(410, "This invite link has already been used. Sign in instead, or ask Shopkeep for a new one.");
      if (new Date(inv.expires_at) <= new Date()) throw fail(410, "This invite link has expired. Ask Shopkeep for a new one.");
      return send(res, 200, { shop_name: inv.shop_name, plan: inv.plan });
    }
    if (path === "/auth/logout" && method === "POST") return send(res, 200, { ok: true }, { "Set-Cookie": cookieHeader("", 0) });
    if (path === "/config" && method === "GET")
      return send(res, 200, { signup_code_required: !!config.signupCode, google: google.configured, instagram_available: ig.configured, ai: ai ? { provider: ai.provider, model: ai.model } : null });

    // Product photos are public: Instagram fetches them from here to show them in the chat.
    if ((m0 = path.match(/^\/photos\/([0-9a-f-]{36})$/)) && method === "GET") {
      const photo = await repo.getPhoto(db, m0[1]);
      if (!photo) throw fail(404, "No such photo");
      res.writeHead(200, { "Content-Type": photo.mime, "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" });
      return res.end(Buffer.from(photo.data, "base64"));
    }

    const s = await session(req);
    if (!s) throw fail(401, "Please sign in");
    const { user, shop } = s;
    const sid = shop.id;
    let m;

    if (path === "/auth/password" && method === "POST") {
      if (limited(req, "password", 10)) throw fail(429, "Too many attempts, wait a minute");
      const b = await jsonBody(req);
      const auth = await repo.getUserAuth(db, user.id);
      // Someone who only uses Google has no current password to give.
      if (hasPassword(auth.password_hash) && !(await checkPassword(b.current_password || "", auth.password_hash))) throw fail(400, "Your current password is wrong");
      if (String(b.new_password || "").length < 8) throw fail(400, "New password needs at least 8 characters");
      const passwordHash = await hashPassword(b.new_password);
      await repo.setPassword(db, user.id, passwordHash);
      return send(res, 200, { ok: true }, { "Set-Cookie": sessionCookie(user, passwordHash) });
    }
    if (path === "/admin/reset-link" && method === "POST") {
      if (!adminEmails.has(user.email)) throw fail(403, "Only Shopkeep admins can do this");
      const b = await jsonBody(req);
      const target = await repo.findUserByEmail(db, b.email || "");
      if (!target) throw fail(404, "No account with that email");
      const token = crypto.sign({ reset: target.id, pv: passwordStamp(target.password_hash) }, 24 * 3600);
      return send(res, 200, { url: `${publicUrl}/app/#reset=${token}`, email: target.email, expires_hours: 24 });
    }

    if (path.startsWith("/admin/shops")) {
      if (!adminEmails.has(user.email)) throw fail(403, "Only Shopkeep admins can do this");
      if (path === "/admin/shops" && method === "GET")
        return send(res, 200, { shops: await repo.listShopsWithUsage(db), plans: Object.entries(repo.PLANS).map(([id, p]) => ({ id, ...p })) });
      if ((m = path.match(/^\/admin\/shops\/([0-9a-f-]{36})\/plan$/)) && method === "POST") {
        const b = await jsonBody(req);
        const plan = b.plan ? String(b.plan) : null;
        if (plan && !repo.PLANS[plan]) throw fail(400, "Unknown plan");
        const row = await repo.setShopPlan(db, m[1], plan);
        if (!row) throw fail(404, "Not found");
        emit(m[1], "settings");
        return send(res, 200, { shop: row });
      }
    }
    if (path === "/admin/ai-usage" && method === "GET") {
      if (!adminEmails.has(user.email)) throw fail(403, "Only Shopkeep admins can do this");
      const rows = await repo.aiUsage(db, 7);
      const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
      const sum = (list, k) => list.reduce((n, r) => n + r[k], 0);
      const todays = rows.filter((r) => r.day === today);
      const days = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(Date.now() + 5.5 * 3600_000 - i * 86400_000).toISOString().slice(0, 10);
        const list = rows.filter((r) => r.day === d);
        days.push({ day: d, requests: sum(list, "requests"), limit_hits: sum(list.filter((r) => r.source !== "startup"), "limit_hits") });
      }
      return send(res, 200, {
        ai: ai ? { provider: ai.provider, model: ai.model, via: ai.via || null } : null,
        today: {
          requests: sum(todays, "requests"),
          shops: sum(todays.filter((r) => r.source === "shops"), "requests"),
          demo: sum(todays.filter((r) => r.source === "demo"), "requests"),
          startup: sum(todays.filter((r) => r.source === "startup"), "requests"),
          errors: sum(todays.filter((r) => r.source !== "startup"), "errors"),
          // a model the key can't use answers "429" during the startup check; that isn't the daily limit
          limit_hits: sum(todays.filter((r) => r.source !== "startup"), "limit_hits"),
          models: todays.map((r) => ({ model: r.model, source: r.source, requests: r.requests, limit_hits: r.limit_hits })),
        },
        days,
      });
    }
    if (path.startsWith("/admin/invites")) {
      if (!adminEmails.has(user.email)) throw fail(403, "Only Shopkeep admins can do this");
      const view = (i) => ({
        id: i.id, shop_name: i.shop_name, plan: i.plan, created_at: i.created_at, expires_at: i.expires_at, used_at: i.used_at, used_by_email: i.used_by_email || null,
        application: i.application_id ? { id: i.application_id, instagram: i.application_instagram, whatsapp: i.application_whatsapp } : null,
        status: i.used_at ? "used" : new Date(i.expires_at) <= new Date() ? "expired" : "open",
        url: !i.used_at && new Date(i.expires_at) > new Date() ? inviteUrl(crypto.decrypt(i.token_enc)) : null,
      });
      if (path === "/admin/invites" && method === "GET")
        return send(res, 200, { invites: (await repo.listInvites(db)).map(view), plans: Object.entries(repo.PLANS).map(([id, p]) => ({ id, ...p })) });
      if (path === "/admin/invites" && method === "POST") {
        const b = await jsonBody(req);
        const plan = b.plan ? String(b.plan) : null;
        if (plan && !repo.PLANS[plan]) throw fail(400, "Unknown plan");
        const app = b.application_id && /^[0-9a-f-]{36}$/.test(b.application_id) ? await repo.getApplication(db, b.application_id) : null;
        if (b.application_id && !app) throw fail(404, "Application not found");
        const shopName = String(b.shop_name || (app && app.shop_name) || "").trim().slice(0, 80);
        const token = randomBytes(18).toString("base64url");
        const row = await repo.createInvite(db, { tokenHash: tokenHash(token), tokenEnc: crypto.encrypt(token), shopName, plan, applicationId: app && app.id, createdBy: user.id });
        if (app && ["new", "contacted"].includes(app.status)) await repo.setApplicationStatus(db, app.id, "demo");
        return send(res, 200, { invite: { ...view(row), application: app ? { id: app.id, instagram: app.instagram, whatsapp: app.whatsapp } : null } });
      }
      if ((m = path.match(/^\/admin\/invites\/([0-9a-f-]{36})$/)) && method === "DELETE") {
        if (!(await repo.revokeInvite(db, m[1]))) throw fail(404, "Not found, or already used");
        return send(res, 200, { ok: true });
      }
    }
    if (path.startsWith("/admin/applications")) {
      if (!adminEmails.has(user.email)) throw fail(403, "Only Shopkeep admins can do this");
      if (path === "/admin/applications" && method === "GET") return send(res, 200, { applications: await repo.listApplications(db), statuses: repo.APPLICATION_STATUSES });
      if ((m = path.match(/^\/admin\/applications\/([0-9a-f-]{36})$/)) && method === "POST") {
        const b = await jsonBody(req);
        if (!repo.APPLICATION_STATUSES.includes(b.status)) throw fail(400, "Unknown status");
        const row = await repo.setApplicationStatus(db, m[1], b.status);
        if (!row) throw fail(404, "Not found");
        return send(res, 200, { application: row });
      }
    }

    if (path === "/me" && method === "GET")
      return send(res, 200, { user: { ...user, is_admin: adminEmails.has(user.email) }, shop: await shopView(shop), ai: ai ? { provider: ai.provider, model: ai.model } : null, instagram_available: ig.configured, instagram_mode: ig.mode });

    if (path === "/shop" && method === "PUT") {
      const b = await jsonBody(req);
      const settings = b.settings ? sanitizeSettings({ ...repo.defaultSettings(), ...shop.settings, ...b.settings }) : undefined;
      const prefix = b.order_prefix != null ? String(b.order_prefix).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || undefined : undefined;
      const updated = await repo.updateShop(db, sid, { name: b.name ? String(b.name).slice(0, 80) : undefined, settings, botEnabled: typeof b.bot_enabled === "boolean" ? b.bot_enabled : undefined, orderPrefix: prefix });
      emit(sid, "settings");
      return send(res, 200, { shop: await shopView(updated) });
    }

    if (path === "/shop/logo" && method === "GET") {
      const logo = await repo.getLogo(db, sid);
      if (!logo) throw fail(404, "No logo yet");
      res.writeHead(200, { "Content-Type": logo.mime, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" });
      return res.end(Buffer.from(logo.data, "base64"));
    }
    if (path === "/shop/logo" && method === "PUT") {
      const picture = Buffer.from(String((await jsonBody(req, 1_500_000)).data || ""), "base64");
      const mime = imageType(picture);
      if (!mime) throw fail(400, "Use a PNG, JPG or WebP picture for your logo");
      await repo.saveLogo(db, sid, { mime, data: picture.toString("base64") });
      emit(sid, "settings");
      return send(res, 200, { shop: await shopView(shop) });
    }
    if (path === "/shop/logo" && method === "DELETE") {
      await repo.deleteLogo(db, sid);
      emit(sid, "settings");
      return send(res, 200, { shop: await shopView(shop) });
    }

    if (path === "/stats" && method === "GET") {
      const [st, usage] = await Promise.all([repo.stats(db, sid), repo.usage(db, shop)]);
      return send(res, 200, { ...st, usage });
    }

    // products
    if (path === "/products" && method === "GET") return send(res, 200, { products: await repo.listProducts(db, sid) });
    if (path === "/products" && method === "POST") return send(res, 200, { product: await repo.saveProduct(db, sid, null, await jsonBody(req)) });
    // From a sheet: a product whose name already exists is updated, others are added.
    if (path === "/products/import" && method === "POST") {
      const rows = (await jsonBody(req, 2_000_000)).products;
      if (!Array.isArray(rows) || !rows.length) throw fail(400, "No products to import");
      if (rows.length > 1000) throw fail(400, "Import at most 1000 products at a time");
      const existing = new Map((await repo.listProducts(db, sid)).map((p) => [p.name.trim().toLowerCase(), p]));
      let added = 0, updated = 0;
      for (const row of rows) {
        const name = String(row?.name || "").trim();
        if (!name) continue;
        const old = existing.get(name.toLowerCase());
        const saved = await repo.saveProduct(db, sid, old ? old.id : null, { ...(old || {}), ...row });
        existing.set(name.toLowerCase(), saved);
        old ? updated++ : added++;
      }
      emit(sid, "products");
      return send(res, 200, { added, updated });
    }
    if ((m = path.match(/^\/products\/([0-9a-f-]{36})$/))) {
      if (method === "PUT") {
        const p = await repo.saveProduct(db, sid, m[1], await jsonBody(req));
        if (!p) throw fail(404, "Product not found");
        return send(res, 200, { product: p });
      }
      if (method === "DELETE") {
        await repo.deleteProduct(db, sid, m[1]);
        return send(res, 200, { ok: true });
      }
    }

    if ((m = path.match(/^\/products\/([0-9a-f-]{36})\/photos$/)) && method === "POST") {
      const picture = Buffer.from(String((await jsonBody(req, 3_000_000)).data || ""), "base64");
      const mime = imageType(picture);
      if (mime !== "image/png" && mime !== "image/jpeg") throw fail(400, "Use a PNG or JPG picture");
      const photo = await repo.addPhoto(db, sid, m[1], { mime, data: picture.toString("base64") });
      if (!photo) throw fail(400, `A product can have up to ${repo.MAX_PHOTOS} photos`);
      return send(res, 200, { photo: photo.id });
    }
    if ((m = path.match(/^\/products\/([0-9a-f-]{36})\/photos\/([0-9a-f-]{36})$/)) && method === "DELETE") {
      await repo.deletePhoto(db, sid, m[1], m[2]);
      return send(res, 200, { ok: true });
    }

    // conversations
    if (path === "/conversations" && method === "GET")
      return send(res, 200, { conversations: await repo.listConversations(db, sid, { filter: url.searchParams.get("filter") || "all" }) });
    if ((m = path.match(/^\/conversations\/([0-9a-f-]{36})(\/[a-z]+)?$/))) {
      const conv = await repo.getConversation(db, sid, m[1]);
      if (!conv) throw fail(404, "Conversation not found");
      const action = m[2];
      if (!action && method === "GET") {
        if (conv.unread) await repo.setConversation(db, conv.id, { unread: 0 });
        return send(res, 200, { conversation: { ...conv, unread: 0 }, messages: await repo.recentMessages(db, conv.id, 200), orders: await repo.ordersForConversation(db, sid, conv.id) });
      }
      if (action === "/reply" && method === "POST") {
        const text = String((await jsonBody(req)).text || "").trim().slice(0, 2000);
        if (!text) throw fail(400, "Type a message");
        await inbox.deliver(shop, conv, text, { sender: "staff" }).catch((err) => {
          throw fail(502, err.message);
        });
        await inbox.pauseBot(shop, conv);
        return send(res, 200, { ok: true });
      }
      if (action === "/bot" && method === "POST") {
        const b = await jsonBody(req);
        if (b.paused) await inbox.pauseBot(shop, conv);
        else await repo.setConversation(db, conv.id, { bot_paused_until: null });
        emit(sid, "conversation");
        return send(res, 200, { ok: true });
      }
      if (action === "/resolve" && method === "POST") {
        await repo.setConversation(db, conv.id, { needs_human: false });
        emit(sid, "conversation");
        return send(res, 200, { ok: true });
      }
    }

    // orders
    if (path === "/orders" && method === "GET") return send(res, 200, { orders: await repo.listOrders(db, sid, { status: url.searchParams.get("status") || null }) });
    if ((m = path.match(/^\/orders\/([0-9a-f-]{36})\/status$/)) && method === "POST") {
      const b = await jsonBody(req);
      const out = await inbox.changeOrderStatus(shop, m[1], String(b.status), { note: b.note ? String(b.note).slice(0, 300) : null, tracking: b.tracking ? String(b.tracking).slice(0, 200) : null, notify: b.notify !== false });
      return send(res, 200, out);
    }

    // leads & alerts
    if (path === "/leads" && method === "GET") return send(res, 200, { leads: await repo.listLeads(db, sid) });
    if ((m = path.match(/^\/leads\/([0-9a-f-]{36})$/)) && method === "POST") {
      const status = String((await jsonBody(req)).status);
      if (!["new", "contacted", "won", "lost"].includes(status)) throw fail(400, "Unknown status");
      return send(res, 200, { lead: await repo.setLeadStatus(db, sid, m[1], status) });
    }
    if (path === "/alerts" && method === "GET") return send(res, 200, { alerts: await repo.listAlerts(db, sid) });
    if (path === "/alerts/read" && method === "POST") {
      await repo.readAlerts(db, sid);
      return send(res, 200, { ok: true });
    }

    // test chat: talk to your own assistant before going live
    if (path === "/test-chat" && (method === "GET" || method === "POST")) {
      const conv = await repo.upsertConversation(db, sid, "test", `test:${user.id}`);
      if (method === "POST") {
        if (limited(req, "test", 20)) throw fail(429, "Slow down a little");
        if (!ai) throw fail(503, "No AI key is set on the server (GEMINI_API_KEY or ANTHROPIC_API_KEY)");
        const b = await jsonBody(req);
        const text = String(b.text || "").trim().slice(0, 1000);
        const attachments = b.shared_post_url ? [{ type: "share", url: String(b.shared_post_url).slice(0, 300) }] : [];
        if (!text && !attachments.length) throw fail(400, "Type a message");
        await inbox.receive({ shop, channel: "test", externalId: `test:${user.id}`, text, attachments, delayMs: 0 });
      }
      return send(res, 200, { conversation_id: conv.id, messages: await repo.recentMessages(db, conv.id, 100) });
    }
    if (path === "/test-chat/reset" && method === "POST") {
      await db.query("delete from conversations where shop_id = $1 and channel = 'test' and external_id = $2", [sid, `test:${user.id}`]);
      return send(res, 200, { ok: true });
    }

    // Instagram
    if (path === "/instagram/connect" && method === "POST") {
      if (!ig.configured) throw fail(503, "Instagram isn't set up on this server yet (META_APP_ID / META_APP_SECRET / META_CONFIG_ID)");
      const b = await jsonBody(req);
      return send(res, 200, { url: ig.authUrl(crypto.sign({ shop: sid, uid: user.id, ...(b.return_to === "setup" ? { ret: "setup" } : {}) }, 30 * 60)) });
    }
    if (path === "/instagram/account" && method === "POST") {
      const fresh = await repo.getShop(db, sid);
      if (!fresh.pending_ig_token_enc) throw fail(409, "Click Connect Instagram first");
      const b = await jsonBody(req);
      const token = crypto.decrypt(fresh.pending_ig_token_enc);
      const a = await ig.attach(token, b.ig_user_id).catch((err) => {
        throw fail(err.status || 502, err.message);
      });
      await repo.saveInstagram(db, sid, { igUserId: a.igUserId, username: a.username, tokenEnc: crypto.encrypt(token), expiresAt: null });
      log.log(`Instagram connected by ID: shop ${sid} → account ${a.igUserId} (@${a.username})`);
      await repo.setPendingInstagram(db, sid, null);
      emit(sid, "settings");
      return send(res, 200, { shop: await shopView(await repo.getShop(db, sid)) });
    }
    if (path === "/instagram/disconnect" && method === "POST") {
      await repo.deleteInstagram(db, sid);
      await repo.setPendingInstagram(db, sid, null);
      await repo.updateShop(db, sid, { botEnabled: false });
      emit(sid, "settings");
      return send(res, 200, { ok: true });
    }

    // Razorpay keys
    if (path === "/payments/razorpay" && method === "PUT") {
      const b = await jsonBody(req);
      const keyId = String(b.key_id || "").trim();
      const keySecret = String(b.key_secret || "").trim();
      const hookSecret = String(b.webhook_secret || "").trim() || webhookSecretFor(sid);
      if (!/^rzp_(test|live)_[A-Za-z0-9]+$/.test(keyId)) throw fail(400, "The key ID starts with rzp_live_ (or rzp_test_ for test keys)");
      if (!keySecret) throw fail(400, "Paste the key secret too");
      await rzp.checkKeys({ keyId, keySecret });
      await repo.savePaymentAccount(db, sid, { keyId, keySecretEnc: crypto.encrypt(keySecret), webhookSecretEnc: crypto.encrypt(hookSecret) });
      emit(sid, "settings");
      return send(res, 200, { shop: await shopView(shop) });
    }
    if (path === "/payments/razorpay" && method === "DELETE") {
      await repo.deletePaymentAccount(db, sid);
      emit(sid, "settings");
      return send(res, 200, { ok: true });
    }

    // live updates (Server-Sent Events)
    if (path === "/events" && method === "GET") {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive", "X-Accel-Buffering": "no" });
      res.write("retry: 3000\n\n");
      const onEvent = (kind) => res.write(`data: ${JSON.stringify({ kind })}\n\n`);
      bus.on(`shop:${sid}`, onEvent);
      const ping = setInterval(() => res.write(": ping\n\n"), 25_000);
      req.on("close", () => {
        clearInterval(ping);
        bus.off(`shop:${sid}`, onEvent);
      });
      return;
    }

    throw fail(404, "Not found");
  }

  // ── entry point ─────────────────────────────────────────────
  async function handle(req, res, url) {
    const p = url.pathname;
    const ours = p.startsWith("/api/v1/") || p === "/webhooks/instagram" || p.startsWith("/webhooks/razorpay/") || p === "/auth/instagram/callback" || /^\/auth\/google\/(start|callback)$/.test(p);
    if (!ours) return false;
    try {
      if (p === "/webhooks/instagram") await instagramWebhook(req, res, url);
      else if (p.startsWith("/webhooks/razorpay/") && req.method === "POST") await razorpayWebhook(req, res, p.split("/")[3]);
      else if (p === "/auth/instagram/callback") await instagramCallback(req, res, url);
      else if (p.startsWith("/auth/google/")) {
        if (!google.configured || req.method !== "GET") throw fail(404, "Not found");
        if (limited(req, "google", 30)) throw fail(429, "Too many attempts, wait a minute");
        if (p === "/auth/google/start") google.start(req, res, url);
        else await google.callback(req, res, url, (user) => sessionCookie(user, user.password_hash));
      }
      else if (p.startsWith("/api/v1/")) await api(req, res, url);
      else throw fail(404, "Not found");
    } catch (err) {
      if (!err.status || err.status >= 500) log.error(err);
      if (!res.headersSent) send(res, err.status || 500, { error: err.status ? err.message : "Something went wrong" });
    }
    return true;
  }

  // ── background jobs ─────────────────────────────────────────
  async function refreshTokens() {
    for (const acct of await repo.instagramDueForRefresh(db)) {
      try {
        const r = await ig.refresh(crypto.decrypt(acct.access_token_enc));
        await repo.updateInstagramToken(db, acct.shop_id, crypto.encrypt(r.token), r.expiresAt);
      } catch (err) {
        await repo.addAlert(db, acct.shop_id, { kind: "system", title: "Instagram connection needs renewing", body: "Open Settings and connect Instagram again. " + err.message.slice(0, 200) });
      }
    }
  }
  // Tell a shop once a month when it reaches 80% and 100% of its plan's conversations.
  // Shopkeep never stops replying; going over is a conversation about the plan.
  async function checkUsage() {
    const month = await repo.currentMonth(db);
    for (const s of await repo.listShopsWithUsage(db)) {
      if (!s.limit) continue;
      const plan = repo.PLANS[s.plan].label;
      const n = (v) => v.toLocaleString("en-IN");
      if (s.used >= s.limit && (await repo.markUsageAlert(db, s.id, month, 100))) {
        await repo.markUsageAlert(db, s.id, month, 80);
        await repo.addAlert(db, s.id, { kind: "system", title: `You've reached this month's ${n(s.limit)} conversations`, body: `${n(s.used)} so far on your ${plan} plan. Shopkeep keeps replying; we'll message you about the right plan for your shop.` });
        log.log(`Usage: ${s.name} reached 100% of ${plan} (${s.used}/${s.limit})`);
        emit(s.id, "alert");
      } else if (s.used >= s.limit * 0.8 && (await repo.markUsageAlert(db, s.id, month, 80))) {
        await repo.addAlert(db, s.id, { kind: "system", title: `You've used 80% of this month's conversations`, body: `${n(s.used)} of ${n(s.limit)} on your ${plan} plan. Shopkeep keeps replying even if you go over.` });
        log.log(`Usage: ${s.name} reached 80% of ${plan} (${s.used}/${s.limit})`);
        emit(s.id, "alert");
      }
    }
  }
  const jobs = [];
  if (config.jobs !== false) {
    const every = (ms, fn) => {
      const t = setInterval(() => fn().catch((err) => log.error("Job failed:", err)), ms);
      t.unref();
      jobs.push(t);
    };
    every(5 * 60_000, () => inbox.sweepUnpaid());
    every(6 * 3600_000, refreshTokens);
    every(60 * 60_000, checkUsage);
  }

  const stopMeter = aiMeter.on((ev) => repo.recordAiCall(db, ev).catch((err) => log.warn("Couldn't record AI usage:", err.message)));

  return {
    handle,
    inbox,
    checkUsage,
    close: () => {
      stopMeter();
      jobs.forEach(clearInterval);
      clearInterval(hitsTimer);
    },
  };
}

// Only known settings, with sane types, are stored.
// What a picture really is, from its first bytes. No SVG: it can carry scripts.
function imageType(b) {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

function sanitizeSettings(s) {
  const str = (v, n = 500) => String(v ?? "").slice(0, n);
  const num = (v) => Math.max(0, Math.round(Number(v) || 0));
  return {
    handle: str(s.handle, 60).replace(/^@/, ""),
    about: str(s.about, 600),
    location: str(s.location, 120),
    address: str(s.address, 300),
    phone: str(s.phone, 40),
    staff_hours: str(s.staff_hours, 80),
    delivery_fee: num(s.delivery_fee),
    free_delivery_above: num(s.free_delivery_above),
    cod_fee: num(s.cod_fee),
    delivery_time: str(s.delivery_time, 120),
    payments: { upi: !!(s.payments && s.payments.upi), cod: !!(s.payments && s.payments.cod) },
    returns_policy: str(s.returns_policy, 600),
    offers: str(s.offers, 600),
    faq: str(s.faq, 4000),
    bulk_orders: str(s.bulk_orders, 600),
    upi_id: str(s.upi_id, 80),
    holding_message: str(s.holding_message, 300),
    human_pause_hours: Math.min(168, num(s.human_pause_hours)),
    debounce_seconds: Math.min(20, num(s.debounce_seconds)),
  };
}
