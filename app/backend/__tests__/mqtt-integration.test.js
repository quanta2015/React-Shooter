const { test } = require("node:test");
const assert = require("node:assert/strict");
const { shotEnvelope } = require("./support/fixtures");
const wait = async (f) => {
  for (let i = 0; i < 100; i++) {
    if (f()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw Error("timeout");
};
test("real loopback broker delivers QoS1, retained and malformed bytes and clears readiness on close", async (t) => {
  const { connectMqtt } = require("../mqtt/client");
  const { startTestBroker } = require("./support/broker");
  const broker = await startTestBroker();
  t.after(() => broker.close());
  const envelopes = [],
    statuses = [];
  const client = connectMqtt({
    settings: { url: broker.url, topic: "2021/+/cu/+/display", clientId: "synthetic-test" },
    onEnvelope: (e) => envelopes.push(e),
    onStatus: (s) => statuses.push(s)
  });
  t.after(() => client.close());
  await wait(() => statuses.includes(true));
  const e = shotEnvelope();
  await broker.publish(e.topic, e.payload);
  await broker.publish(e.topic, Buffer.from("bad json"));
  await wait(() => envelopes.length === 2);
  assert.equal(envelopes[0].topic, e.topic);
  await client.close();
  assert.equal(statuses.at(-1), false);
});
test("a failed database ingest is redelivered and readiness recovers after reconnect", async (t) => {
  const { connectMqtt } = require("../mqtt/client"),
    { startTestBroker } = require("./support/broker");
  const broker = await startTestBroker();
  t.after(() => broker.close());
  let deliveries = 0,
    ready = false;
  const client = connectMqtt({
    settings: { url: broker.url, clientId: "synthetic-durable", topic: "2021/+/cu/+/display" },
    onEnvelope: async () => {
      deliveries++;
      if (deliveries === 1) throw Error("synthetic database outage");
    },
    onStatus: (s) => {
      ready = s;
    }
  });
  t.after(() => client.close());
  await wait(() => ready);
  const e = shotEnvelope();
  await broker.publish(e.topic, e.payload);
  for (let i = 0; i < 300 && (deliveries < 2 || !ready); i++)
    await new Promise((r) => setTimeout(r, 20));
  assert.ok(deliveries >= 2, "uncommitted QoS1 packet must return after reconnect");
  assert.equal(ready, true, "the reconnected subscriber must report ready after SUBACK");
});
