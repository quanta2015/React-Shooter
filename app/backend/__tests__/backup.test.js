const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { createHarness, testConnection } = require("./support/harness");
const { competition, shotEnvelope } = require("./support/fixtures");
test("consistent backup restores dedupe and paused reception into a new empty database only", async (t) => {
  const { backupDatabase } = require("../scripts/backup"),
    { restoreDatabase } = require("../scripts/restore");
  const h = await createHarness();
  t.after(() => h.close());
  const f = await competition(h, 1),
    reception = require("../services/reception").createReceptionService(h),
    scoring = require("../services/scoring").createScoringService(h);
  await reception.start(f.actor, { groupId: f.groups[0].id, cleared: true, expectedRevision: 0 });
  const e = shotEnvelope({ lane: 1 }, h.clock.now());
  await scoring.ingest(e);
  await reception.recoverAfterRestart();
  const destination = path.join(h.dataDir, "backup.sql");
  const connectionConfig = h.db.options;
  await backupDatabase({ connectionConfig, destination, dataDir: h.dataDir });
  await assert.rejects(() => backupDatabase({ connectionConfig, destination }));
  const mysql = require("mysql2/promise"),
    admin = await mysql.createConnection(testConnection());
  const target = "shooter_test_restore_" + Date.now();
  await admin.query("CREATE DATABASE `" + target + "`");
  t.after(async () => {
    await admin.query("DROP DATABASE `" + target + "`");
    await admin.end();
  });
  await assert.rejects(() =>
    restoreDatabase({
      connectionConfig,
      backupPath: destination,
      targetDatabase: target,
      stoppedConfirmed: false
    })
  );
  await restoreDatabase({
    connectionConfig,
    backupPath: destination,
    targetDatabase: target,
    stoppedConfirmed: true
  });
  const db = require("../db").openDatabase({ ...connectionConfig, database: target });
  t.after(() => db.close());
  assert.equal(
    Number((await db.query("SELECT COUNT(*) n FROM shooting_scores WHERE status='accepted'"))[0].n),
    1
  );
  assert.equal(
    (await db.query("SELECT status FROM shooting_groups WHERE id=?", [f.groups[0].id]))[0].status,
    "paused"
  );
  assert.equal(
    (
      await require("../services/scoring")
        .createScoringService({ ...h, db })
        .ingest(e)
    ).status,
    "duplicate"
  );
  await assert.rejects(() =>
    restoreDatabase({
      connectionConfig,
      backupPath: destination,
      targetDatabase: target,
      stoppedConfirmed: true
    })
  );
});

test("backup during scoring restores a single consistent score/revision snapshot", async (t) => {
  const { backupDatabase } = require("../scripts/backup"),
    { restoreDatabase } = require("../scripts/restore");
  const h = await createHarness();
  t.after(() => h.close());
  const f = await competition(h, 1);
  await require("../services/reception")
    .createReceptionService(h)
    .start(f.actor, { groupId: f.groups[0].id, cleared: true, expectedRevision: 0 });
  const scoring = require("../services/scoring").createScoringService(h);
  await scoring.ingest(shotEnvelope({ lane: 1 }, h.clock.now()));
  const destination = path.join(h.dataDir, "concurrent.sql");
  const backup = backupDatabase({ connectionConfig: h.db.options, destination });
  for (let num = 2; num <= 8; num++)
    await scoring.ingest(shotEnvelope({ lane: 1, num }, h.clock.now()));
  await backup;
  const admin = await require("mysql2/promise").createConnection(testConnection()),
    target = "shooter_test_concurrent_" + Date.now();
  await admin.query("CREATE DATABASE `" + target + "`");
  t.after(async () => {
    await admin.query("DROP DATABASE `" + target + "`");
    await admin.end();
  });
  await restoreDatabase({
    connectionConfig: h.db.options,
    backupPath: destination,
    targetDatabase: target,
    stoppedConfirmed: true
  });
  const db = require("../db").openDatabase({ ...h.db.options, database: target });
  t.after(() => db.close());
  const count = Number(
    (await db.query("SELECT COUNT(*) n FROM shooting_scores WHERE status='accepted'"))[0].n
  );
  const [r] = await db.query("SELECT revision FROM shooting_rounds WHERE id=?", [f.roundId]);
  const [g] = await db.query("SELECT revision FROM shooting_groups WHERE id=?", [f.groups[0].id]);
  assert.ok(count >= 1 && count <= 8);
  assert.equal(Number(r.revision), count + 2);
  assert.equal(Number(g.revision), count + 1);
});
