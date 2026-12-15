const ExcelJS = require("exceljs");
const { parse } = require("csv-parse/sync");
const HEADERS = ["组织", "用户ID", "姓名", "性别", "年龄", "班级", "年级"];
async function parseStudents({ buffer, filename }) {
  const errors = [],
    rows = [];
  let records = [];
  try {
    if (/\.xlsx$/i.test(filename)) {
      const w = new ExcelJS.Workbook();
      await w.xlsx.load(buffer);
      const s = w.worksheets[0];
      if (!s) throw Error("工作表为空");
      s.eachRow({ includeEmpty: false }, (r, n) => {
        const values = [];
        for (let i = 1; i <= Math.max(r.cellCount, 7); i++) {
          const v = r.getCell(i).value;
          if (v && typeof v === "object") {
            errors.push({ row: n, column: HEADERS[i - 1], reason: "不支持公式或非文本单元格" });
            values.push("");
          } else if (
            i === 2 &&
            typeof v === "number" &&
            (!Number.isSafeInteger(v) || String(v).length >= 16)
          ) {
            errors.push({ row: n, column: "用户ID", reason: "长ID必须为文本格式" });
            values.push("");
          } else values.push(v == null ? "" : String(v));
        }
        records.push({ values, row: n });
      });
    } else if (/\.csv$/i.test(filename)) {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
      const data = parse(text, {
        bom: true,
        skip_empty_lines: true,
        relax_column_count: true,
        info: true
      });
      let previous = 0,
        emptyLines = 0;
      records = data.map((d) => {
        const row = previous + 1 + d.info.empty_lines - emptyLines;
        emptyLines = d.info.empty_lines;
        previous = d.info.lines;
        return { values: d.record, row };
      });
    } else throw Error("只支持CSV或XLSX");
  } catch (e) {
    return { rows, errors: [{ row: 1, column: "文件", reason: "无法解析文件：" + e.message }] };
  }
  const first = records.shift();
  if (!first || first.values.length !== 7 || HEADERS.some((h, i) => first.values[i]?.trim() !== h))
    return {
      rows,
      errors: [
        { row: first?.row || 1, column: "表头", reason: "表头必须依次为：" + HEADERS.join("、") }
      ]
    };
  if (records.length > 10000)
    return { rows, errors: [{ row: 10002, column: "文件", reason: "最多10000行" }] };
  const seen = new Set();
  for (const { values, row } of records) {
    const v = Array.from({ length: 7 }, (_, i) => (values[i] || "").trim());
    if (v.every((x) => !x)) continue;
    const err = (i, reason) => errors.push({ row, column: HEADERS[i], reason });
    if (values.length > 7) err(6, "列数超过模板");
    for (const [i, max] of [
      [0, 128],
      [1, 64],
      [2, 64],
      [5, 64],
      [6, 64]
    ]) {
      if ((i < 3 && !v[i]) || v[i].length > max) err(i, `必填且长度不超过${max}`);
    }
    if (seen.has(v[1])) err(1, "同一名单ID重复");
    seen.add(v[1]);
    if (v[3] && !["男", "女", "未知"].includes(v[3])) err(3, "性别仅支持男、女、未知");
    if (v[4] && (!/^\d+$/.test(v[4]) || Number(v[4]) > 120)) err(4, "年龄需为0–120整数");
    rows.push({
      organization: v[0],
      externalId: v[1],
      name: v[2],
      gender: v[3] || null,
      age: v[4] ? Number(v[4]) : null,
      className: v[5] || null,
      grade: v[6] || null,
      importOrder: rows.length + 1,
      rowNumber: row
    });
  }
  if (!rows.length) errors.push({ row: 2, column: "文件", reason: "名单不能为空" });
  return { rows, errors };
}
module.exports = { parseStudents, HEADERS };
