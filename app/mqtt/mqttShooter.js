const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");
const path = require("node:path");

const binary = process.env.MOSQUITTO_BIN || "mosquitto";
const localConfig = path.join(__dirname, "mosquitto.conf");
const config = process.env.MOSQUITTO_CONFIG
  ? path.resolve(process.env.MOSQUITTO_CONFIG)
  : localConfig;

if (!existsSync(config)) {
  console.error("找不到 Mosquitto 配置文件，请设置 MOSQUITTO_CONFIG：", config);
  process.exit(1);
}

// 非 root 用户的 PATH 可能不包含系统安装 Mosquitto 的 sbin 目录。
const searchPath = [
  process.env.PATH || "/usr/bin:/bin",
  "/usr/sbin",
  "/usr/local/sbin",
  "/opt/homebrew/sbin"
].join(path.delimiter);
console.log("启动 Mosquitto，配置文件：", config);
const broker = spawn(binary, ["-c", config, "-v"], {
  env: { ...process.env, PATH: searchPath },
  stdio: ["ignore", "inherit", "inherit"]
});

function stop() {
  if (!broker.killed) broker.kill("SIGTERM");
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

broker.on("error", error => {
  console.error("无法启动 Mosquitto，请检查安装或设置 MOSQUITTO_BIN：", error.message);
  process.exitCode = 1;
});
broker.on("close", (code, signal) => {
  if (process.exitCode) return;
  if (broker.killed && signal === "SIGTERM") return;
  process.exitCode = code ?? 1;
});
