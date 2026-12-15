const { test } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const request = require("supertest");
const { createHarness } = require("./support/harness");
const { createApp } = require("../app");

async function fixture(t) {
  const { createAccountsService } = require("../services/accounts");
  const h = await createHarness();
  t.after(() => h.close());
  const config = {
    jwtSecret: "synthetic-test-secret-at-least-32-bytes",
    jwtIssuer: "shooting-stats",
    jwtAudience: "shooting-stats-web",
    jwtExpiresIn: "2h"
  };
  const hash = await bcrypt.hash("Admin-pass-123", 4);
  const inserted = await h.db.query(
    "INSERT INTO app_users(username,password_hash,role) VALUES('admin_test',?,'admin')",
    [hash]
  );
  const admin = { id: String(inserted.insertId), role: "admin", username: "admin_test" };
  const accounts = createAccountsService(h);
  const app = createApp({ ...h, config, services: { accounts } });
  const login = await request(app)
    .post("/api/auth/login")
    .send({ username: "admin_test", password: "Admin-pass-123" });
  return { ...h, config, app, accounts, admin, login, token: login.body.data?.token };
}

test("login returns a signed short-lived token without a Cookie session", async (t) => {
  const f = await fixture(t);
  assert.equal(f.login.status, 200);
  assert.equal(typeof f.token, "string");
  assert.equal(f.login.headers["set-cookie"], undefined);
  const payload = jwt.verify(f.token, f.config.jwtSecret, {
    algorithms: ["HS256"],
    clockTimestamp: f.clock.now() / 1000,
    issuer: f.config.jwtIssuer,
    audience: f.config.jwtAudience
  });
  assert.equal(payload.sub, f.admin.id);
  assert.equal(payload.exp - payload.iat, 7200);
  assert.equal(f.login.body.data.user.password_hash, undefined);
  const me = await request(f.app).get("/api/auth/me").set("Authorization", `Bearer ${f.token}`);
  assert.equal(me.body.data.user.role, "admin");
});

test("bad password, expired token and tampered signature are rejected", async (t) => {
  const f = await fixture(t);
  assert.equal(
    (
      await request(f.app)
        .post("/api/auth/login")
        .send({ username: "admin_test", password: "wrong" })
    ).status,
    401
  );
  assert.equal(
    (
      await request(f.app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${f.token.slice(0, -8)}abcdefgh`)
    ).status,
    401
  );
  f.setNow(f.clock.now() + 7201000);
  assert.equal(
    (await request(f.app).get("/api/auth/me").set("Authorization", `Bearer ${f.token}`)).status,
    401
  );
});

test("client role fields cannot elevate a viewer and viewer cannot create accounts", async (t) => {
  const f = await fixture(t);
  const viewer = await f.accounts.createViewer(f.admin, {
    username: "viewer_test",
    password: "Viewer-pass-123",
    role: "admin"
  });
  assert.equal(viewer.role, "viewer");
  const login = await request(f.app)
    .post("/api/auth/login")
    .send({ username: "viewer_test", password: "Viewer-pass-123", role: "admin" });
  const response = await request(f.app)
    .post("/api/viewers")
    .set("Authorization", `Bearer ${login.body.data.token}`)
    .send({ username: "elevated", password: "Password-123", role: "admin" });
  assert.equal(response.status, 403);
  assert.equal(
    (
      await request(f.app)
        .post("/api/auth/dev-create-user")
        .send({ username: "rogue", password: "bad", role: "admin" })
    ).status,
    404
  );
});

test("logout invalidates all earlier tokens and remains invalid after app restart", async (t) => {
  const f = await fixture(t);
  const again = await request(f.app)
    .post("/api/auth/login")
    .send({ username: "admin_test", password: "Admin-pass-123" });
  assert.equal(
    (await request(f.app).post("/api/auth/logout").set("Authorization", `Bearer ${f.token}`))
      .status,
    200
  );
  const restarted = createApp({ ...f, services: { accounts: f.accounts } });
  assert.equal(
    (
      await request(restarted)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${again.body.data.token}`)
    ).status,
    401
  );
});

test("disabling and re-enabling a viewer never restores its old token", async (t) => {
  const f = await fixture(t);
  const viewer = await f.accounts.createViewer(f.admin, {
    username: "viewer_test",
    password: "Viewer-pass-123"
  });
  const login = await request(f.app)
    .post("/api/auth/login")
    .send({ username: "viewer_test", password: "Viewer-pass-123" });
  await f.accounts.setViewerActive(f.admin, viewer.id, false);
  await f.accounts.setViewerActive(f.admin, viewer.id, true);
  assert.equal(
    (
      await request(f.app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${login.body.data.token}`)
    ).status,
    401
  );
});

test("bcrypt passwords longer than its 72-byte boundary are rejected rather than truncated", async (t) => {
  const f = await fixture(t);
  await assert.rejects(
    () => f.accounts.createViewer(f.admin, { username: "long_pass", password: "密".repeat(25) }),
    (e) => e.statusCode === 422
  );
});
