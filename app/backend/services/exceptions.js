const { requireAdmin } = require("./accounts");
const { AppError } = require("../middleware/errorHandler");
const { normalizeMessage } = require("../mqtt/normalize");
const { recordShotTx } = require("./scoring");
const { requireRevision, roundForUpdate, json } = require("../domain/common");
function createExceptionsService({ db, clock, transport, events, config = {} }) {
  return {
    async list(actor, { page = 1, reason, lane, from, to } = {}) {
      requireAdmin(actor);
      page = Number(page);
      if (!Number.isInteger(page) || page < 1 || page > 1000000)
        throw new AppError("INVALID_PAGE", "页码需为正整数");
      const params = [],
        where = ["(status='quarantined' OR conflict_count>0)"];
      if (reason === "ID_COLLISION") where.push("conflict_count>0");
      else if (reason) {
        where.push("reason LIKE ?");
        params.push("%" + String(reason).slice(0, 255) + "%");
      }
      if (lane) {
        const n = Number(lane);
        if (!Number.isInteger(n) || n < 1 || n > 14)
          throw new AppError("INVALID_LANE", "靶位需为1至14");
        where.push("lane=?");
        params.push(n);
      }
      for (const [key, value, operator] of [
        ["from", from, ">="],
        ["to", to, "<="]
      ])
        if (value) {
          const time = Date.parse(value);
          if (!Number.isFinite(time)) throw new AppError("INVALID_TIME", "时间筛选格式错误");
          where.push("received_at " + operator + " ?");
          params.push(require("../domain/common").sqlTime(time));
        }
      if (from && to && Date.parse(from) > Date.parse(to))
        throw new AppError("INVALID_TIME", "开始时间不能晚于结束时间");
      const clause = where.join(" AND "),
        [count] = await db.query("SELECT COUNT(*) n FROM shooting_scores WHERE " + clause, params);
      const rows = await db.query(
        `SELECT id,lane,shot_no,score_tenths,reason,status,conflict_count,delivery_count,received_at FROM shooting_scores WHERE ${clause} ORDER BY id DESC LIMIT 50 OFFSET ?`,
        [...params, (page - 1) * 50]
      );
      return {
        rows,
        page,
        total: Number(count.n),
        pageSize: 50,
        pages: Math.ceil(Number(count.n) / 50)
      };
    },
    async detail(actor, messageId) {
      requireAdmin(actor);
      const [m] = await db.query("SELECT * FROM shooting_scores WHERE id=?", [messageId]);
      if (!m) throw new AppError("NOT_FOUND", "消息不存在", 404);
      return {
        ...m,
        raw_payload: undefined,
        rawPayloadBase64: m.raw_payload.toString("base64"),
        rawText: m.raw_payload.toString("utf8")
      };
    },
    async claim(actor, { messageId, assignmentId, roundId, groupId, reason, expectedRevision }) {
      requireAdmin(actor);
      if (typeof reason !== "string" || !reason.trim() || reason.length > 255)
        throw new AppError("CLAIM_REASON", "请填写认领原因（最多255字）");
      return db.withVenueLock(async (tx) => {
        const [p] = await tx.query("SELECT * FROM round_participants WHERE id=?", [assignmentId]);
        if (!p) throw new AppError("NOT_FOUND", "参赛学生不存在", 404);
        if (String(p.round_id) !== String(roundId) || String(p.group_id) !== String(groupId))
          throw new AppError(
            "TARGET_CONTEXT_MISMATCH",
            "目标学生与当前轮次或分组不一致，请重新选择"
          );
        const round = await roundForUpdate(tx, p.round_id);
        requireRevision(round, expectedRevision);
        if (round.locked_at) throw new AppError("ROUND_LOCKED", "已生成下一轮，来源成绩锁定", 409);
        const [m] = await tx.query("SELECT * FROM shooting_scores WHERE id=? FOR UPDATE", [
          messageId
        ]);
        if (!m || m.participant_id || m.status !== "quarantined")
          throw new AppError("MESSAGE_USED", "只能认领未关联的异常成绩", 409);
        const parsed = normalizeMessage(
          { topic: m.topic, payload: m.raw_payload, retained: Boolean(m.is_retained) },
          config
        );
        if (!parsed.shot) throw new AppError("INVALID_SHOT", "原始成绩无合法的分数、发次或时间");
        const history = json(m.history_json);
        history.push({
          action: "claim",
          actorId: actor.id,
          at: clock.now(),
          reason,
          originalReason: m.reason,
          assignmentId
        });
        await tx.query("UPDATE shooting_scores SET history_json=? WHERE id=?", [
          JSON.stringify(history),
          m.id
        ]);
        const recorded = await recordShotTx(
          { tx, clock, transport, events },
          {
            messageId,
            assignmentId,
            shot: parsed.shot,
            actorId: actor.id,
            claimReason: reason.trim()
          }
        );
        return { status: "accepted", messageId, ...recorded };
      });
    }
  };
}
module.exports = { createExceptionsService };
