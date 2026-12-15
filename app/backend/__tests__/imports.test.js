const { test } = require("node:test");
const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");
const { createHarness } = require("./support/harness");
const { seedRound } = require("./support/fixtures");
const header = "组织,用户ID,姓名,性别,年龄,班级,年级\n";
test("CSV preserves textual IDs, BOM and multiline quoted fields and reports source lines", async () => {
  const { parseStudents } = require("../imports/parser");
  const p = await parseStudents({
    filename: "r.csv",
    buffer: Buffer.from(
      "\ufeff" +
        header +
        '"实验,学校",001234,"张\n三",,,,\n实验,110110195008290000,李四,,,,\n实验,001234,王五,,,,\n'
    )
  });
  assert.equal(p.rows[0].externalId, "001234");
  assert.equal(p.rows[0].name, "张\n三");
  assert.equal(p.rows[1].externalId, "110110195008290000");
  assert.ok(p.errors.some((e) => e.row === 5));
  assert.ok(
    (await parseStudents({ filename: "r.csv", buffer: Buffer.from("组织,用户ID,姓名,姓名\n") }))
      .errors.length
  );
});
test("XLSX rejects numeric long ID and formulas while allowing blank optionals", async () => {
  const { parseStudents } = require("../imports/parser");
  const w = new ExcelJS.Workbook(),
    s = w.addWorksheet("学生");
  s.addRow(header.trim().split(","));
  s.addRow(["学校", 1234567890123456, "姓名"]);
  s.addRow(["学校", "001234", { formula: "1+1", result: "姓名" }]);
  const p = await parseStudents({ filename: "r.xlsx", buffer: await w.xlsx.writeBuffer() });
  assert.ok(p.errors.some((e) => e.row === 2 && e.column === "用户ID"));
  assert.ok(p.errors.some((e) => e.row === 3));
  const good = await parseStudents({
    filename: "r.csv",
    buffer: Buffer.from(header + "学校,001234,张三,,,,\n")
  });
  assert.equal(good.errors.length, 0);
});
test("import commits once atomically, binds actor/training, and rejects invalid or expired previews", async (t) => {
  const { createImportsService } = require("../services/imports");
  const { createTrainingService } = require("../services/training");
  const h = await createHarness();
  t.after(() => h.close());
  const { actor } = await seedRound(h.db);
  const training = createTrainingService(h),
    imports = createImportsService(h);
  const a = await training.create(actor, { name: "学校第一场", mode: "mixed" }),
    b = await training.create(actor, { name: "学校第二场", mode: "rifle" });
  const file = { filename: "r.csv", buffer: Buffer.from(header + "学校,001234,张三,,,,\n") };
  const p = await imports.preview(actor, { trainingId: a.trainingId, file });
  await assert.rejects(() =>
    imports.commit({ ...actor, id: "999" }, { trainingId: a.trainingId, previewId: p.id })
  );
  await assert.rejects(() => imports.commit(actor, { trainingId: b.trainingId, previewId: p.id }));
  assert.equal(
    (await imports.commit(actor, { trainingId: a.trainingId, previewId: p.id })).count,
    1
  );
  assert.equal(
    (await imports.commit(actor, { trainingId: a.trainingId, previewId: p.id })).count,
    1
  );
  const bad = await imports.preview(actor, {
    trainingId: b.trainingId,
    file: {
      filename: "r.csv",
      buffer: Buffer.from(header + "学校,001234,张三,,,,\n学校,001234,张三,,,,\n")
    }
  });
  await assert.rejects(() =>
    imports.commit(actor, { trainingId: b.trainingId, previewId: bad.id })
  );
  assert.equal(
    Number(
      (await h.db.query("SELECT COUNT(*) n FROM students WHERE training_id=?", [b.trainingId]))[0].n
    ),
    0
  );
  const q = await imports.preview(actor, { trainingId: b.trainingId, file });
  h.setNow(h.clock.now() + 1800001);
  await assert.rejects(() => imports.commit(actor, { trainingId: b.trainingId, previewId: q.id }));
  const fresh = await imports.preview(actor, { trainingId: b.trainingId, file });
  assert.equal(
    (await imports.commit(actor, { trainingId: b.trainingId, previewId: fresh.id })).count,
    1
  );
});
