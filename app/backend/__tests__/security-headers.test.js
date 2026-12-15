const { test, after } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createApp } = require("../app");

const staticDir = fs.mkdtempSync(path.join(os.tmpdir(), "shooter-public-"));
after(() => fs.rmSync(staticDir, { recursive: true, force: true }));
fs.writeFileSync(path.join(staticDir, "index.html"), "<html>test app</html>");
fs.writeFileSync(path.join(staticDir, "app.js"), "console.log('test')");
fs.mkdirSync(path.join(staticDir, "api"));
fs.writeFileSync(path.join(staticDir, "api/unknown"), "not an endpoint");

function makeApp() {
  return createApp({
    staticDir,
    db: { query: async () => [{ ok: 1 }] },
    transport: { isReady: () => false },
    services: {}
  });
}

test("SPA navigation serves the entry page without masking missing API routes or assets", async () => {
  const client = request(makeApp());
  await client.get("/guest/control").expect(200, "<html>test app</html>");
  await client.get("/app.js").expect(200).expect("Content-Type", /javascript/);
  await client.get("/missing.js").expect(404);
  await client.get("/.env").expect(404);
  await client.get("/api/unknown").expect(404).expect("Content-Type", /json/);
  await client.get("/api/health").expect(200).expect("Content-Type", /json/);
});

test("plain-HTTP responses omit headers that require a trustworthy origin", async () => {
  const response = await request(makeApp()).get("/");
  assert.equal(response.status, 200);

  const csp = response.headers["content-security-policy"] || "";
  assert.match(csp, /default-src 'self'/);
  assert.doesNotMatch(csp, /upgrade-insecure-requests/);
  assert.equal(response.headers["cross-origin-opener-policy"], undefined);
  assert.equal(response.headers["origin-agent-cluster"], undefined);
  assert.equal(response.headers["strict-transport-security"], undefined);
  assert.equal(response.headers["x-content-type-options"], "nosniff");
});

test("HTTPS responses still receive the full security header set", async () => {
  const app = makeApp();
  app.set("trust proxy", true);
  const response = await request(app).get("/").set("X-Forwarded-Proto", "https");
  assert.equal(response.status, 200);

  const csp = response.headers["content-security-policy"] || "";
  assert.match(csp, /upgrade-insecure-requests/);
  assert.equal(response.headers["cross-origin-opener-policy"], "same-origin");
  assert.equal(response.headers["origin-agent-cluster"], "?1");
  assert.match(response.headers["strict-transport-security"], /max-age=/);
});
