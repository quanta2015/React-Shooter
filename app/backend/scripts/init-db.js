require("dotenv").config();
const { openDatabase, initializeEmptyDatabase } = require("../db");
const { loadConfig } = require("../config");
async function main() {
  const db = openDatabase(loadConfig().database);
  try {
    await initializeEmptyDatabase(db);
    console.log("六表数据库初始化完成");
  } finally {
    await db.close();
  }
}
if (require.main === module)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
module.exports = { main };
