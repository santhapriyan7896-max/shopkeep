// All reads and writes, as plain SQL. Every function takes `db` (or a transaction `t`)
// first, and every query is scoped by shop_id so one shop can never see another's data.

import { PLANS, TRIAL_DAYS, addDays, billingOf, indiaDate, nextDue } from "./billing.mjs";
export { PLANS };

const J = (v) => JSON.stringify(v ?? null);

// ── users & shops ─────────────────────────────────────────────
export const findUserByEmail = (db, email) => db.one("select * from users where email = $1", [String(email).trim().toLowerCase()]);
export const findUserByGoogle = (db, sub) => db.one("select * from users where google_sub = $1", [sub]);
export const linkGoogle = (db, id, sub) => db.query("update users set google_sub = $2 where id = $1", [id, sub]);
export const getUser = (db, id) => db.one("select id, email, name, created_at from users where id = $1", [id]);
export const getUserAuth = (db, id) => db.one("select id, email, password_hash from users where id = $1", [id]);
export const setPassword = (db, id, passwordHash) => db.query("update users set password_hash = $2 where id = $1", [id, passwordHash]);

// With inviteHash, the invite is claimed in the same transaction: if it was already
// used or has expired, nothing is created.
export async function createAccount(db, { email, passwordHash, name, shopName, inviteHash, googleSub = null }) {
  return db.tx(async (t) => {
    let invite = null;
    if (inviteHash) {
      invite = await t.one("update invites set used_at = now() where token_hash = $1 and used_at is null and expires_at > now() returning *", [inviteHash]);
      if (!invite) throw Object.assign(new Error("This invite link has already been used or has expired. Ask Shopkeep for a new one."), { status: 410 });
    }
    const user = await t.one("insert into users (email, password_hash, name, google_sub) values ($1, $2, $3, $4) returning id, email, name", [String(email).trim().toLowerCase(), passwordHash, name || "", googleSub]);
    const prefix = (shopName.replace(/[^a-z0-9]/gi, "").slice(0, 4) || "SK").toUpperCase();
    const shop = await t.one("insert into shops (name, order_prefix, settings) values ($1, $2, $3::text::jsonb) returning *", [shopName, prefix, J(defaultSettings())]);
    await t.query("insert into shop_members (shop_id, user_id, role) values ($1, $2, 'owner')", [shop.id, user.id]);
    if (invite) {
      await t.query("update invites set used_by = $2 where id = $1", [invite.id, user.id]);
      // An invite with a plan starts the free trial; the first payment is due when it ends.
      if (invite.plan) await t.query("update shops set plan = $2, due_on = $3, on_trial = true where id = $1", [shop.id, invite.plan, addDays(indiaDate(), TRIAL_DAYS)]);
      if (invite.application_id) await t.query("update applications set status = 'trial', updated_at = now() where id = $1 and status in ('new','contacted','demo')", [invite.application_id]);
    }
    return { user, shop, invite };
  });
}

export function defaultSettings() {
  return {
    handle: "",
    about: "",
    location: "",
    address: "",
    phone: "",
    staff_hours: "9 AM – 9 PM",
    delivery_fee: 0,
    free_delivery_above: 0,
    cod_fee: 0,
    delivery_time: "3–6 days across India",
    payments: { upi: true, cod: true },
    returns_policy: "",
    offers: "",
    faq: "",
    bulk_orders: "",
    upi_id: "",
    human_pause_hours: 12,
    debounce_seconds: 4,
  };
}

export const shopForUser = (db, userId) =>
  db.one("select s.*, m.role from shops s join shop_members m on m.shop_id = s.id where m.user_id = $1 order by s.created_at limit 1", [userId]);
// Everything a signed-in request needs, in one round trip: the user, their password
// hash (to check the session is still valid) and their first shop.
export async function sessionFor(db, userId) {
  const row = await db.one(
    `select u.id as u_id, u.email as u_email, u.name as u_name, u.created_at as u_created_at, u.password_hash as u_password_hash, u.google_sub as u_google_sub, s.*, m.role
       from users u
       left join lateral (select sm.shop_id, sm.role from shop_members sm join shops s2 on s2.id = sm.shop_id where sm.user_id = u.id order by s2.created_at limit 1) m on true
       left join shops s on s.id = m.shop_id
      where u.id = $1`,
    [userId],
  );
  if (!row) return null;
  const { u_id, u_email, u_name, u_created_at, u_password_hash, u_google_sub, ...shop } = row;
  return { user: { id: u_id, email: u_email, name: u_name, created_at: u_created_at, google: !!u_google_sub }, passwordHash: u_password_hash, shop: shop.id ? shop : null };
}
export const getShop = (db, id) => db.one("select * from shops where id = $1", [id]);

