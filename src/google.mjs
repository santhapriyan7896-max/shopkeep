// "Continue with Google" for shop owners and the admin panel (OpenID Connect, server flow).
//
//   /auth/google/start      → Google's sign-in page
//   /auth/google/callback   ← Google, with a one-time code
//
// Then one of:
//   known Google account                 → signed in
//   email that has a password account    → asks for that password once, then connects them.
//                                          Shopkeep never verified those emails, so linking
//                                          silently could open an account someone else made.
//   new                                  → asks for the shop's name (and invite code) and signs up
//
// What Google told us waits in a signed, HttpOnly cookie, so it's never in a URL and can't
// be finished in another browser.

import { randomBytes } from "node:crypto";
import * as repo from "./repo.mjs";

const COOKIE = "sk_google";
const MINUTES = 15;
const random = () => randomBytes(24).toString("base64url");

export const hasPassword = (hash) => /^scrypt\$/.test(String(hash));
/** Stands in for a password hash on accounts that only use Google; no password matches it. */
export const noPassword = () => `none$${random()}`;

export function makeGoogle({ db, config, crypto, publicUrl, fetchImpl, log }) {
  const { googleClientId: clientId, googleClientSecret: clientSecret } = config;
  const configured = !!(clientId && clientSecret);
  const adminUrl = config.adminUrl ? new URL(config.adminUrl) : null;

  // The admin panel may have its own address. Cookies don't cross addresses, so a sign-in
  // starts and ends on the one it began on.
  const place = (req) => {
    const own = !!adminUrl && String(req.headers.host || "").toLowerCase() === adminUrl.host;
    return { own, origin: own ? adminUrl.origin : publicUrl };
  };
  const cookie = (origin, value, minutes = MINUTES) => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${minutes * 60}${origin.startsWith("https://") ? "; Secure" : ""}`;
  const read = (req, type) => {
    const m = String(req.headers.cookie || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
    const data = m && crypto.verify(m[1]);
    return data && data.t === type ? data : null;
  };
  const redirect = (res, location, cookies = []) => {
    res.writeHead(302, { Location: location, "Cache-Control": "no-store", "Set-Cookie": cookies });
    res.end();
  };

  function start(req, res, url) {
    const { own, origin } = place(req);
    const toAdmin = own || url.searchParams.get("to") === "admin";
    const invite = url.searchParams.get("invite") || "";
    const flow = { t: "google-start", state: random(), nonce: random(), admin: toAdmin, home: own ? "/" : toAdmin ? "/admin/" : "/app/", invite: /^[\w-]{20,80}$/.test(invite) ? invite : "" };
    const q = new URLSearchParams({
      client_id: clientId,
      redirect_uri: `${origin}/auth/google/callback`,
      response_type: "code",
      scope: "openid email profile",
      state: flow.state,
      nonce: flow.nonce,
      prompt: "select_account",
    });
    redirect(res, `https://accounts.google.com/o/oauth2/v2/auth?${q}`, [cookie(origin, crypto.sign(flow, MINUTES * 60))]);
  }

  // The ID token comes straight from Google over HTTPS in exchange for our secret, so its
  // signature needs no separate check; who it's for, and which sign-in, still do.
  async function identify(code, redirectUri, nonce) {
    const r = await fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" }).toString(),
      signal: AbortSignal.timeout(15_000),
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok || !body.id_token) throw new Error(`token request refused: ${r.status} ${body.error || ""} ${body.error_description || ""}`.trim());
    const c = JSON.parse(Buffer.from(String(body.id_token).split(".")[1] || "", "base64url").toString("utf8"));
    if (!["https://accounts.google.com", "accounts.google.com"].includes(c.iss)) throw new Error("ID token isn't from Google");
    if (c.aud !== clientId) throw new Error("ID token is for another app");
    if (!(Number(c.exp) > Date.now() / 1000)) throw new Error("ID token has expired");
    if (c.nonce !== nonce) throw new Error("ID token is from another sign-in");
    if (!c.sub || !c.email || String(c.email_verified) !== "true") throw new Error("Google hasn't verified this email");
    return { sub: String(c.sub), email: String(c.email).trim().toLowerCase(), name: String(c.name || "").slice(0, 80) };
  }

  /** `signIn(user)` gives the session cookie for a user row. */
  async function callback(req, res, url, signIn) {
    const { origin } = place(req);
    const flow = read(req, "google-start");
    const done = cookie(origin, "", 0);
    // Only fixed words go back to the page, which has the text for each.
    const back = (word, cookies = [done]) => redirect(res, `${flow ? flow.home : "/app/"}#google=${word}`, cookies);
    if (!flow || url.searchParams.get("state") !== flow.state) return back("expired");
    if (url.searchParams.get("error")) return back("cancelled");
    let who;
    try {
      who = await identify(url.searchParams.get("code") || "", `${origin}/auth/google/callback`, flow.nonce);
    } catch (err) {
      log.error("Google sign-in failed:", err.message);
      return back("failed");
    }
    const known = await repo.findUserByGoogle(db, who.sub);
    if (known) return redirect(res, flow.home, [done, signIn(known)]);
    const same = await repo.findUserByEmail(db, who.email);
    if (same && !hasPassword(same.password_hash)) return back("other");
    if (!same && flow.admin) return back("noaccount");
    const pending = { t: "google-pending", step: same ? "link" : "signup", ...who, invite: flow.invite };
    return back(pending.step, [cookie(origin, crypto.sign(pending, MINUTES * 60))]);
  }

  return {
    configured,
    start,
    callback,
    /** Who is half-way through: { step, sub, email, name, invite }, or null. */
    pending: (req) => read(req, "google-pending"),
    clear: (req) => cookie(place(req).origin, "", 0),
  };
}
