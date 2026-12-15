const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./support/harness");
const { competition } = require("./support/fixtures");
async function fixture(t, count = 15) {
  const { createReceptionService } = require("../services/reception");
  const h = await createHarness();
  t.after(() => h.close());
  return { ...h, ...(await competition(h, count)), reception: createReceptionService(h) };
}
test("start requires clear, readiness and order; retries reuse window, pause reserves venue and resume opens a distinct window", async (t) => {
  const f = await fixture(t),
    [a, b] = f.groups;
  await assert.rejects(() => f.reception.start(f.actor, { groupId: a.id, expectedRevision: 0 }));
  f.setReady(false);
  await assert.rejects(() =>
    f.reception.start(f.actor, { groupId: a.id, cleared: true, expectedRevision: 0 })
  );
  f.setReady(true);
  await assert.rejects(() =>
    f.reception.start(f.actor, { groupId: b.id, cleared: true, expectedRevision: 0 })
  );
  const input = { groupId: a.id, cleared: true, expectedRevision: 0 };
  const first = await f.reception.start(f.actor, input);
  assert.equal((await f.reception.start(f.actor, input)).windowId, first.windowId);
  f.setNow(f.clock.now() + 1000);
  await f.reception.pause(f.actor, { groupId: a.id, expectedRevision: 1 });
  await assert.rejects(() =>
    f.reception.start(f.actor, { groupId: b.id, cleared: true, expectedRevision: 0 })
  );
  f.setNow(f.clock.now() + 1000);
  const resumed = await f.reception.resume(f.actor, { groupId: a.id, expectedRevision: 2 });
  assert.notEqual(resumed.windowId, first.windowId);
  await assert.rejects(
    () => f.reception.next(f.actor, { groupId: a.id, cleared: true, expectedRevision: 3 }),
    (e) => e.statusCode === 409
  );
  await f.reception.recoverAfterRestart();
  const [g] = await f.db.query("SELECT * FROM shooting_groups WHERE id=?", [a.id]);
  assert.equal(g.status, "paused");
  assert.ok(g.receive_ended_at);
  assert.equal(g.receive_windows.length, 2);
});
test("concurrent admins can only reserve one group globally", async (t) => {
  const f = await fixture(t, 1),
    other = await competition(f, 1);
  const result = await Promise.allSettled([
    f.reception.start(f.actor, { groupId: f.groups[0].id, cleared: true, expectedRevision: 0 }),
    f.reception.start(other.actor, {
      groupId: other.groups[0].id,
      cleared: true,
      expectedRevision: 0
    })
  ]);
  assert.equal(result.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(
    (await f.db.query("SELECT id FROM shooting_groups WHERE status IN ('running','paused')"))
      .length,
    1
  );
});