export async function updateShop(db, id, { name, settings, botEnabled, orderPrefix }) {
  return db.one(
    `update shops set name = coalesce($2, name), settings = coalesce($3::text::jsonb, settings),
       bot_enabled = coalesce($4, bot_enabled), order_prefix = coalesce($5, order_prefix)
     where id = $1 returning *`,
    [id, name ?? null, settings ? J(settings) : null, botEnabled ?? null, orderPrefix ?? null],
  );
}

// ── logo ──────────────────────────────────────────────────────
export const getLogo = (db, shopId) => db.one("select mime, data, updated_at from shop_logos where shop_id = $1", [shopId]);
export const getLogoDate = async (db, shopId) => (await db.one("select updated_at from shop_logos where shop_id = $1", [shopId]))?.updated_at ?? null;
export const saveLogo = (db, shopId, { mime, data }) =>
  db.query(
    `insert into shop_logos (shop_id, mime, data) values ($1, $2, $3)
     on conflict (shop_id) do update set mime = excluded.mime, data = excluded.data, updated_at = now()`,
    [shopId, mime, data],
  );
export const deleteLogo = (db, shopId) => db.query("delete from shop_logos where shop_id = $1", [shopId]);

// ── connected accounts ────────────────────────────────────────
export const getInstagram = (db, shopId) => db.one("select * from instagram_accounts where shop_id = $1", [shopId]);
export const getInstagramByAccount = (db, igUserId) => db.one("select * from instagram_accounts where ig_user_id = $1", [igUserId]);
export async function saveInstagram(db, shopId, { igUserId, username, tokenEnc, expiresAt }) {
  return db.tx(async (t) => {
    // An Instagram account can belong to one shop only; reconnecting moves it.
    await t.query("delete from instagram_accounts where ig_user_id = $1 and shop_id <> $2", [igUserId, shopId]);
    return t.one(
      `insert into instagram_accounts (shop_id, ig_user_id, username, access_token_enc, token_expires_at) values ($1, $2, $3, $4, $5)
       on conflict (shop_id) do update set ig_user_id = excluded.ig_user_id, username = excluded.username,
         access_token_enc = excluded.access_token_enc, token_expires_at = excluded.token_expires_at, connected_at = now()
       returning *`,
      [shopId, igUserId, username, tokenEnc, expiresAt],
    );
  });
}
export const updateInstagramToken = (db, shopId, tokenEnc, expiresAt) =>
  db.query("update instagram_accounts set access_token_enc = $2, token_expires_at = $3 where shop_id = $1", [shopId, tokenEnc, expiresAt]);
export const deleteInstagram = (db, shopId) => db.query("delete from instagram_accounts where shop_id = $1", [shopId]);
export const setPendingInstagram = (db, shopId, tokenEnc) =>
  db.query("update shops set pending_ig_token_enc = $2, pending_ig_at = case when $2::text is null then null else now() end where id = $1", [shopId, tokenEnc]);
export const instagramDueForRefresh = (db) =>
  db.query("select * from instagram_accounts where token_expires_at < now() + interval '15 days' and connected_at < now() - interval '1 day'");

export const getPaymentAccount = (db, shopId) => db.one("select * from payment_accounts where shop_id = $1", [shopId]);
export const savePaymentAccount = (db, shopId, { keyId, keySecretEnc, webhookSecretEnc }) =>
  db.one(
    `insert into payment_accounts (shop_id, key_id, key_secret_enc, webhook_secret_enc) values ($1, $2, $3, $4)
     on conflict (shop_id) do update set key_id = excluded.key_id, key_secret_enc = excluded.key_secret_enc,
       webhook_secret_enc = excluded.webhook_secret_enc, updated_at = now()
     returning shop_id, key_id, updated_at`,
    [shopId, keyId, keySecretEnc, webhookSecretEnc],
  );
export const deletePaymentAccount = (db, shopId) => db.query("delete from payment_accounts where shop_id = $1", [shopId]);

// ── products ──────────────────────────────────────────────────
// Each product comes with `photos`: the ids of its pictures, oldest first.
export const listProducts = (db, shopId, { activeOnly = false } = {}) =>
  db.query(
    `select p.*, coalesce((select jsonb_agg(f.id order by f.created_at) from product_photos f where f.product_id = p.id), '[]'::jsonb) as photos
     from products p where p.shop_id = $1 ${activeOnly ? "and p.active" : ""} order by p.sort, p.created_at`,
    [shopId],
  );
