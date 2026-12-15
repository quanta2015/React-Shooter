const mysql = require("mysql2/promise");
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");

function openDatabase(options) {
  if (!options?.database || !/^[a-zA-Z0-9_]+$/.test(options.database))
    throw new Error("Explicit database name required");
  const config = {
    ...options,
    supportBigNumbers: true,
    bigNumberStrings: true,
    dateStrings: true,
    timezone: "Z",
    charset: "utf8mb4",
    connectionLimit: options.connectionLimit || 10,
    multipleStatements: false
  };
  const pool = mysql.createPool(config);
  pool.on("connection", (connection) => connection.query("SET time_zone = '+00:00'"));
  const query = async (sql, params = []) => (await pool.query(sql, params))[0];
  async function runTransaction(connection, fn) {
    const callbacks = [];
    await connection.beginTransaction();
    let result;
    try {
      result = await fn({
        query: async (sql, params = []) => (await connection.query(sql, params))[0],
        afterCommit: (callback) => callbacks.push(callback)
      });
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    }
    for (const callback of callbacks) callback();
    return result;
  }
  return {
    options: config,
    query,
    async readSnapshot(fn) {
      const connection = await pool.getConnection();
      try {
        await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
        return await runTransaction(connection, fn);
      } finally {
        connection.release();
      }
    },
    async transaction(fn) {
      const connection = await pool.getConnection();
      try {
        return await runTransaction(connection, fn);
      } finally {
        connection.release();
      }
    },
    async withVenueLock(fn) {
      const connection = await pool.getConnection();
      const name =
        "shooter:" +
        createHash("sha256").update(config.database).digest("hex").slice(0, 24) +
        ":venue";
      let locked = false;
      try {
        locked =
          Number(
            (await connection.query("SELECT GET_LOCK(?,5) AS acquired", [name]))[0][0].acquired
          ) === 1;
        if (!locked) {
          const error = new Error("场地正在执行其他操作，请重试");
          error.statusCode = 409;
          throw error;
        }
        return await runTransaction(connection, fn);
      } finally {
        try {
          if (locked) await connection.query("SELECT RELEASE_LOCK(?)", [name]);
        } finally {
          connection.release();
        }
      }
    },
    close: () => pool.end()
  };
}
async function initializeEmptyDatabase(
  db,
  sqlPath = path.resolve(__dirname, "../../docs/database/shooting-statistics-mysql.sql")
) {
  const rows = await db.query(
    "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE()"
  );
  if (Number(rows[0].n) !== 0)
    throw new Error("Initialization requires an empty database / 仅允许初始化空库");
  const ddl = await fs.readFile(sqlPath, "utf8");
  const connection = await mysql.createConnection({ ...db.options, multipleStatements: true });
  try {
    await connection.query(ddl);
  } finally {
    await connection.end();
  }
}
module.exports = { openDatabase, initializeEmptyDatabase };
