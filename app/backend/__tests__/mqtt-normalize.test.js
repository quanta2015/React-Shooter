const { test } = require("node:test");
const assert = require("node:assert/strict");
const { shotEnvelope } = require("./support/fixtures");
test("pistol sample, strict decimals and shot numbers, topic mismatch and malformed data", () => {
  const { normalizeMessage: n } = require("../mqtt/normalize");
  const opts = { timezone: "Asia/Shanghai", topicLaneIndex: 3 };
  const shot = n(shotEnvelope(), opts).shot;
  assert.deepEqual([shot.lane, shot.shotNo, shot.scoreTenths], [11, 1, 76]);
  for (const score of [0, 10.9]) assert.equal(n(shotEnvelope({ score }), opts).status, "valid");
  for (const score of [10.95, "", null, true])
    assert.equal(n(shotEnvelope({ score }), opts).status, "quarantined");
  assert.equal(n(shotEnvelope({ num: 11 }), opts).status, "quarantined");
  const e = shotEnvelope();
  e.topic = "2021/m10/cu/10/display";
  assert.equal(n(e, opts).status, "quarantined");
  assert.equal(n({ ...e, payload: Buffer.from([0xff]) }, opts).status, "quarantined");
  assert.equal(n({ ...shotEnvelope(), retained: true }, opts).status, "quarantined");
});
test("canonical fingerprint ignores key order/player and preserves actual content; device time is strict", () => {
  const { normalizeMessage: n } = require("../mqtt/normalize");
  const { parseShotTime: p } = require("../mqtt/time");
  const e = shotEnvelope({ scoreId: undefined });
  const data = JSON.parse(e.payload),
    reversed = Object.fromEntries(Object.entries(data).reverse());
  reversed.playerName = "another";
  assert.equal(
    n(e, {}).dedupeKey,
    n({ ...e, payload: Buffer.from(JSON.stringify(reversed)) }, {}).dedupeKey
  );
  assert.notEqual(n(e, {}).dedupeKey, n(shotEnvelope({ ...data, num: 2 }), {}).dedupeKey);
  assert.equal(p("2026-02-30 09:00:00", "Asia/Shanghai"), null);
  assert.equal(p("2026-11-30 09:00:00.000", "Asia/Shanghai"), Date.parse("2026-11-30T01:00:00Z"));
  assert.equal(p("2026-11-30T09:00:00", "Asia/Shanghai"), null);
  assert.equal(n(shotEnvelope({ score: undefined }), {}).status, "ignored");
});
