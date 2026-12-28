// Product import / export from spreadsheets (app/sheet.js) and the import API.

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { parseTable, rowsToProducts, productsToCsv, parsePrices, parseSizes, TEMPLATE_ROWS } from "../app/sheet.js";
import { openDb } from "../src/db.mjs";
import { createApp } from "../src/app.mjs";

test("reads CSV from Excel and tab-separated cells pasted from Google Sheets", () => {
  const csv = '\uFEFFName,Price,Sizes,Show\r\n"Ferrari Jersey, 2026","fan 599; player 1,299","S 5; M 3",yes\r\nShorts,₹449,,no\r\n';
  const a = rowsToProducts(parseTable(csv));
  assert.deepEqual(a.problems, []);
  assert.equal(a.products.length, 2);
  assert.equal(a.products[0].name, "Ferrari Jersey, 2026");
  assert.deepEqual(a.products[0].prices, { fan: 599, player: 1299 });
  assert.deepEqual(a.products[0].sizes, { S: 5, M: 3 });
  assert.deepEqual(a.products[1].prices, { standard: 449 });
  assert.equal(a.products[1].active, false);

  const tsv = "Product Name\tMRP\tCategory\nRunning Shorts\t449\tShorts\n";
  const b = rowsToProducts(parseTable(tsv));
  assert.equal(b.products[0].name, "Running Shorts");
  assert.equal(b.products[0].category, "Shorts");
  assert.equal("sizes" in b.products[0], false, "missing columns are left out, not blanked");
});

test("explains rows it can't read instead of guessing", () => {
  const { products, problems } = rowsToProducts(parseTable("name,price,sizes\nA,abc,\nB,500,S M L\n,300,\nC,250,S 2\n"));
  assert.deepEqual(products.map((p) => p.name), ["C"]);
  assert.equal(problems.length, 3);
  assert.match(problems[0], /Row 2 \(A\)/);
  assert.match(problems[1], /needs a stock number/);
  assert.match(problems[2], /no product name/);
  assert.match(rowsToProducts(parseTable("title,colour\nA,red\n")).problems[0], /"price" column/);
  assert.deepEqual(parsePrices("Rs 1,099"), { prices: { standard: 1099 } });
  assert.deepEqual(parseSizes("UK 7 3, UK 8 0"), { sizes: { "UK 7": 3, "UK 8": 0 }, stock: null });
  assert.deepEqual(parseSizes("12"), { sizes: {}, stock: 12 });
  assert.equal(rowsToProducts(parseTable("name,price,stock\nMug,250,12\n")).products[0].stock, 12);
  assert.match(rowsToProducts(parseTable("name,price,size\nShoe,900,38\n")).problems[0], /a size or the stock/);
});

test("a downloaded sheet imports back to the same products", () => {
  const back = rowsToProducts(parseTable(productsToCsv(TEMPLATE_ROWS)));
  assert.deepEqual(back.problems, []);
  for (const [i, p] of TEMPLATE_ROWS.entries()) {
    assert.equal(back.products[i].name, p.name);
    assert.deepEqual(back.products[i].prices, p.prices);
    assert.deepEqual(back.products[i].sizes, p.sizes);
    assert.equal(back.products[i].stock, p.stock ?? null);
    assert.equal(back.products[i].personalization_price, p.personalization_price);
  }
});

let server, base, db, app;
before(async () => {
  db = await openDb();
  app = createApp({ db, ai: null, log: { error() {}, warn() {}, log() {} }, config: { appSecret: "b".repeat(40), publicUrl: "https://shop.test", jobs: false } });
  server = http.createServer(async (req, res) => {
    if (!(await app.handle(req, res, new URL(req.url, "http://x")))) res.writeHead(404).end();
  });
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  app.close();
  server.close();
  await db.close();
});

test("import adds new products and updates same-name ones, keeping columns the sheet left out", async () => {
  let cookie = "";
  const call = async (method, path, body) => {
    const r = await fetch(base + path, { method, headers: { Cookie: cookie, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    if (r.headers.get("set-cookie")) cookie = r.headers.get("set-cookie").split(";")[0];
    return { status: r.status, data: await r.json() };
  };
  await call("POST", "/api/v1/auth/signup", { email: "sheet@shop.test", password: "sheet password", shop_name: "Sheet Shop" });
  await call("POST", "/api/v1/products", { name: "Running Shorts", description: "Quick-dry", prices: { standard: 400 }, sizes: { M: 1 } });

  const first = rowsToProducts(parseTable("name,price,sizes\nrunning shorts,449,M 10; L 4\nFerrari Jersey,fan 599; player 899,S 5\n")).products;
  const r = await call("POST", "/api/v1/products/import", { products: first });
  assert.deepEqual(r.data, { added: 1, updated: 1 });

  const { products } = (await call("GET", "/api/v1/products")).data;
  assert.equal(products.length, 2);
  const shorts = products.find((p) => p.name.toLowerCase() === "running shorts");
  assert.deepEqual(shorts.prices, { standard: 449 });
  assert.deepEqual(shorts.sizes, { M: 10, L: 4 });
  assert.equal(shorts.description, "Quick-dry", "the sheet had no description column, so it's kept");

  assert.equal((await call("POST", "/api/v1/products/import", { products: [] })).status, 400);
});