export const getProduct = (db, shopId, id) => db.one("select * from products where shop_id = $1 and id = $2", [shopId, id]);

export function cleanProduct(p) {
  const num = (v) => Math.max(0, Math.round(Number(v) || 0));
  const prices = {};
  for (const [k, v] of Object.entries(p.prices || {})) if (String(k).trim()) prices[String(k).trim().toLowerCase().slice(0, 30)] = num(v);
  if (!Object.keys(prices).length) prices.standard = num(p.price);
  const sizes = {};
  for (const [k, v] of Object.entries(p.sizes || {})) if (String(k).trim()) sizes[String(k).trim().slice(0, 20)] = num(v);
  const list = (v) => (Array.isArray(v) ? v : String(v || "").split(/[,\n]/)).map((s) => String(s).trim()).filter(Boolean).slice(0, 30);
  return {
    name: String(p.name || "").trim().slice(0, 120),
    category: String(p.category || "").trim().slice(0, 60),
    description: String(p.description || "").trim().slice(0, 1000),
    prices,
    sizes,
    // Units left when there are no sizes; null = not counted.
    stock: Object.keys(sizes).length || p.stock === "" || p.stock == null ? null : Math.min(num(p.stock), 1_000_000),
    keywords: list(p.keywords),
    post_urls: list(p.post_urls),
    personalization_price: p.personalization_price === "" || p.personalization_price == null ? null : num(p.personalization_price),
    active: p.active !== false,
    sort: Number(p.sort) || 0,
  };
}

// `input.seen` = { sizes, stock } as they were on the owner's screen. With it, stock is saved as the
// change the owner made, so orders that came in meanwhile still count: 5 seen, 15 typed, 1 sold → 14.
export async function saveProduct(db, shopId, id, input) {
  const p = cleanProduct(input);
  if (!p.name) throw Object.assign(new Error("Product name is required"), { status: 400 });
  const vals = () => [p.name, p.category, p.description, J(p.prices), J(p.sizes), J(p.keywords), J(p.post_urls), p.personalization_price, p.active, p.sort, p.stock];
  if (id)
    return db.tx(async (t) => {
      const now = await t.one("select sizes, stock from products where shop_id = $1 and id = $2 for update", [shopId, id]);
      if (!now) return null;
      if (input.stock === undefined && !Object.keys(p.sizes).length) p.stock = now.stock; // from a page that doesn't know about it
      if (input.seen) {
        const seen = cleanProduct(input.seen);
        const merge = (left, was, current) => (left == null || was == null || current == null ? left : Math.max(0, current + left - was));
        for (const k of Object.keys(p.sizes)) p.sizes[k] = merge(p.sizes[k], seen.sizes[k], now.sizes[k]);
        p.stock = merge(p.stock, seen.stock, now.stock);
      }
      return t.one(
        `update products set name=$3, category=$4, description=$5, prices=$6::text::jsonb, sizes=$7::text::jsonb, keywords=$8::text::jsonb,
           post_urls=$9::text::jsonb, personalization_price=$10, active=$11, sort=$12, stock=$13, updated_at=now()
         where shop_id = $1 and id = $2 returning *`,
        [shopId, id, ...vals()],
      );
    });
  return db.one(
    `insert into products (shop_id, name, category, description, prices, sizes, keywords, post_urls, personalization_price, active, sort, stock)
     values ($1, $2, $3, $4, $5::text::jsonb, $6::text::jsonb, $7::text::jsonb, $8::text::jsonb, $9, $10, $11, $12) returning *`,
    [shopId, ...vals()],
  );
}
export const deleteProduct = (db, shopId, id) => db.query("delete from products where shop_id = $1 and id = $2", [shopId, id]);

// ── product photos ────────────────────────────────────────────
export const MAX_PHOTOS = 5; // per product
export const photoPath = (id) => `/api/v1/photos/${id}`;
export const getPhoto = (db, id) => db.one("select mime, data from product_photos where id = $1", [id]);
// Returns the new photo, or null if the product already has MAX_PHOTOS. The row lock keeps
// two uploads at once from going over the limit.
export const addPhoto = (db, shopId, productId, { mime, data }) =>
  db.tx(async (t) => {
    if (!(await t.one("select id from products where shop_id = $1 and id = $2 for update", [shopId, productId]))) throw Object.assign(new Error("Product not found"), { status: 404 });
    const { n } = await t.one("select count(*)::int as n from product_photos where product_id = $1", [productId]);
    if (n >= MAX_PHOTOS) return null;
    return t.one("insert into product_photos (shop_id, product_id, mime, data) values ($1, $2, $3, $4) returning id", [shopId, productId, mime, data]);
  });
