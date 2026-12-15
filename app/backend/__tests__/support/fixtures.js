function makeStudents(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: String(i + 1),
    externalId: `ST${String(i + 1).padStart(6, "0")}`,
    name: `学生${i + 1}`,
    organization: "示例学校",
    gender: i % 2 ? "女" : "男",
    age: 14,
    className: "二年级一班",
    grade: "二年级",
    importOrder: i + 1
  }));
}
async function seedRound(db) {
  const user = await db.query(
    "INSERT INTO app_users(username,password_hash,role) VALUES(?,'not-a-login-hash','admin')",
    ["fixture_" + require("node:crypto").randomUUID().slice(0, 12)]
  );
  const actor = { id: String(user.insertId), role: "admin", username: "fixture_admin" };
  const round = await db.query(
    "INSERT INTO shooting_rounds(round_no,training_name,mode,created_by) VALUES(1,'测试训练','mixed',?)",
    [actor.id]
  );
  const roundId = String(round.insertId);
  const group = await db.query("INSERT INTO shooting_groups(round_id,group_no) VALUES(?,1)", [
    roundId
  ]);
  const groupId = String(group.insertId);
  const student = await db.query(
    "INSERT INTO students(training_id,external_id,name,organization,import_order) VALUES(?,'ST000001','学生1','示例学校',1)",
    [roundId]
  );
  const studentId = String(student.insertId);
  const participant = await db.query(
    "INSERT INTO round_participants(round_id,group_id,student_id,lane,gun,student_snapshot) VALUES(?,?,?,1,'rifle',?)",
    [roundId, groupId, studentId, JSON.stringify({ name: "学生1" })]
  );
  return { actor, roundId, groupId, studentId, assignmentId: String(participant.insertId) };
}
module.exports = { makeStudents, seedRound };

async function competition(h, count = 14, mode = "mixed") {
  const { actor } = await seedRound(h.db);
  const training = require("../../services/training").createTrainingService(h);
  const { roundId } = await training.create(actor, { name: "合成训练", mode });
  for (const s of makeStudents(count))
    await h.db.query(
      "INSERT INTO students(training_id,external_id,name,organization,import_order) VALUES(?,?,?,?,?)",
      [roundId, s.externalId, s.name, s.organization, s.importOrder]
    );
  await training.regroup(actor, { roundId, mode, expectedRevision: 0 });
  const groups = await h.db.query(
    "SELECT * FROM shooting_groups WHERE round_id=? ORDER BY group_no",
    [roundId]
  );
  return { actor, training, roundId, groups };
}
module.exports.competition = competition;
function shotEnvelope(overrides = {}, receivedAtMs = Date.parse("2026-11-30T09:00:00+08:00")) {
  const lane = overrides.lane ?? 11;
  return {
    topic: `2021/m10/cu/${lane}/display`,
    payload: Buffer.from(
      JSON.stringify({
        lane,
        num: 1,
        score: 7.6,
        x: 2.36,
        y: 26.42,
        projectInfo: { matchProjectName: lane <= 8 ? "男子10米气步枪" : "男子10米气手枪" },
        playerName: "110110195008290000",
        shootingTime: new Date(receivedAtMs).toISOString(),
        deviceId: "SYNTHETIC-" + lane,
        scoreId: require("node:crypto").randomUUID(),
        ...overrides
      })
    ),
    retained: false,
    receivedAtMs
  };
}
module.exports.shotEnvelope = shotEnvelope;
