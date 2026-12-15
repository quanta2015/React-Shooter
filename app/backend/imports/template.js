const ExcelJS = require("exceljs");
const { HEADERS } = require("./parser");
async function template(format) {
  if (format === "csv") return Buffer.from("\ufeff" + HEADERS.join(",") + "\r\n");
  const w = new ExcelJS.Workbook(),
    s = w.addWorksheet("学生名单");
  s.addRow(HEADERS);
  s.columns.forEach((c) => (c.width = 22));
  s.getColumn(2).numFmt = "@";
  s.getRow(1).font = { bold: true };
  return Buffer.from(await w.xlsx.writeBuffer());
}
module.exports = { template };
