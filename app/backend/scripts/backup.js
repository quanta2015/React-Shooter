const fs = require("node:fs/promises");
const path = require("node:path");
const { identifier, withOptions, run } = require("./mysql-tools");
async function backupDatabase({ connectionConfig, destination, dataDir }) {
  identifier(connectionConfig.database);
  const output = await fs.open(destination, "wx", 0o600);
  let completed = false;
  try {
    await withOptions(connectionConfig, (options) =>
      run(
        process.env.MYSQLDUMP_BIN || "mysqldump",
        [
          "--defaults-extra-file=" + options,
          "--single-transaction",
          "--hex-blob",
          "--no-tablespaces",
          "--set-gtid-purged=OFF",
          "--column-statistics=0",
          connectionConfig.database
        ],
        ["ignore", output.fd, "pipe"]
      )
    );
    await output.sync();
    if (dataDir) {
      try {
        const settings = await fs.readFile(path.join(dataDir, "mqtt-settings.json"));
        await fs.writeFile(destination + ".mqtt-settings.json", settings, {
          mode: 0o600,
          flag: "wx"
        });
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
      }
    }
    completed = true;
    return { path: path.resolve(destination) };
  } finally {
    await output.close();
    if (!completed) await fs.rm(destination, { force: true });
  }
}
async function main() {
  require("dotenv").config();
  const config = require("../config").loadConfig();
  if (!process.argv[2]) throw Error("用法：node scripts/backup.js /绝对路径/backup.sql");
  await backupDatabase({
    connectionConfig: config.database,
    destination: path.resolve(process.argv[2]),
    dataDir: config.dataDir
  });
  console.log("数据库与本机MQTT配置备份完成");
}
if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
module.exports = { backupDatabase };
