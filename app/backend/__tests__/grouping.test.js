const { test } = require("node:test");
const assert = require("node:assert/strict");
const { makeStudents, seedRound } = require("./support/fixtures");
const { createHarness } = require("./support/harness");
test("mixed40 and pistol13 use actual lane numbers, promotion keeps gun, empty roster yields no group", () => {
  const { buildFirstPlacements: f, buildNextPlacements: n } = require("../domain/grouping");
  const p = f(makeStudents(40), "mixed");
  assert.deepEqual(
    [1, 2, 3].map((g) => p.filter((x) => x.groupNo === g).length),
    [14, 14, 12]
  );
  assert.deepEqual(
    p.filter((x) => x.groupNo === 3).map((x) => x.lane),
    Array.from({ length: 12 }, (_, i) => i + 1)
  );
  assert.equal(new Set(p.map((x) => x.studentId)).size, 40);
  const q = f(makeStudents(13), "pistol");
  assert.deepEqual(
    [1, 2, 3].map((g) => q.filter((x) => x.groupNo === g).length),
    [6, 6, 1]
  );
  assert.ok(q.every((x) => x.lane >= 9));
  assert.deepEqual(
    [1, 2].map(
      (g) =>
        n(makeStudents(10).map((student) => ({ student, gun: "pistol" }))).filter(
          (x) => x.groupNo === g
        ).length
    ),
    [6, 4]
  );
  assert.deepEqual(f([], "mixed"), []);
});
test("regroup and swap are atomic before start and reject stale or started rounds", async (t) => {
  const { createTrainingService } = require("../services/training");
  const h = await createHarness();
  t.after(() => h.close());
  const { actor } = await seedRound(h.db),
    s = createTrainingService(h);
  const r = await s.create(actor, { name: "测试", mode: "mixed" });
  await assert.rejects(() =>
    s.regroup(actor, { roundId: r.roundId, mode: "mixed", expectedRevision: 0 })
  );
  for (const x of makeStudents(2))
    await h.db.query(
      "INSERT INTO students(training_id,external_id,name,organization,import_order) VALUES(?,?,?,?,?)",
      [r.roundId, x.externalId, x.name, x.organization, x.importOrder]
    );
  await s.regroup(actor, { roundId: r.roundId, mode: "mixed", expectedRevision: 0 });
  let ps = await h.db.query("SELECT * FROM round_participants WHERE round_id=? ORDER BY lane", [
    r.roundId
  ]);
  await s.swap(actor, {
    roundId: r.roundId,
    leftAssignmentId: ps[0].id,
    rightAssignmentId: ps[1].id,
    expectedRevision: 1
  });
  assert.equal(
    (await h.db.query("SELECT lane FROM round_participants WHERE id=?", [ps[0].id]))[0].lane,
    2
  );
  await assert.rejects(
    () => s.regroup(actor, { roundId: r.roundId, mode: "rifle", expectedRevision: 1 }),
    (e) => e.statusCode === 409
  );
  await h.db.query("UPDATE shooting_rounds SET started_at=NOW() WHERE id=?", [r.roundId]);
  await assert.rejects(
    () => s.regroup(actor, { roundId: r.roundId, mode: "rifle", expectedRevision: 2 }),
    (e) => e.statusCode === 409
  );
});
