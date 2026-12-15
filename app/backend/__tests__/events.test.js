const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./support/harness");
const { competition } = require("./support/fixtures");
test("SSE requires header auth, requests snapshot on reconnect, and closes on token revocation", async (t) => {
  const { createQueryService } = require("../services/queries");
  const h = await createHarness();
  t.after(() => h.close());
  const f = await competition(h, 1),
    config = {
      jwtSecret: "synthetic-secret-at-least-thirty-two-bytes",
      jwtIssuer: "shooting-stats",
      jwtAudience: "shooting-stats-web"
    };
  const app = require("../app").createApp({
    ...h,
    config,
    services: { queries: createQueryService(h) }
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => {
    server.closeAllConnections();
    return new Promise((r) => server.close(r));
  });
  await new Promise((r) => server.once("listening", r));
  const url = "http://127.0.0.1:" + server.address().port;
  assert.equal((await fetch(url + "/api/events?token=secret")).status, 401);
  const token = require("../middleware/auth")
    .createAuth({ ...h, config })
    .signToken(f.actor, 1);
  const stream = await fetch(url + "/api/events", {
      headers: { Authorization: "Bearer " + token }
    }),
    reader = stream.body.getReader();
  assert.match(new TextDecoder().decode((await reader.read()).value), /snapshot-required/);
  h.events.publish({ type: "auth.revoked", userId: f.actor.id });
  assert.equal((await reader.read()).done, true);
});

test("JWT expiry closes an existing SSE stream at the next heartbeat", async (t) => {
  const h = await createHarness();
  t.after(() => h.close());
  const f = await competition(h, 1),
    config = {
      jwtSecret: "synthetic-secret-at-least-thirty-two-bytes",
      jwtIssuer: "shooting-stats",
      jwtAudience: "shooting-stats-web"
    };
  const app = require("../app").createApp({
      ...h,
      config,
      services: { queries: require("../services/queries").createQueryService(h) }
    }),
    server = app.listen(0, "127.0.0.1");
  t.after(() => {
    server.closeAllConnections();
    return new Promise((r) => server.close(r));
  });
  await new Promise((r) => server.once("listening", r));
  const token = require("../middleware/auth")
      .createAuth({ ...h, config })
      .signToken(f.actor, 1),
    response = await fetch("http://127.0.0.1:" + server.address().port + "/api/events", {
      headers: { Authorization: "Bearer " + token }
    }),
    reader = response.body.getReader();
  await reader.read();
  h.setNow(h.clock.now() + 7200001);
  assert.equal((await reader.read()).done, true);
});