export const deletePhoto = (db, shopId, productId, id) =>
  db.query("delete from product_photos where shop_id = $1 and product_id = $2 and id = $3", [shopId, productId, id]);

// What to say when there are fewer than `quantity` left, or "" if there are enough or it isn't counted.
export function stockProblem({ sizes, stock }, size, quantity) {
  const left = size ? sizes?.[size] : stock;
  if (left == null || left >= quantity) return "";
  if (left === 0) return size ? `${size} is sold out` : "It is sold out";
  return `Only ${left} left${size ? ` in ${size}` : ""}`;
}

// Changes stock by delta (negative = sold), for one size or for a product without sizes. Never below zero.
export async function adjustStock(t, shopId, productId, size, delta) {
  if (!productId) return;
  if (!size) return void (await t.query("update products set stock = greatest(0, stock + $3::int), updated_at = now() where shop_id = $1 and id = $2 and stock is not null", [shopId, productId, delta]));
  await t.query(
    `update products set sizes = jsonb_set(sizes, array[$3::text], to_jsonb(greatest(0, coalesce((sizes->>$3)::int, 0) + $4::int))), updated_at = now()
     where shop_id = $1 and id = $2 and sizes ? $3`,
    [shopId, productId, size, delta],
  );
}

// ── conversations & messages ─────────────────────────────────
export async function upsertConversation(db, shopId, channel, externalId) {
  return db.one(
    `insert into conversations (shop_id, channel, external_id) values ($1, $2, $3)
     on conflict (shop_id, channel, external_id) do update set external_id = excluded.external_id
     returning *`,
    [shopId, channel, externalId],
  );
}
export const getConversation = (db, shopId, id) => db.one("select * from conversations where shop_id = $1 and id = $2", [shopId, id]);
export const setConversation = (db, id, fields) => {
  const keys = Object.keys(fields);
  return db.one(`update conversations set ${keys.map((k, i) => `${k} = $${i + 2}`).join(", ")} where id = $1 returning *`, [id, ...keys.map((k) => fields[k])]);
};

export async function listConversations(db, shopId, { filter = "all", limit = 100 } = {}) {
  const where = filter === "needs_human" ? "and c.needs_human" : filter === "unread" ? "and c.unread > 0" : "";
  return db.query(
    `select c.*, (select text from messages m where m.conversation_id = c.id order by m.id desc limit 1) as last_text,
            (select sender from messages m where m.conversation_id = c.id order by m.id desc limit 1) as last_sender
     from conversations c where c.shop_id = $1 ${where} order by c.last_message_at desc limit $2`,
    [shopId, limit],
  );
}

// Returns the new row, or null if this Instagram message id was already stored (retries).
export async function addMessage(db, { shopId, conversationId, direction, sender, text, attachments = [], externalId = null }) {
  const row = await db.one(
    `insert into messages (shop_id, conversation_id, direction, sender, text, attachments, external_id)
     values ($1, $2, $3, $4, $5, $6::text::jsonb, $7) on conflict (external_id) do nothing returning *`,
    [shopId, conversationId, direction, sender, text || "", J(attachments), externalId],
  );
  if (row)
    await db.query(
      `update conversations set last_message_at = now()
         ${sender === "customer" ? ", last_customer_message_at = now(), unread = unread + 1" : ""}
       where id = $1`,
      [conversationId],
    );
  return row;
}
export const setMessageExternalId = (db, id, externalId) => db.query("update messages set external_id = $2 where id = $1", [id, externalId]);
export const recentMessages = (db, conversationId, limit = 40) =>
  db.query("select * from (select * from messages where conversation_id = $1 order by id desc limit $2) x order by id", [conversationId, limit]);

