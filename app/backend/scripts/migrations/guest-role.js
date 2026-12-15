// Idempotent, additive migration for existing installations. Run from app/backend.
async function migrate(db) {
  const [column] = await db.query("SHOW COLUMNS FROM app_users LIKE 'role'");
  if (!column.Type.includes("'guest'"))
    await db.query("ALTER TABLE app_users MODIFY COLUMN role ENUM('admin','viewer','guest') NOT NULL DEFAULT 'viewer' COMMENT 'admin 管理员；viewer 浏览用户；guest 现场大屏用户'");
}
if (require.main === module) {
  require('dotenv').config();
  const db = require('../../db').openDatabase(require('../../config').loadConfig().database);
  migrate(db).then(() => console.log('Guest 角色迁移完成')).catch(e => { console.error(e.code || e.message); process.exitCode = 1; }).finally(() => db.close());
}
module.exports = { migrate };
