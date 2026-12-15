const ddl=`CREATE TABLE IF NOT EXISTS live_display_control (
 id TINYINT UNSIGNED PRIMARY KEY,
 training_id BIGINT UNSIGNED NULL, round_id BIGINT UNSIGNED NULL, group_id BIGINT UNSIGNED NULL,
 revision INT UNSIGNED NOT NULL DEFAULT 0, updated_by BIGINT UNSIGNED NULL,
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 CONSTRAINT ck_display_singleton CHECK(id=1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`;
async function migrate(db){await db.query(ddl);await db.query('INSERT IGNORE INTO live_display_control(id) VALUES(1)');}
if(require.main===module){require('dotenv').config();const db=require('../../db').openDatabase(require('../../config').loadConfig().database);migrate(db).then(()=>console.log('共享大屏选择迁移完成')).catch(e=>{console.error(e.code||e.message);process.exitCode=1;}).finally(()=>db.close());}
module.exports={ddl,migrate};