// ── orders ────────────────────────────────────────────────────
// Throws an error with `outOfStock` if there isn't enough left. The row lock means two customers can't both get the last one.
export async function createOrder(db, shopId, o) {
  return db.tx(async (t) => {
    const product = await t.one("select sizes, stock from products where shop_id = $1 and id = $2 for update", [shopId, o.productId]);
    const problem = product && stockProblem(product, o.size, o.quantity);
    if (problem) throw Object.assign(new Error(problem), { outOfStock: true });
    const seq = await t.one("update shops set order_seq = order_seq + 1 where id = $1 returning order_seq, order_prefix", [shopId]);
    const number = `${seq.order_prefix}-${seq.order_seq}`;
    const order = await t.one(
      `insert into orders (shop_id, number, conversation_id, product_id, product_name, version, size, quantity, personalization,
         item_total, delivery_fee, cod_fee, total, payment, status, customer_name, phone, address, pincode, checks, history)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20::text::jsonb,$21::text::jsonb) returning *`,
      [shopId, number, o.conversationId, o.productId, o.productName, o.version, o.size, o.quantity, o.personalization,
        o.itemTotal, o.deliveryFee, o.codFee, o.total, o.payment, o.status, o.customerName, o.phone, o.address, o.pincode,
        J(o.checks || {}), J([{ at: new Date().toISOString(), text: o.historyText || "Order placed on Instagram" }])],
    );
    await adjustStock(t, shopId, o.productId, o.size, -o.quantity);
    return order;
  });
}
export const getOrder = (db, shopId, id) => db.one("select * from orders where shop_id = $1 and id = $2", [shopId, id]);
export const findOrderByLink = (db, shopId, linkId) => db.one("select * from orders where shop_id = $1 and payment_link_id = $2", [shopId, linkId]);
export const ordersForConversation = (db, shopId, conversationId) =>
  db.query("select * from orders where shop_id = $1 and conversation_id = $2 order by created_at desc limit 10", [shopId, conversationId]);
export async function listOrders(db, shopId, { status, limit = 200 } = {}) {
  if (status === "open") return db.query("select * from orders where shop_id = $1 and status in ('awaiting_payment','review','paid','confirmed') order by created_at desc limit $2", [shopId, limit]);
  if (status) return db.query("select * from orders where shop_id = $1 and status = $2 order by created_at desc limit $3", [shopId, status, limit]);
  return db.query("select * from orders where shop_id = $1 order by created_at desc limit $2", [shopId, limit]);
}

// Moves an order to a new status (only from the allowed previous ones), with a history line.
// Returns the updated order, or null if it wasn't in an allowed state (already done).
export async function moveOrder(db, shopId, id, { to, from, note, extra = {} }) {
  return db.tx(async (t) => {
    const keys = Object.keys(extra);
    const sets = keys.map((k, i) => `, ${k} = $${i + 6}`).join("");
    const row = await t.one(
      `update orders set status = $3, updated_at = now(),
         history = history || jsonb_build_array(jsonb_build_object('at', now(), 'text', $4::text)) ${sets}
       where shop_id = $1 and id = $2 and status = any(string_to_array($5, ',')) returning *`,
      [shopId, id, to, note, [].concat(from).join(","), ...keys.map((k) => extra[k])],
    );
    if (row && to === "cancelled") await adjustStock(t, shopId, row.product_id, row.size, row.quantity);
    return row;
  });
}

export const markReminded = (db, id) => db.query("update orders set reminded_at = now() where id = $1", [id]);
export const unpaidOrders = (db) => db.query("select * from orders where status = 'awaiting_payment' and created_at < now() - interval '30 minutes'");

// ── leads, alerts ─────────────────────────────────────────────
export const addLead = (db, shopId, conversationId, data) =>
  db.one("insert into leads (shop_id, conversation_id, data) values ($1, $2, $3::text::jsonb) returning *", [shopId, conversationId, J(data)]);
export const listLeads = (db, shopId) => db.query("select * from leads where shop_id = $1 order by created_at desc limit 200", [shopId]);
export const setLeadStatus = (db, shopId, id, status) => db.one("update leads set status = $3 where shop_id = $1 and id = $2 returning *", [shopId, id, status]);

export const addAlert = (db, shopId, { kind, title, body = "", conversationId = null, orderId = null }) =>
  db.one("insert into alerts (shop_id, kind, title, body, conversation_id, order_id) values ($1,$2,$3,$4,$5,$6) returning *", [shopId, kind, title, body, conversationId, orderId]);
export const listAlerts = (db, shopId) => db.query("select * from alerts where shop_id = $1 order by id desc limit 50", [shopId]);
export const readAlerts = (db, shopId) => db.query("update alerts set read = true where shop_id = $1 and not read", [shopId]);

export async function stats(db, shopId) {
  return db.one(
    `select
       (select count(*)::int from orders where shop_id = $1 and created_at > now() - interval '24 hours') as orders_24h,
       (select coalesce(sum(total), 0)::int from orders where shop_id = $1 and status in ('paid','confirmed','shipped','delivered') and created_at > now() - interval '24 hours') as revenue_24h,
       (select count(*)::int from orders where shop_id = $1 and status = 'review') as to_review,
       (select count(*)::int from orders where shop_id = $1 and status = 'awaiting_payment') as awaiting_payment,
       (select count(*)::int from conversations where shop_id = $1 and needs_human) as needs_human,
       (select count(*)::int from messages where shop_id = $1 and sender = 'customer' and created_at > now() - interval '24 hours') as messages_24h,
       (select count(*)::int from leads where shop_id = $1 and status = 'new') as new_leads,
       (select count(*)::int from products where shop_id = $1) as products`,
    [shopId],
  );
}

