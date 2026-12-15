const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./support/harness");
const { competition, shotEnvelope } = require("./support/fixtures");
test("pure rankings use competition ties and exclude incomplete", () => {
  const { rankAssignments } = require("../domain/ranking");
  const shots = (t) => Array.from({ length: 10 }, (_, i) => ({ shotNo: i + 1, scoreTenths: t }));
  const result = rankAssignments([
    { id: "1", shots: shots(100) },
    { id: "2", shots: shots(100) },
    { id: "3", shots: shots(99) },
    { id: "4", shots: shots(99).slice(1) }
  ]);
  assert.deepEqual(
    result.rows.map((x) => x.rank),
    [1, 1, 3]
  );
  assert.equal(result.incomplete.length, 1);
});
test("promotion resolves exact boundary ties, keeps pistol, resets scores, rejects stale and is idempotent", async (t) => {
  const { createPromotionService } = require("../services/promotion");
  const h = await createHarness();
  t.after(() => h.close());
  const f = await competition(h, 11, "pistol");
  const reception = require("../services/reception").createReceptionService(h),
    scoring = require("../services/scoring").createScoringService(h);
  for (const g of f.groups) {
    await reception.start(f.actor, { groupId: g.id, cleared: true, expectedRevision: 0 });
    const ps = await h.db.query("SELECT * FROM round_participants WHERE group_id=?", [g.id]);
    for (const p of ps)
      for (let num = 1; num <= 10; num++)
        await scoring.ingest(shotEnvelope({ lane: p.lane, num, score: 10 }, h.clock.now()));
  }
  const service = createPromotionService(h);
  const before = await service.ranking({ roundId: f.roundId });
  assert.equal(before.official, true);
  for (const n of [0, 1.5, 12])
    await assert.rejects(() => service.preview(f.actor, { sourceRoundId: f.roundId, n }));
  const preview = await service.preview(f.actor, { sourceRoundId: f.roundId, n: 10 });
  assert.equal(preview.tieSlots, 10);
  assert.equal(preview.tieCandidateIds.length, 11);
  const selected = preview.tieCandidateIds.slice(0, 10);
  await assert.rejects(() =>
    service.create(f.actor, {
      sourceRoundId: f.roundId,
      n: 10,
      tieSelection: selected.slice(1),
      sourceRevision: preview.sourceRevision,
      reason: "同分选拔"
    })
  );
  await assert.rejects(
    () =>
      service.create(f.actor, {
        sourceRoundId: f.roundId,
        n: 10,
        tieSelection: selected,
        sourceRevision: preview.sourceRevision - 1,
        reason: "同分选拔"
      }),
    (e) => e.statusCode === 409
  );
  const input = {
    sourceRoundId: f.roundId,
    n: 10,
    tieSelection: selected,
    sourceRevision: preview.sourceRevision,
    reason: "同分选拔"
  };
  const next = await service.create(f.actor, input);
  assert.equal((await service.create(f.actor, input)).roundId, next.roundId);
  const ps = await h.db.query("SELECT * FROM round_participants WHERE round_id=?", [next.roundId]);
  assert.ok(ps.every((x) => x.gun === "pistol" && x.lane >= 9));
  assert.deepEqual(
    [1, 2].map((n) => ps.filter((p) => p.group_id === ps[n === 1 ? 0 : 6].group_id).length),
    [6, 4]
  );
  const nextSnapshot = await require("../services/queries")
    .createQueryService(h)
    .snapshot(f.actor, { trainingId: f.roundId, roundId: next.roundId });
  assert.equal(nextSnapshot.viewed.assignments[0].sourceRank, 1);
  assert.equal(nextSnapshot.viewed.assignments[0].sourceTotalTenths, 1000);
  assert.equal((await service.ranking({ roundId: next.roundId })).incomplete.length, 10);
  assert.deepEqual((await service.ranking({ roundId: f.roundId })).rows, before.rows);
});
