const bcrypt = require("bcrypt");
const { validateCredentials } = require("../services/accounts");
async function initializeAdmin(db, username, password) {
  validateCredentials(username, password);
  const hash = await bcrypt.hash(password, 12);
  return db.transaction(async (tx) => {
    const [existing] = await tx.query(
      "SELECT id FROM app_users WHERE role='admin' LIMIT 1 FOR UPDATE"
    );
    if (existing) throw new Error("管理员已存在，请使用账号管理流程");
    const r = await tx.query(
      "INSERT INTO app_users(username,password_hash,role) VALUES(?,?,'admin')",
      [username, hash]
    );
    return String(r.insertId);
  });
}
async function main() {
  require("dotenv").config();
  const { loadConfig } = require("../config");
  const { openDatabase } = require("../db");
  const readline = require("node:readline/promises");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const username = await rl.question("管理员用户名：");
  rl.close();
  if (!process.stdin.isTTY) throw new Error("请在本机交互终端执行");
  const password = await new Promise((resolve) => {
    process.stdout.write("密码（不回显）：");
    process.stdin.setRawMode(true);
    process.stdin.resume();
    let p = "";
    const listener = (b) => {
      for (const c of b.toString()) {
        if (c === "\r" || c === "\n") {
          process.stdin.off("data", listener);
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdout.write("\n");
          resolve(p);
          return;
        }
        if (c === "\u0003") process.exit(130);
        if (c === "\u007f") p = p.slice(0, -1);
        else p += c;
      }
    };
    process.stdin.on("data", listener);
  });
  const db = openDatabase(loadConfig().database);
  try {
    await initializeAdmin(db, username, password);
    console.log("管理员已创建");
  } finally {
    await db.close();
  }
}
if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
module.exports = { initializeAdmin };