// Sales for the last `days` days (India time, today included), and the same number of days before that.
// Only paid or confirmed orders count, on the day they were placed. Orders from the test chat don't.
export async function analytics(db, shopId, days) {
  const day = (column) => `(${column} at time zone 'Asia/Kolkata')::date`;
  const since = (n) => `(${INDIA_TODAY} - ${n}::int + 1)::timestamp at time zone 'Asia/Kolkata'`;
  const sold = `o.shop_id = $1 and o.status in ('paid','confirmed','shipped','delivered') and o.history->0->>'text' is distinct from 'Placed in the test chat'`;
  const [daily, before, customers, products] = await Promise.all([
    db.query(
      `select to_char(d.day, 'YYYY-MM-DD') as day, count(o.id)::int as orders, coalesce(sum(o.total), 0)::int as sales
         from (select ${INDIA_TODAY} - n as day from generate_series(0, $2::int - 1) n) d
         left join orders o on ${sold} and o.created_at >= ${since("$2")} and ${day("o.created_at")} = d.day
        group by d.day order by d.day`,
      [shopId, days],
    ),
    db.one(
      `select count(*)::int as orders, coalesce(sum(o.total), 0)::int as sales from orders o
        where ${sold} and o.created_at >= ${since("($2::int * 2)")} and o.created_at < ${since("$2")}`,
      [shopId, days],
    ),
    db.one(
      `select count(distinct m.conversation_id)::int as n from messages m join conversations c on c.id = m.conversation_id
        where m.shop_id = $1 and m.sender = 'customer' and c.channel = 'instagram' and m.created_at >= ${since("$2")}`,
      [shopId, days],
    ),
    db.query(
      `select coalesce(p.name, o.product_name) as name, sum(o.quantity)::int as sold, sum(o.item_total)::int as sales
         from orders o left join products p on p.id = o.product_id
        where ${sold} and o.created_at >= ${since("$2")}
        group by 1 order by sales desc, name limit 5`,
      [shopId, days],
    ),
  ]);
  const total = (key) => daily.reduce((sum, d) => sum + d[key], 0);
  return { days, sales: total("sales"), orders: total("orders"), customers: customers.n, before, daily, products };
}

// ── founding-spot applications (landing page) ─────────────────
export const APPLICATION_STATUSES = ["new", "contacted", "demo", "trial", "paying", "not a fit"];
export const saveApplication = (db, a) =>
  db.one(
    `insert into applications (shop_name, instagram, whatsapp, sells, dms_per_day, city) values ($1,$2,$3,$4,$5,$6)
     on conflict (instagram) do update set shop_name = excluded.shop_name, whatsapp = excluded.whatsapp, sells = excluded.sells,
       dms_per_day = excluded.dms_per_day, city = excluded.city, source = 'website', updated_at = now()
     returning id`,
    [a.shopName, a.instagram, a.whatsapp, a.sells, a.dmsPerDay, a.city],
  );
export const listApplications = (db) => db.query("select * from applications order by created_at desc limit 500");
const setFields = (db, table, id, fields) => {
  const keys = Object.keys(fields); // callers pass fixed column names, never user input
  return db.one(`update ${table} set ${keys.map((k, i) => `${k} = $${i + 2}`).join(", ")} where id = $1 returning *`, [id, ...keys.map((k) => fields[k])]);
};
export const updateApplication = (db, id, fields) => setFields(db, "applications", id, { ...fields, updated_at: new Date() });
export const deleteApplication = (db, id) => db.one("delete from applications where id = $1 returning id", [id]);
// Adds leads by hand or from a sheet. One per Instagram handle: existing ones are left alone.
// created_at counts down by a millisecond so the sheet's order is kept (newest first).
export const addApplications = (db, list) =>
  db.tx(async (t) => {
    let added = 0;
    for (const [i, a] of list.entries())
      if (
        await t.one(
          `insert into applications (shop_name, instagram, whatsapp, sells, city, status, notes, next_on, source, created_at)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9, now() - ($10::int * interval '1 millisecond')) on conflict (instagram) do nothing returning id`,
          [a.shop_name, a.instagram, a.whatsapp, a.sells, a.city, a.status, a.notes, a.next_on, a.source, i],
        )
      )
        added++;
    return added;
  });
export const setApplicationStatus = (db, id, status) =>
  db.one("update applications set status = $2, updated_at = now() where id = $1 returning *", [id, status]);

