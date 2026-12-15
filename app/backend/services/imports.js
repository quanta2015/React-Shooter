const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { parseStudents } = require("../imports/parser");
const { requireAdmin } = require("./accounts");
const { AppError } = require("../middleware/errorHandler");
const { sqlTime, roundForUpdate, changed } = require("../domain/common");
function createImportsService({ db, clock, events, dataDir, config = {} }) {
  const dir = path.join(dataDir || config.dataDir, "previews");
  const filePath = (id) => {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new AppError("INVALID_PREVIEW", "预览不存在", 404);
    return path.join(dir, id + ".json");
  };
  return {
    async preview(actor, { trainingId, file }) {
      requireAdmin(actor);
      const [r] = await db.query("SELECT * FROM shooting_rounds WHERE id=? AND round_no=1", [
        trainingId
      ]);
      if (!r) throw new AppError("NOT_FOUND", "训练不存在", 404);
      if (!file?.buffer || file.buffer.length > 10 * 1024 * 1024)
        throw new AppError("FILE_TOO_LARGE", "文件最大10MiB");
      const parsed = await parseStudents(file);
      const p = {
        id: randomUUID(),
        trainingId: String(trainingId),
        actorId: actor.id,
        filename: path.basename(file.filename),
        ...parsed,
        expiresAt: clock.now() + 1800000
      };
      await fs.mkdir(dir, { recursive: true, mode: 0o700 });
      await fs.writeFile(filePath(p.id), JSON.stringify(p), { mode: 0o600, flag: "wx" });
      return p;
    },
    async commit(actor, { trainingId, previewId }) {
      requireAdmin(actor);
      let p;
      try {
        p = JSON.parse(await fs.readFile(filePath(previewId), "utf8"));
      } catch (e) {
        if (e instanceof AppError) throw e;
        throw new AppError("PREVIEW_EXPIRED", "预览不存在或已过期", 409);
      }
      if (p.actorId !== actor.id || p.trainingId !== String(trainingId))
        throw new AppError("PREVIEW_OWNER", "预览与管理员或训练不匹配", 403);
      return db.transaction(async (tx) => {
        const r = await roundForUpdate(tx, trainingId);
        if (r.import_key === previewId)
          return { trainingId: String(trainingId), count: p.rows.length };
        if (p.expiresAt < clock.now()) throw new AppError("PREVIEW_EXPIRED", "预览已过期", 409);
        if (p.errors.length) throw new AppError("INVALID_ROSTER", "请修正名单错误", 422, p.errors);
        if (r.round_no !== 1 || r.started_at || r.import_key)
          throw new AppError("ROSTER_LOCKED", "训练名单已确认或已开始", 409);
        for (const s of p.rows)
          await tx.query(
            "INSERT INTO students(training_id,external_id,name,organization,gender,age,class_name,grade,import_order) VALUES(?,?,?,?,?,?,?,?,?)",
            [
              trainingId,
              s.externalId,
              s.name,
              s.organization,
              s.gender,
              s.age,
              s.className,
              s.grade,
              s.importOrder
            ]
          );
        await tx.query(
          "UPDATE shooting_rounds SET import_key=?,original_filename=?,imported_at=?,revision=revision+1 WHERE id=?",
          [previewId, p.filename, sqlTime(clock.now()), trainingId]
        );
        changed(tx, events, trainingId);
        return { trainingId: String(trainingId), count: p.rows.length };
      });
    }
  };
}
module.exports = { createImportsService };
