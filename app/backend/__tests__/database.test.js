const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./support/harness");
const { seedRound } = require("./support/fixtures");
const { initializeEmptyDatabase } = require("../db");

test("schema has six business tables and display state and refuses to initialize an existing database", async (t) => {
  const h = await createHarness();
  t.after(() => h.close());
  const rows = await h.db.query(
    "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE()"
  );
  assert.equal(Number(rows[0].n), 7);
  await assert.rejects(() => initializeEmptyDatabase(h.db), /empty|空/);
});

test("a failed transaction rolls back every write", async (t) => {
  const h = await createHarness();
  t.after(() => h.close());
  await assert.rejects(
    () =>
      h.db.transaction(async (tx) => {
        await tx.query("INSERT INTO app_users(username,password_hash) VALUES('rolled_back','x')");
        throw new Error("rollback marker");
      }),
    /rollback marker/
  );
  assert.equal((await h.db.query("SELECT * FROM app_users")).length, 0);
});

test("database prevents a second active or paused group and releases named locks", async (t) => {
  const h = await createHarness();
  t.after(() => h.close());
  const { actor, roundId, groupId } = await seedRound(h.db);
  const other = await h.db.query("INSERT INTO shooting_groups(round_id,group_no) VALUES(?,2)", [
    roundId
  ]);
  await h.db.query(
    "UPDATE shooting_groups SET status='paused',receive_ended_at=UTC_TIMESTAMP(3) WHERE id=?",
    [groupId]
  );
  await assert.rejects(
    () =>
      h.db.query(
        "UPDATE shooting_groups SET status='paused',receive_ended_at=UTC_TIMESTAMP(3) WHERE id=?",
        [other.insertId]
      ),
    (e) => e.code === "ER_DUP_ENTRY"
  );
  await assert.rejects(
    () =>
      h.db.withVenueLock(async () => {
        throw new Error("lock rollback");
      }),
    /lock rollback/
  );
  assert.equal(
    Number(
      await h.db.withVenueLock(async (tx) => (await tx.query("SELECT 42 AS answer"))[0].answer)
    ),
    42
  );
  await h.db.query(
    "INSERT INTO shooting_rounds(root_round_id,source_round_id,round_no,training_name,mode,top_n,created_by) VALUES(?,?,2,'复赛','mixed',1,?)",
    [roundId, roundId, actor.id]
  );
  await assert.rejects(
    () =>
      h.db.query(
        "INSERT INTO shooting_rounds(root_round_id,source_round_id,round_no,training_name,mode,top_n,created_by) VALUES(?,?,3,'重复复赛','mixed',1,?)",
        [roundId, roundId, actor.id]
      ),
    (e) => e.code === "ER_DUP_ENTRY"
  );
});

test("accepted shots are unique while quarantined messages do not occupy a shot", async (t) => {
  const h = await createHarness();
  t.after(() => h.close());
  const { assignmentId } = await seedRound(h.db);
  const insert = (key, status, participantId) =>
    h.db.query(
      "INSERT INTO shooting_scores(dedupe_key,participant_id,lane,shot_no,score_tenths,topic,raw_payload,shooting_at,received_at,last_received_at,status) VALUES(?,?,1,1,76,'2021/m10/cu/1/display',?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),?)",
      [key, participantId, Buffer.from("{}"), status]
    );
  await insert("id:quarantine", "quarantined", null);
  await insert("id:first", "accepted", assignmentId);
  await assert.rejects(
    () => insert("id:second", "accepted", assignmentId),
    (e) => e.code === "ER_DUP_ENTRY"
  );
  await assert.rejects(
    () => insert("id:first", "quarantined", null),
    (e) => e.code === "ER_DUP_ENTRY"
  );
});