// ── invite links ──────────────────────────────────────────────
export const createInvite = (db, { tokenHash, tokenEnc, shopName, plan, applicationId, createdBy, days = 14 }) =>
  db.one(
    `insert into invites (token_hash, token_enc, shop_name, plan, application_id, created_by, expires_at)
     values ($1, $2, $3, $4, $5, $6, now() + ($7::int * interval '1 day')) returning *`,
    [tokenHash, tokenEnc, shopName || "", plan || null, applicationId || null, createdBy || null, days],
  );
export const findInvite = (db, tokenHash) => db.one("select * from invites where token_hash = $1", [tokenHash]);
export const listInvites = (db) =>
  db.query(
    `select i.*, u.email as used_by_email, a.instagram as application_instagram, a.whatsapp as application_whatsapp
       from invites i left join users u on u.id = i.used_by left join applications a on a.id = i.application_id
      order by i.created_at desc limit 100`,
  );
export const revokeInvite = (db, id) => db.one("update invites set expires_at = now() where id = $1 and used_at is null returning *", [id]);
export const getApplication = (db, id) => db.one("select * from applications where id = $1", [id]);

// ── server-wide values ────────────────────────────────────────
export const getState = (db, key) => db.one("select value from app_state where key = $1", [key]).then((r) => (r ? r.value : null));
export const setState = (db, key, value) =>
  db.query("insert into app_state (key, value) values ($1, $2::text::jsonb) on conflict (key) do update set value = excluded.value, updated_at = now()", [key, JSON.stringify(value)]);

// ── AI requests per day ───────────────────────────────────────
const INDIA_TODAY = "(now() at time zone 'Asia/Kolkata')::date";
export const recordAiCall = (db, { source, model, ok, status }) =>
  db.query(
    `insert into ai_usage (day, source, model, requests, errors, limit_hits) values (${INDIA_TODAY}, $1, $2, 1, $3, $4)
     on conflict (day, source, model) do update set requests = ai_usage.requests + 1, errors = ai_usage.errors + excluded.errors, limit_hits = ai_usage.limit_hits + excluded.limit_hits`,
    [String(source).slice(0, 20), String(model || "?").slice(0, 80), ok ? 0 : 1, status === 429 ? 1 : 0],
  );
export const aiUsage = (db, days = 7) =>
  db.query(
    `select to_char(day, 'YYYY-MM-DD') as day, source, model, requests, errors, limit_hits from ai_usage
      where day > ${INDIA_TODAY} - $1::int order by day desc, requests desc`,
    [days],
  );

// ── plans and monthly usage ───────────────────────────────────
// A "conversation" is one customer chatting within 24 hours: a customer message
// starts a new one when that customer hadn't written for more than 24 hours.
// Months follow India time. Test-chat messages don't count.
const MONTH_START = "date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'";
const USAGE_SQL = (where) => `
  with m as (
    select m.shop_id, m.created_at,
           lag(m.created_at) over (partition by m.conversation_id order by m.created_at) as prev
    from messages m join conversations c on c.id = m.conversation_id
    where m.sender = 'customer' and c.channel = 'instagram'
      and m.created_at >= ${MONTH_START} - interval '24 hours' ${where}
  )
  select shop_id, count(*)::int as used from m
  where created_at >= ${MONTH_START} and (prev is null or created_at - prev > interval '24 hours')
  group by shop_id`;
export const currentMonth = async (db) => (await db.one("select to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM') as m")).m;

export async function usage(db, shop) {
  const row = await db.one(USAGE_SQL("and m.shop_id = $1"), [shop.id]);
  const plan = PLANS[shop.plan] || null;
  return { plan: shop.plan || null, plan_label: plan ? plan.label : null, limit: plan ? plan.limit : null, used: row ? row.used : 0 };
}
export async function listShopsWithUsage(db) {
  const shops = await db.query(
    `select s.id, s.name, s.plan, s.bot_enabled, s.created_at, u.email, i.username as instagram,
            s.due_on, s.on_trial, s.paused_by_admin, s.subscription_id, s.subscription_status, s.admin_notes, s.owner_whatsapp,
            coalesce(nullif(s.owner_whatsapp, ''), nullif(a.whatsapp, ''), '') as whatsapp,
            (select max(c.last_customer_message_at) from conversations c where c.shop_id = s.id and c.channel = 'instagram') as last_customer_at
     from shops s
     left join lateral (select us.email from shop_members sm join users us on us.id = sm.user_id where sm.shop_id = s.id order by (sm.role = 'owner') desc limit 1) u on true
     left join instagram_accounts i on i.shop_id = s.id
     left join lateral (select ap.whatsapp from shop_members sm join invites inv on inv.used_by = sm.user_id join applications ap on ap.id = inv.application_id where sm.shop_id = s.id limit 1) a on true
     order by s.created_at desc limit 500`,
  );
  const used = new Map((await db.query(USAGE_SQL(""))).map((r) => [r.shop_id, r.used]));
  return shops.map((s) => ({ ...s, used: used.get(s.id) || 0, limit: PLANS[s.plan] ? PLANS[s.plan].limit : null, billing: billingOf(s) }));
}

