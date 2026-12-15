const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./support/harness");
const { competition } = require("./support/fixtures");
test("MQTT settings redact secrets, persist revision and require idle venue and valid topic", async (t) => {
  const { createMqttSettingsService } = require("../services/mqttSettings");
  const h = await createHarness();
  t.after(() => h.close());
  const f = await competition(h, 1),
    calls = [],
    config = {
      dataDir: h.dataDir,
      mqtt: {
        url: "mqtt://127.0.0.1:1883",
        password: "private-synthetic",
        topic: "2021/+/cu/+/display",
        topicLaneIndex: 3
      }
    };
  const service = createMqttSettingsService({
    ...h,
    config,
    reconnect: async (s) => calls.push(s)
  });
  const initial = await service.read(f.actor);
  assert.equal(initial.password, undefined);
  assert.equal(initial.hasPassword, true);
  await assert.rejects(
    () => service.read({ ...f.actor, role: "viewer" }),
    (e) => e.statusCode === 403
  );
  const input = {
    url: "mqtt://127.0.0.1:1884",
    username: "test",
    topic: "2021/+/cu/+/display",
    topicLaneIndex: 3,
    expectedRevision: 0
  };
  await assert.rejects(() => service.update(f.actor, { ...input, topic: "#" }));
  await assert.rejects(() => service.update(f.actor, { ...input, topicLaneIndex: 2 }));
  await service.update(f.actor, input);
  assert.equal(calls[0].password, "private-synthetic");
  assert.equal((await service.read(f.actor)).revision, 1);
  await assert.rejects(
    () => service.update(f.actor, input),
    (e) => e.statusCode === 409
  );
  await require("../services/reception")
    .createReceptionService(h)
    .start(f.actor, { groupId: f.groups[0].id, cleared: true, expectedRevision: 0 });
  await assert.rejects(
    () => service.update(f.actor, { ...input, expectedRevision: 1 }),
    (e) => e.statusCode === 409
  );
});
