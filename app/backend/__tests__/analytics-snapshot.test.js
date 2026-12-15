const {
  test
} = require('node:test');
const assert = require('node:assert/strict');
const {
  createHarness
} = require('./support/harness');
const {
  competition
} = require('./support/fixtures');
test('analytics read snapshot keeps revision consistent across concurrent commits and releases on failure', async t => {
  const h = await createHarness();
  t.after(() => h.close());
  const f = await competition(h, 1);
  const version = await h.db.readSnapshot(async tx => {
    const [before] = await tx.query('SELECT revision FROM shooting_rounds WHERE id=?', [f.roundId]);
    await h.db.query('UPDATE shooting_rounds SET revision=revision+1 WHERE id=?', [f.roundId]);
    const [after] = await tx.query('SELECT revision FROM shooting_rounds WHERE id=?', [f.roundId]);
    assert.equal(after.revision, before.revision);
    return Number(before.revision);
  });
  assert.equal(await h.db.readSnapshot(async tx => Number((await tx.query('SELECT revision FROM shooting_rounds WHERE id=?', [f.roundId]))[0].revision)), version + 1);
  await assert.rejects(() => h.db.readSnapshot(async () => {
    throw Error('expected failure');
  }));
  await h.db.transaction(tx => tx.query('UPDATE shooting_rounds SET revision=revision+1 WHERE id=?', [f.roundId]));
  assert.equal(Number((await h.db.query('SELECT COUNT(*) n FROM information_schema.tables WHERE table_schema=DATABASE()'))[0].n), 7);
});