// ── Shopkeep's own billing ────────────────────────────────────
export const updateShopAdmin = (db, id, fields) => setFields(db, "shops", id, fields);
export const shopBySubscription = (db, subId) => db.one("select * from shops where subscription_id = $1", [subId]);
export const billedShops = (db) => db.query("select * from shops where due_on is not null and not paused_by_admin");
export const markBillingAlert = async (db, shopId, dueOn, kind) =>
  !!(await db.one("insert into billing_alerts (shop_id, due_on, kind) values ($1,$2,$3) on conflict do nothing returning shop_id", [shopId, dueOn, kind]));
export const listBillingPayments = (db) =>
  db.query("select p.*, s.name as shop_name from billing_payments p left join shops s on s.id = p.shop_id order by p.paid_on desc, p.created_at desc limit 500");
export const getBillingPayment = (db, id) => db.one("select * from billing_payments where id = $1", [id]);

// Moves the shop's due date on and marks its lead as paying. Runs inside a transaction.
async function applyPayment(t, shopId, paymentId, { paidOn, months, coversUntil, subscriptionId }) {
  const shop = await t.one("select * from shops where id = $1 for update", [shopId]);
  if (!shop) throw Object.assign(new Error("Shop not found"), { status: 404 });
  let due = coversUntil || nextDue(shop, paidOn, months);
  if (subscriptionId && shop.due_on && shop.due_on > due) due = shop.due_on; // Razorpay never shortens what's already paid
  await t.query("update billing_payments set shop_id = $2, covers_until = $3, prev_due_on = $4, prev_on_trial = $5 where id = $1", [paymentId, shopId, due, shop.due_on, shop.on_trial]);
  const row = await t.one("update shops set due_on = $2, on_trial = false, subscription_id = coalesce($3::text, subscription_id) where id = $1 returning *", [shopId, due, subscriptionId || null]);
  await t.query(
    `update applications set status = 'paying', updated_at = now()
      where status <> 'not a fit' and id in (select inv.application_id from invites inv join shop_members sm on sm.user_id = inv.used_by where sm.shop_id = $1)`,
    [shopId],
  );
  return { before: shop, shop: row };
}
// Returns null if this Razorpay payment was already recorded.
export const recordPayment = (db, { shopId, amount, method, paidOn, months = 1, coversUntil = null, ref = null, subscriptionId = null, note = "" }) =>
  db.tx(async (t) => {
    const p = await t.one(
      `insert into billing_payments (amount, method, paid_on, covers_until, ref, subscription_id, note) values ($1,$2,$3,$4,$5,$6,$7)
       on conflict (ref) do nothing returning id`,
      [amount, method, paidOn, coversUntil, ref, subscriptionId, note],
    );
    if (!p) return null;
    return { id: p.id, ...(shopId ? await applyPayment(t, shopId, p.id, { paidOn, months, coversUntil, subscriptionId }) : {}) };
  });
export const assignPayment = (db, payment, shopId) =>
  db.tx((t) => applyPayment(t, shopId, payment.id, { paidOn: payment.paid_on, months: 1, coversUntil: payment.covers_until, subscriptionId: payment.subscription_id }));
// Removes a payment entered by mistake and puts the due date back, unless it changed since.
export const deletePayment = (db, p) =>
  db.tx(async (t) => {
    await t.query("delete from billing_payments where id = $1", [p.id]);
    if (p.shop_id) await t.query("update shops set due_on = $2, on_trial = $3 where id = $1 and due_on = $4", [p.shop_id, p.prev_due_on, p.prev_on_trial, p.covers_until]);
  });
export const setShopPlan = (db, shopId, plan) => db.one("update shops set plan = $2 where id = $1 returning id, plan", [shopId, plan]);
// Returns true the first time a threshold is reached this month.
export const markUsageAlert = async (db, shopId, month, threshold) =>
  !!(await db.one("insert into usage_alerts (shop_id, month, threshold) values ($1,$2,$3) on conflict do nothing returning shop_id", [shopId, month, threshold]));
