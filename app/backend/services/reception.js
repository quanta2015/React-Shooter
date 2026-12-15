const { randomUUID } = require("node:crypto");
const { requireAdmin } = require("./accounts");
const { AppError } = require("../middleware/errorHandler");
const {
  json,
  sqlTime,
  requireRevision,
  roundForUpdate,
  changed,
  audit
} = require("../domain/common");
function createReceptionService({ db, clock, transport, events }) {
  const ready = () => {
    if (!transport.isReady()) throw new AppError("MQTT_OFFLINE", "MQTT订阅未就绪", 503);
  };
  async function mutate(actor, input, action) {
    requireAdmin(actor);
    return db.withVenueLock(tx=>mutateInTransaction(tx,actor,input,action));
  }
  async function mutateInTransaction(tx,actor,input,action) {
      require("./displayControl").operator(actor);
      const [g0] = await tx.query("SELECT round_id FROM shooting_groups WHERE id=?", [
        input.groupId
      ]);
      if (!g0) throw new AppError("NOT_FOUND", "分组不存在", 404);
      const round = await roundForUpdate(tx, g0.round_id);
      const [g] = await tx.query("SELECT * FROM shooting_groups WHERE id=? FOR UPDATE", [
        input.groupId
      ]);
      const windows = json(g.receive_windows),
        last = windows.at(-1);
      if (
        action === "start" &&
        g.status === "running" &&
        last?.startRevision === input.expectedRevision
      )
        return result(g);
      requireRevision(g, input.expectedRevision);
      if (round.locked_at) throw new AppError("ROUND_LOCKED", "来源轮已锁定", 409);
      const now = clock.now();
      if (action === "start" || action === "resume") {
        ready();
        const [active] = await tx.query(
          "SELECT id FROM shooting_groups WHERE status IN ('running','paused')"
        );
        if (active && String(active.id) !== String(g.id))
          throw new AppError("VENUE_BUSY", "场地正在被另一组占用", 409);
        if (action === "start") {
          if (g.status !== "waiting")
            throw new AppError("INVALID_STATE", "该组不处于待开始状态", 409);
          if (input.cleared !== true) throw new AppError("CLEAR_REQUIRED", "请先在靶机清零并确认");
          const [prior] = await tx.query(
            "SELECT id FROM shooting_groups WHERE round_id=? AND group_no<? AND status<>'completed' LIMIT 1",
            [g.round_id, g.group_no]
          );
          if (prior) throw new AppError("GROUP_ORDER", "请按组号顺序开始", 409);
          if (
            !(await tx.query("SELECT id FROM round_participants WHERE group_id=? LIMIT 1", [g.id]))
              .length
          )
            throw new AppError("EMPTY_GROUP", "分组没有学生");
        } else if (g.status !== "paused")
          throw new AppError("INVALID_STATE", "只有暂停的组可以恢复", 409);
        const window = {
          id: randomUUID(),
          startAt: now,
          endAt: null,
          startRevision: input.expectedRevision
        };
        windows.push(window);
        await tx.query(
          "UPDATE shooting_groups SET status='running',revision=revision+1,current_window_id=?,receive_started_at=?,receive_ended_at=NULL,receive_windows=?,cleared_at=IF(?, ?, cleared_at),cleared_by=IF(?, ?, cleared_by) WHERE id=?",
          [
            window.id,
            sqlTime(now),
            JSON.stringify(windows),
            action === "start",
            sqlTime(now),
            action === "start",
            actor.id,
            g.id
          ]
        );
        await tx.query(
          "UPDATE shooting_rounds SET status='active',started_at=COALESCE(started_at,?),revision=revision+1 WHERE id=?",
          [sqlTime(now), g.round_id]
        );
      } else if (action === "pause") {
        if (g.status !== "running")
          throw new AppError("INVALID_STATE", "只有接收中的组可以暂停", 409);
        last.endAt = now;
        await tx.query(
          "UPDATE shooting_groups SET status='paused',revision=revision+1,receive_ended_at=?,receive_windows=? WHERE id=?",
          [sqlTime(now), JSON.stringify(windows), g.id]
        );
        await tx.query("UPDATE shooting_rounds SET revision=revision+1 WHERE id=?", [g.round_id]);
      } else if (action === "next") {
        ready();
        if (g.status !== "completed")
          throw new AppError("INCOMPLETE_GROUP", "本组尚未全部完成10发", 409);
        if (input.cleared !== true) throw new AppError("CLEAR_REQUIRED", "请先在靶机清零并确认");
        const [next] = await tx.query(
          "SELECT * FROM shooting_groups WHERE round_id=? AND group_no=? FOR UPDATE",
          [g.round_id, g.group_no + 1]
        );
        if (!next) throw new AppError("NO_NEXT_GROUP", "本轮已无下一组", 409);
        if (next.status !== "waiting") throw new AppError("INVALID_STATE", "下一组已开始", 409);
        await tx.query(
          "UPDATE shooting_groups SET cleared_at=?,cleared_by=?,revision=revision+1 WHERE id=?",
          [sqlTime(now), actor.id, next.id]
        );
        await audit(tx, "shooting_groups", g.id, {
          action,
          actorId: actor.id,
          at: now,
          nextGroupId: String(next.id)
        });
        changed(tx, events, g.round_id);
        return result({ ...next, revision: Number(next.revision) + 1 });
      }
      await audit(tx, "shooting_groups", g.id, {
        action,
        actorId: actor.id,
        at: now,
        cleared: input.cleared === true
      });
      changed(tx, events, g.round_id);
      const [updated] = await tx.query("SELECT * FROM shooting_groups WHERE id=?", [g.id]);
      return result(updated);
  }
  return {
    mutateInTransaction,
    start: (a, i) => mutate(a, i, "start"),
    pause: (a, i) => mutate(a, i, "pause"),
    resume: (a, i) => mutate(a, i, "resume"),
    next: (a, i) => mutate(a, i, "next"),
    async recoverAfterRestart() {
      await db.withVenueLock(async (tx) => {
        const groups = await tx.query(
          "SELECT * FROM shooting_groups WHERE status='running' FOR UPDATE"
        );
        for (const g of groups) {
          const windows = json(g.receive_windows);
          windows.at(-1).endAt = clock.now();
          await tx.query(
            "UPDATE shooting_groups SET status='paused',receive_ended_at=?,receive_windows=?,revision=revision+1 WHERE id=?",
            [sqlTime(clock.now()), JSON.stringify(windows), g.id]
          );
          await audit(tx, "shooting_groups", g.id, { action: "restart_pause", at: clock.now() });
          await tx.query("UPDATE shooting_rounds SET revision=revision+1 WHERE id=?", [g.round_id]);
          changed(tx, events, g.round_id);
        }
      });
    }
  };
}
function result(g) {
  return {
    groupId: String(g.id),
    state: g.status,
    revision: Number(g.revision),
    windowId: g.current_window_id
  };
}
module.exports = { createReceptionService };
