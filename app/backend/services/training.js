const { roundForUpdate, requireRevision, changed, audit } = require("../domain/common");
const {
  buildFirstPlacements,
  studentOf,
  insertPlacements,
  gunForLane
} = require("../domain/grouping");
const { requireAdmin } = require("./accounts");
const { AppError } = require("../middleware/errorHandler");
function createTrainingService({ db, clock, events }) {
  return {
    async create(actor, { name, mode }) {
      requireAdmin(actor);
      if (
        typeof name !== "string" ||
        !name.trim() ||
        name.length > 128 ||
        !["rifle", "pistol", "mixed"].includes(mode)
      )
        throw new AppError("INVALID_TRAINING", "请填写训练名称并选择模式");
      const r = await db.query(
        "INSERT INTO shooting_rounds(round_no,training_name,mode,created_by,action_history) VALUES(1,?,?,?,?)",
        [
          name.trim(),
          mode,
          actor.id,
          JSON.stringify([{ action: "create", actorId: actor.id, at: clock.now() }])
        ]
      );
      return { trainingId: String(r.insertId), roundId: String(r.insertId), revision: 0 };
    },
    async regroup(actor, { roundId, mode, expectedRevision }) {
      requireAdmin(actor);
      if (!["rifle", "pistol", "mixed"].includes(mode))
        throw new AppError("INVALID_MODE", "请选择模式");
      return db.withVenueLock(async (tx) => {
        const r = await roundForUpdate(tx, roundId);
        requireRevision(r, expectedRevision);
        if (r.round_no !== 1 || r.started_at)
          throw new AppError("ROUND_LOCKED", "已开始或复赛轮次不能重新分组", 409);
        const students = (
          await tx.query("SELECT * FROM students WHERE training_id=? ORDER BY import_order", [
            roundId
          ])
        ).map(studentOf);
        if (!students.length) throw new AppError("EMPTY_ROSTER", "请先导入学生");
        await tx.query("DELETE FROM round_participants WHERE round_id=?", [roundId]);
        await tx.query("DELETE FROM shooting_groups WHERE round_id=?", [roundId]);
        await insertPlacements(tx, roundId, buildFirstPlacements(students, mode), students);
        await tx.query("UPDATE shooting_rounds SET mode=?,revision=revision+1 WHERE id=?", [
          mode,
          roundId
        ]);
        await audit(tx, "shooting_rounds", roundId, {
          action: "regroup",
          actorId: actor.id,
          at: clock.now()
        });
        changed(tx, events, roundId);
        return {
          trainingId: String(roundId),
          roundId: String(roundId),
          revision: expectedRevision + 1
        };
      });
    },
    async swap(actor, { roundId, leftAssignmentId, rightAssignmentId, expectedRevision }) {
      requireAdmin(actor);
      return db.withVenueLock(async (tx) => {
        const r = await roundForUpdate(tx, roundId);
        requireRevision(r, expectedRevision);
        if (r.round_no !== 1 || r.started_at)
          throw new AppError("ROUND_LOCKED", "已开始或复赛轮次不能交换靶位", 409);
        const ps = await tx.query(
          "SELECT * FROM round_participants WHERE round_id=? AND id IN (?,?) FOR UPDATE",
          [roundId, leftAssignmentId, rightAssignmentId]
        );
        if (ps.length !== 2) throw new AppError("INVALID_SWAP", "请选择两个不同参赛学生");
        await tx.query("DELETE FROM round_participants WHERE id IN (?,?)", [
          leftAssignmentId,
          rightAssignmentId
        ]);
        for (let i = 0; i < 2; i++) {
          const p = ps[i],
            target = ps[1 - i];
          await tx.query(
            "INSERT INTO round_participants(id,round_id,group_id,student_id,lane,gun,student_snapshot) VALUES(?,?,?,?,?,?,?)",
            [
              p.id,
              roundId,
              target.group_id,
              p.student_id,
              target.lane,
              gunForLane(target.lane),
              JSON.stringify(p.student_snapshot)
            ]
          );
        }
        await tx.query("UPDATE shooting_rounds SET revision=revision+1 WHERE id=?", [roundId]);
        await tx.query("UPDATE shooting_groups SET revision=revision+1 WHERE id IN (?,?)", [ps[0].group_id,ps[1].group_id]);
        await audit(tx, "shooting_rounds", roundId, {
          action: "swap",
          actorId: actor.id,
          at: clock.now(),
          leftAssignmentId,
          rightAssignmentId
        });
        changed(tx, events, roundId);
        return {
          trainingId: String(roundId),
          roundId: String(roundId),
          revision: expectedRevision + 1
        };
      });
    }
  };
}
module.exports = { createTrainingService };
