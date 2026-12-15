const fs = require("node:fs/promises");
const { identifier, withOptions, run } = require("./mysql-tools");
const { openDatabase } = require("../db");
async function restoreDatabase({ connectionConfig, backupPath, targetDatabase, stoppedConfirmed }) {
  if (stoppedConfirmed !== true) throw Error("恢复前必须停止后端，并显式确认停服");
  identifier(targetDatabase);
  if (!connectionConfig) connectionConfig = require("../config").loadConfig().database;
  const target = { ...connectionConfig, database: targetDatabase },
    db = openDatabase(target);
  try {
    const [count] = await db.query(
      "SELECT COUNT(*) n FROM information_schema.tables WHERE table_schema=?",
      [targetDatabase]
    );
    if (Number(count.n) !== 0) throw Error("只允许恢复到新的空数据库");
    const input = await fs.open(backupPath, "r");
    try {
      await withOptions(target, (options) =>
        run(
          process.env.MYSQL_BIN || "mysql",
          ["--defaults-extra-file=" + options, "--binary-mode=1", "--database=" + targetDatabase],
          [input.fd, "ignore", "pipe"]
        )
      );
    } finally {
      await input.close();
    }
    const [tables] = await db.query(
      "SELECT COUNT(*) n FROM information_schema.tables WHERE table_schema=?",
      [targetDatabase]
    );
    const rows=await db.query("SELECT table_name AS name FROM information_schema.tables WHERE table_schema=?",[targetDatabase]);
    const names=new Set(rows.map(r=>r.name));
    const required=['app_users','students','shooting_rounds','shooting_groups','round_participants','shooting_scores'];
    if(!required.every(name=>names.has(name)) || ![6,7].includes(Number(tables.n)) || (Number(tables.n)===7&&!names.has('live_display_control')))throw Error('恢复后的数据库不是预期业务结构');
    await require('./migrations/display-control').migrate(db);
  } finally {
    await db.close();
  }
}
async function main() {
  require("dotenv").config();
  const [file, target, flag] = process.argv.slice(2);
  if (!file || !target || flag !== "--stopped")
    throw Error("用法：node scripts/restore.js backup.sql 新空库名 --stopped");
  await restoreDatabase({ backupPath: file, targetDatabase: target, stoppedConfirmed: true });
  console.log(
    "业务表及大屏共享选择恢复已验证；请配置DB_NAME并在启动后检查暂停状态。MQTT配置旁文件需人工核对后复制回DATA_DIR。"
  );
}
if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
module.exports = { restoreDatabase };
