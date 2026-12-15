const mysql = require("mysql2/promise");
const { randomBytes } = require("node:crypto");
const { mkdtemp, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { openDatabase, initializeEmptyDatabase } = require("../../db");

function testConnection() {
  return {
    ...(process.env.TEST_DB_HOST
      ? { host: process.env.TEST_DB_HOST, port: Number(process.env.TEST_DB_PORT || 3306) }
      : { socketPath: process.env.TEST_MYSQL_SOCKET || "/tmp/shooter-mysql84/mysql.sock" }),
    user: process.env.TEST_DB_USER || "root",
    password: process.env.TEST_DB_PASSWORD || "",
    supportBigNumbers: true,
    bigNumberStrings: true,
    timezone: "Z",
    dateStrings: true
  };
}

async function createHarness({
  nowMs = Date.parse("2026-11-30T09:00:00+08:00"),
  ready = true
} = {}) {
  // The production factory is deliberately required before contacting any server.
  if (typeof openDatabase !== "function")
    throw new Error("openDatabase factory is not implemented");
  const database = `shooter_test_${process.pid}_${randomBytes(6).toString("hex")}`;
  const options = testConnection();
  const admin = await mysql.createConnection(options);
  await admin.query(
    `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`
  );
  const db = openDatabase({ ...options, database });
  const dataDir = await mkdtemp(path.join(tmpdir(), "shooter-test-"));
  try {
    await initializeEmptyDatabase(
      db,
      path.resolve(__dirname, "../../../../docs/database/shooting-statistics-mysql.sql")
    );
  } catch (error) {
    await db.close();
    await admin.query(`DROP DATABASE \`${database}\``);
    await admin.end();
    await rm(dataDir, { recursive: true, force: true });
    throw error;
  }
  let time = nowMs,
    connected = ready;
  const events = require("../../domain/events").createEventBus();
  return {
    db,
    dataDir,
    clock: { now: () => time },
    transport: { isReady: () => connected },
    events,
    setNow(value) {
      time = value;
    },
    setReady(value) {
      connected = value;
    },
    async close() {
      await db.close();
      await admin.query(`DROP DATABASE \`${database}\``);
      await admin.end();
      await rm(dataDir, { recursive: true, force: true });
    }
  };
}
module.exports = { createHarness, testConnection };
