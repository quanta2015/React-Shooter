const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./support/harness");
const { competition, shotEnvelope } = require("./support/fixtures");
async function fixture(t, count = 1) {
  const { createScoringService } = require("../services/scoring");
  const h = await createHarness();
  t.after(() => h.close());
  const f = { ...h, ...(await competition(h, count)) };
  f.reception = require("../services/reception").createReceptionService(h);
  f.scoring = createScoringService(h);
  await f.reception.start(f.actor, { groupId: f.groups[0].id, cleared: true, expectedRevision: 0 });
  return f;
}
test("persistent redelivery and collision preserve first score; out-of-order completes once including zero", async (t) => {
  const f = await fixture(t),
    seen = [];
  f.events.subscribe((e) => seen.push(e));
  const env = shotEnvelope({ lane: 1, num: 3, score: 0 }, f.clock.now());
  assert.equal((await f.scoring.ingest(env)).status, "accepted");
  assert.equal(
    (await require("../services/scoring").createScoringService(f).ingest(env)).status,
    "duplicate"
  );
  const d = JSON.parse(env.payload);
  assert.equal(
    (await f.scoring.ingest({ ...env, payload: Buffer.from(JSON.stringify({ ...d, score: 9 })) }))
      .status,
    "collision"
  );
  assert.equal(
    (await f.scoring.ingest(shotEnvelope({ lane: 1, num: 3 }, f.clock.now()))).status,
    "quarantined"
  );
  for (const num of [1, 2, 4, 5, 6, 7, 8, 9, 10])
    await f.scoring.ingest(shotEnvelope({ lane: 1, num }, f.clock.now()));
  await f.scoring.ingest(env);
  assert.equal(
    Number(
      (await f.db.query("SELECT COUNT(*) n FROM shooting_scores WHERE status='accepted'"))[0].n
    ),
    10
  );
  assert.equal(seen.filter((e) => e.type === "group.completed").length, 1);
  assert.equal(seen.filter((e) => e.type === "round.completed").length, 1);
  const [r] = await f.db.query("SELECT * FROM shooting_rounds WHERE id=?", [f.roundId]);
  assert.equal(r.status, "completed");
});
test("only real lane/current window binds; old, pause, retained, empty lane and future are quarantined", async (t) => {
  const f = await fixture(t, 14);
  for (const o of [{ lane: 14 }, { lane: 1 }])
    assert.equal((await f.scoring.ingest(shotEnvelope(o, f.clock.now()))).status, "accepted");
  assert.equal(
    (
      await f.scoring.ingest(
        shotEnvelope(
          { lane: 1, shootingTime: new Date(f.clock.now() - 1).toISOString() },
          f.clock.now()
        )
      )
    ).status,
    "quarantined"
  );
  assert.equal(
    (
      await f.scoring.ingest(
        shotEnvelope(
          { lane: 1, shootingTime: new Date(f.clock.now() + 5001).toISOString() },
          f.clock.now()
        )
      )
    ).status,
    "quarantined"
  );
  const [g] = await f.db.query("SELECT revision FROM shooting_groups WHERE id=?", [f.groups[0].id]);
  f.setNow(f.clock.now() + 1000);
  await f.reception.pause(f.actor, {
    groupId: f.groups[0].id,
    expectedRevision: Number(g.revision)
  });
  const paused = shotEnvelope({ lane: 1, num: 2 }, f.clock.now());
  assert.equal((await f.scoring.ingest(paused)).status, "quarantined");
  f.setNow(f.clock.now() + 1000);
  const [p] = await f.db.query("SELECT revision FROM shooting_groups WHERE id=?", [f.groups[0].id]);
  await f.reception.resume(f.actor, {
    groupId: f.groups[0].id,
    expectedRevision: Number(p.revision)
  });
  assert.equal(
    (
      await f.scoring.ingest({
        ...paused,
        payload: Buffer.from(
          JSON.stringify({ ...JSON.parse(paused.payload), scoreId: "new-late" })
        ),
        receivedAtMs: f.clock.now()
      })
    ).status,
    "quarantined"
  );
  assert.equal(
    (
      await f.scoring.ingest({
        ...shotEnvelope({ lane: 1, num: 2 }, f.clock.now()),
        retained: true
      })
    ).status,
    "quarantined"
  );
  await assert.rejects(() =>
    f.reception.next(f.actor, {
      groupId: f.groups[0].id,
      cleared: true,
      expectedRevision: Number(p.revision) + 1
    })
  );
});
module.exports = { fixture };
