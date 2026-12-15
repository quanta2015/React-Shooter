const {loadRoundResults:loadRanking}=require("../domain/round-results");
const { buildNextPlacements, insertPlacements } = require("../domain/grouping");
const { requireAdmin } = require("./accounts");
const { AppError } = require("../middleware/errorHandler");
const { json, sqlTime, roundForUpdate, changed, audit } = require("../domain/common");
function prepare(ranking, n, tieSelection = []) {
  if (!Number.isInteger(n) || n < 1 || n > ranking.rows.length)
    throw new AppError("INVALID_TOP_N", "晋级人数需为1至本轮人数的整数");
  if (!ranking.official) throw new AppError("ROUND_INCOMPLETE", "本轮全部完成后才能生成复赛", 409);
  const cutoff = ranking.rows[n - 1].totalTenths,
    above = ranking.rows.filter((r) => r.totalTenths > cutoff),
    ties = ranking.rows.filter((r) => r.totalTenths === cutoff),
    slots = n - above.length,
    hasTie = ties.length > slots;
  const automaticIds = (hasTie ? above : above.concat(ties)).map((r) => r.id),
    tieCandidateIds = hasTie ? ties.map((r) => r.id) : [];
  if (
    !Array.isArray(tieSelection) ||
    new Set(tieSelection).size !== tieSelection.length ||
    tieSelection.some((id) => !tieCandidateIds.includes(id)) ||
    tieSelection.length > (hasTie ? slots : 0)
  )
    throw new AppError("INVALID_TIE_SELECTION", "同分选择不符合边界名额");
  const selectedIds = automaticIds.concat(tieSelection),
    selected = ranking.rows.filter((r) => selectedIds.includes(r.id));
  const advancers = selected.map((r) => ({
    student: r.student,
    sourceAssignmentId: r.id,
    sourceRank: r.rank,
    sourceTotalTenths: r.totalTenths,
    gun: r.gun
  }));
  return {
    sourceRoundId: ranking.roundId,
    sourceRevision: ranking.revision,
    n,
    automaticIds,
    tieCandidateIds,
    tieSlots: hasTie ? slots : 0,
    selectedIds,
    placements: selectedIds.length === n ? buildNextPlacements(advancers) : [],
    advancers
  };
}
function createPromotionService({ db, clock, events }) {
  return {
    async ranking({ roundId, filters = {} }) {
      const result = await db.readSnapshot(tx => loadRanking(tx, roundId));
      delete result.round;
      for (const key of ["rows", "incomplete"])
        result[key] = result[key].filter(
          (r) =>
            (!filters.groupId || r.groupId === String(filters.groupId)) &&
            (!filters.gun || r.gun === filters.gun) &&
            ["className", "organization", "grade"].every(
              (k) => !filters[k] || r.student[k] === filters[k]
            )
        );
      return result;
    },
    async preview(actor, { sourceRoundId, n, tieSelection }) {
      requireAdmin(actor);
      const p = prepare(await db.readSnapshot(tx => loadRanking(tx, sourceRoundId)), n, tieSelection);
      delete p.advancers;
      return p;
    },
    async create(actor, input) {
      requireAdmin(actor);
      const { sourceRoundId, n, tieSelection = [], reason = "", sourceRevision } = input;
      return db.withVenueLock(async (tx) => {
        const r = await roundForUpdate(tx, sourceRoundId);
        const [existing] = await tx.query("SELECT * FROM shooting_rounds WHERE source_round_id=?", [
          sourceRoundId
        ]);
        if (existing) {
          const snap = json(existing.promotion_snapshot);
          if (
            snap.n !== n ||
            snap.sourceRevision !== sourceRevision ||
            JSON.stringify([...snap.tieSelection].sort()) !==
              JSON.stringify([...tieSelection].sort())
          )
            throw new AppError("PROMOTION_EXISTS", "已生成后续轮，不能更改晋级名单", 409);
          return { roundId: String(existing.id), created: false };
        }
        if (Number(r.revision) !== sourceRevision)
          throw new AppError("STALE_REVISION", "来源成绩已更新，请重新预览", 409);
        const ranking = await loadRanking(tx, sourceRoundId),
          p = prepare(ranking, n, tieSelection);
        if (p.selectedIds.length !== n)
          throw new AppError("TIE_REQUIRED", "请选择足额的边界同分学生");
        if (p.tieSlots && (!reason.trim() || reason.length > 255))
          throw new AppError("TIE_REASON", "请填写同分选择原因");
        const snapshot = { ...p, tieSelection, reason };
        delete snapshot.advancers;
        const inserted = await tx.query(
          "INSERT INTO shooting_rounds(root_round_id,source_round_id,round_no,training_name,mode,top_n,promotion_snapshot,created_by) VALUES(?,?,?,?,?,?,?,?)",
          [
            r.root_round_id || r.id,
            r.id,
            r.round_no + 1,
            r.training_name,
            r.mode,
            n,
            JSON.stringify(snapshot),
            actor.id
          ]
        );
        const nextId = String(inserted.insertId);
        await insertPlacements(
          tx,
          nextId,
          p.placements,
          p.advancers.map((a) => a.student),
          p.advancers
        );
        await tx.query("UPDATE shooting_rounds SET locked_at=?,revision=revision+1 WHERE id=?", [
          sqlTime(clock.now()),
          r.id
        ]);
        await audit(tx, "shooting_rounds", r.id, {
          action: "promote",
          actorId: actor.id,
          at: clock.now(),
          nextId,
          n,
          reason
        });
        changed(tx, events, r.id);
        return { roundId: nextId, created: true };
      });
    }
  };
}
module.exports = { createPromotionService };
