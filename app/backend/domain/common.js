const { AppError } = require("../middleware/errorHandler");
const json = (v) => (typeof v === "string" ? JSON.parse(v) : v || []);
const sqlTime = (ms) => new Date(ms).toISOString().replace("T", " ").replace("Z", "");
const requireRevision = (row, expected) => {
  if (!Number.isInteger(expected) || Number(row.revision) !== expected)
    throw new AppError("STALE_REVISION", "数据已更新，请刷新后重试", 409);
};
async function roundForUpdate(tx, id) {
  const [r] = await tx.query("SELECT * FROM shooting_rounds WHERE id=? FOR UPDATE", [id]);
  if (!r) throw new AppError("NOT_FOUND", "轮次不存在", 404);
  return r;
}
function changed(tx, events, roundId) {
  tx.afterCommit(() => events?.publish({ type: "snapshot.changed", roundId: String(roundId) }));
}
async function audit(tx, table, id, entry) {
  if (!["shooting_rounds", "shooting_groups", "app_users"].includes(table))
    throw new Error("Invalid audit entity");
  await tx.query(
    `UPDATE ${table} SET action_history=JSON_ARRAY_APPEND(COALESCE(action_history,JSON_ARRAY()),'$',CAST(? AS JSON)) WHERE id=?`,
    [JSON.stringify(entry), id]
  );
}
module.exports = { json, sqlTime, requireRevision, roundForUpdate, changed, audit };
