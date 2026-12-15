const { test } = require("node:test");
const assert = require("node:assert/strict");
test("generator plans only missing shots on occupied actual lanes, and produces valid synthetic messages", () => {
  const { planShots, makeMessage } = require("../scripts/generate-scores");
  const { normalizeMessage } = require("../mqtt/normalize");
  const snapshot = {
    actualReception: { groupId: "2", roundId: "1", state: "running" },
    mqtt: { ready: true },
    viewed: {
      groupId: "2",
      roundId: "1",
      group: { windowId: "window" },
      assignments: [{ id: "3", lane: 11, gun: "pistol", shots: [{ shotNo: 1, scoreTenths: 0 }] }]
    }
  };
  const plan = planShots(snapshot);
  assert.equal(plan.length, 9);
  assert.equal(plan[0].shotNo, 2);
  assert.ok(plan.every((p) => p.lane === 11));
  const m = makeMessage(plan[0], { min: 0, max: 109, random: () => 0, now: () => Date.now() });
  const parsed = normalizeMessage({
    topic: m.topic,
    payload: Buffer.from(JSON.stringify(m.payload))
  });
  assert.equal(parsed.status, "valid");
  assert.equal(parsed.shot.scoreTenths, 0);
  assert.match(m.payload.deviceId, /SIMULATOR/);
  assert.notEqual(makeMessage(plan[0]).payload.scoreId, makeMessage(plan[0]).payload.scoreId);
  assert.throws(() =>
    planShots({ ...snapshot, actualReception: { ...snapshot.actualReception, state: "paused" } })
  );
});
test("generator publishes actual remaining pistol shots through real API and MQTT, including redelivery", async (t) => {
  const { createHarness } = require("./support/harness"),
    { competition, shotEnvelope } = require("./support/fixtures");
  const h = await createHarness();
  h.clock.now = Date.now;
  t.after(() => h.close());
  const f = await competition(h, 1, "pistol");
  const { startTestBroker } = require("./support/broker"),
    broker = await startTestBroker();
  t.after(() => broker.close());
  const scoring = require("../services/scoring").createScoringService(h);
  let ready = false;
  const subscriber = require("../mqtt/client").connectMqtt({
    settings: { url: broker.url, topic: "2021/+/cu/+/display" },
    onEnvelope: (e) => scoring.ingest(e),
    onStatus: (r) => {
      ready = r;
      h.setReady(r);
    }
  });
  t.after(() => subscriber.close());
  for (let i = 0; i < 100 && !ready; i++) await new Promise((r) => setTimeout(r, 20));
  assert.ok(ready);
  await require("../services/reception")
    .createReceptionService(h)
    .start(f.actor, { groupId: f.groups[0].id, cleared: true, expectedRevision: 0 });
  await scoring.ingest(shotEnvelope({ lane: 9, num: 1, score: 0 }, Date.now()));
  const config = {
    jwtSecret: "synthetic-test-secret-at-least-32-bytes",
    jwtIssuer: "shooting-stats",
    jwtAudience: "shooting-stats-web",
    dataDir: h.dataDir
  };
  const services = require("../services").createServices({ ...h, config });
  const app = require("../app").createApp({ ...h, config, services }),
    server = app.listen(0, "127.0.0.1");
  t.after(() => {
    server.closeAllConnections();
    return new Promise((r) => server.close(r));
  });
  await new Promise((r) => server.once("listening", r));
  const token = require("../middleware/auth")
    .createAuth({ ...h, config })
    .signToken(f.actor, 1);
  const { generate, createApi } = require("../scripts/generate-scores"),
    api = createApi({ url: "http://127.0.0.1:" + server.address().port, token });
  const preview = await generate({ api, send: false, log: () => {} });
  assert.equal(preview.planned, 9);
  assert.equal(preview.sent, 0);
  const result = await generate({
    api,
    broker: broker.url,
    send: true,
    interval: 0,
    min: 70,
    max: 109,
    duplicateRate: 1,
    log: () => {}
  });
  assert.equal(result.sent, 9);
  const rows = await h.db.query(
    "SELECT * FROM shooting_scores WHERE status='accepted' ORDER BY shot_no"
  );
  assert.equal(rows.length, 10);
  assert.equal(rows[0].score_tenths, 0);
  assert.ok(rows.slice(1).every((r) => r.delivery_count === 2 && r.lane === 9));
  assert.equal(
    (await h.db.query("SELECT status FROM shooting_rounds WHERE id=?", [f.roundId]))[0].status,
    "completed"
  );
});
