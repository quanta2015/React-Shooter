const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./support/harness");
const { competition, shotEnvelope } = require("./support/fixtures");
test("review: malformed lane and shot JSON types are never coerced into scores", () => {
  const { normalizeMessage: n } = require("../mqtt/normalize");
  for (const lane of [true, [1], { value: 1 }])
    assert.equal(n(shotEnvelope({ lane }), {}).status, "quarantined");
  for (const num of [[1], true, "1e0", "1.0", {}])
    assert.equal(n(shotEnvelope({ lane: 1, num }), {}).status, "quarantined");
});
test("review: same ID with changed player metadata keeps collision evidence", async (t) => {
  const h = await createHarness();
  t.after(() => h.close());
  const f = await competition(h, 1);
  await require("../services/reception")
    .createReceptionService(h)
    .start(f.actor, { groupId: f.groups[0].id, cleared: true, expectedRevision: 0 });
  const scoring = require("../services/scoring").createScoringService(h),
    e = shotEnvelope({ lane: 1 }, h.clock.now());
  await scoring.ingest(e);
  const d = JSON.parse(e.payload);
  assert.equal(
    (
      await scoring.ingest({
        ...e,
        payload: Buffer.from(JSON.stringify({ ...d, playerName: "changed" }))
      })
    ).status,
    "collision"
  );
  const [s] = await h.db.query("SELECT * FROM shooting_scores WHERE dedupe_key=?", [
    "id:" + d.scoreId
  ]);
  assert.equal(s.conflict_count, 1);
  assert.match(Buffer.from(s.history_json[0].payloadBase64, "base64").toString(), /changed/);
});
test("review: CSV error points to physical row after blank and multiline records", async () => {
  const { parseStudents } = require("../imports/parser");
  const p = await parseStudents({
    filename: "r.csv",
    buffer: Buffer.from(
      '组织,用户ID,姓名,性别,年龄,班级,年级\n\n学校,,姓名,,,,\n\n学校,001,"张\n三",,,,\n\n学校,001,重复,,,,\n'
    )
  });
  assert.ok(p.errors.some((e) => e.row === 3));
  assert.ok(p.errors.some((e) => e.row === 8));
});
test("review: viewer search cannot test full ID guesses; reception identity is independent of viewed training", async (t) => {
  const h = await createHarness();
  t.after(() => h.close());
  const a = await competition(h, 1),
    b = await competition(h, 1);
  await require("../services/reception")
    .createReceptionService(h)
    .start(a.actor, { groupId: a.groups[0].id, cleared: true, expectedRevision: 0 });
  const q = require("../services/queries").createQueryService(h),
    viewer = { id: "99", role: "viewer" };
  assert.equal(
    (await q.listStudents(viewer, { trainingId: a.roundId, search: "ST000001" })).rows.length,
    0
  );
  assert.equal(
    (await q.listStudents(a.actor, { trainingId: a.roundId, search: "ST000001" })).rows.length,
    1
  );
  const snap = await q.snapshot(viewer, { trainingId: b.roundId });
  assert.equal(snap.actualReception.trainingId, a.roundId);
  assert.equal(snap.actualReception.roundNo, 1);
  assert.equal(snap.actualReception.groupNo, 1);
});
test("review: claim rejects target context from another equally versioned training", async (t) => {
  const h = await createHarness();
  t.after(() => h.close());
  const a = await competition(h, 1),
    b = await competition(h, 1),
    p = (await h.db.query("SELECT * FROM round_participants WHERE round_id=?", [a.roundId]))[0];
  const s = await require("../services/scoring")
    .createScoringService(h)
    .ingest(shotEnvelope({ lane: 1 }, h.clock.now()));
  await assert.rejects(
    () =>
      require("../services/exceptions")
        .createExceptionsService(h)
        .claim(a.actor, {
          messageId: s.messageId,
          assignmentId: String(p.id),
          roundId: b.roundId,
          groupId: String(b.groups[0].id),
          expectedRevision: 1,
          reason: "错选上下文回归"
        }),
    (e) => e.statusCode === 422
  );
});
test("review: exception pages expose total and filter old messages server side", async (t) => {
  const h = await createHarness();
  t.after(() => h.close());
  const f = await competition(h, 1),
    scoring = require("../services/scoring").createScoringService(h);
  for (let i = 0; i < 51; i++)
    await scoring.ingest(shotEnvelope({ lane: i === 0 ? 10 : 11 }, h.clock.now() + i));
  const service = require("../services/exceptions").createExceptionsService(h),
    p = await service.list(f.actor, { page: 2 });
  assert.equal(p.total, 51);
  assert.equal(p.rows.length, 1);
  const filtered = await service.list(f.actor, {
    lane: 10,
    from: new Date(h.clock.now() - 1).toISOString(),
    to: new Date(h.clock.now() + 1).toISOString()
  });
  assert.equal(filtered.total, 1);
  assert.equal(filtered.rows[0].lane, 10);
});
