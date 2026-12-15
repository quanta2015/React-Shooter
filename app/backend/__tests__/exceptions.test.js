const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./support/harness");
const { competition, shotEnvelope } = require("./support/fixtures");
test("manual claim uses immutable saved shot with reason, role, lane and revision checks", async (t) => {
  const { createExceptionsService } = require("../services/exceptions");
  const h = await createHarness();
  t.after(() => h.close());
  const f = await competition(h, 1),
    service = createExceptionsService(h),
    scoring = require("../services/scoring").createScoringService(h);
  const p = (await h.db.query("SELECT * FROM round_participants WHERE round_id=?", [f.roundId]))[0];
  const message = await scoring.ingest(shotEnvelope({ lane: 1 }, h.clock.now()));
  assert.equal(message.status, "quarantined");
  const input = {
    messageId: message.messageId,
    roundId: f.roundId,
    groupId: String(p.group_id),
    assignmentId: String(p.id),
    reason: "核对靶机时间偏差",
    expectedRevision: 1,
    scoreTenths: 109
  };
  await assert.rejects(
    () => service.claim({ ...f.actor, role: "viewer" }, input),
    (e) => e.statusCode === 403
  );
  await assert.rejects(() => service.claim(f.actor, { ...input, reason: "" }));
  await service.claim(f.actor, input);
  const [s] = await h.db.query("SELECT * FROM shooting_scores WHERE id=?", [message.messageId]);
  assert.equal(s.score_tenths, 76);
  assert.equal(String(s.claimed_by), f.actor.id);
  assert.ok(s.history_json.length);
  await assert.rejects(() => service.claim(f.actor, { ...input, expectedRevision: 2 }));
  const conflict = await scoring.ingest(shotEnvelope({ lane: 1 }, h.clock.now()));
  await assert.rejects(() =>
    service.claim(f.actor, { ...input, messageId: conflict.messageId, expectedRevision: 2 })
  );
  await h.db.query("UPDATE shooting_rounds SET locked_at=NOW() WHERE id=?", [f.roundId]);
  const another = await scoring.ingest(shotEnvelope({ lane: 1, num: 2 }, h.clock.now()));
  await assert.rejects(
    () => service.claim(f.actor, { ...input, messageId: another.messageId, expectedRevision: 2 }),
    (e) => e.statusCode === 409
  );
});
