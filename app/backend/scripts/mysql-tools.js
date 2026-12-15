const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const identifier = (value) => {
  if (!/^[A-Za-z0-9_]+$/.test(value || "")) throw Error("必须显式指定有效的专用数据库名称");
  return value;
};
async function withOptions(config, fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "shooter-mysql-"));
  await fs.chmod(dir, 0o700);
  const file = path.join(dir, "client.cnf");
  const quote = (s) =>
    '"' +
    String(s)
      .replace(/\\/g, "\\\\")
      .replace(/"/g, '\\"')
      .replace(/\n/g, "\\n")
      .replace(/\r/g, "\\r") +
    '"';
  const options = {
    user: config.user,
    password: config.password,
    ...(config.socketPath
      ? { socket: config.socketPath }
      : { host: config.host || "127.0.0.1", port: config.port || 3306 })
  };
  await fs.writeFile(
    file,
    "[client]\n" +
      Object.entries(options)
        .map(([k, v]) => k + "=" + quote(v ?? ""))
        .join("\n") +
      "\n",
    { mode: 0o600 }
  );
  try {
    return await fn(file);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
function run(binary, args, stdio) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio });
    let error = "";
    child.stderr?.on("data", (b) => {
      if (error.length < 2000) error += b.toString();
    });
    child.once("error", reject);
    child.once("close", (code) =>
      code === 0
        ? resolve()
        : reject(
            Error(
              "MySQL工具执行失败，请检查工具版本、连接权限与目标路径。" +
                (error.includes("Access denied") ? " 数据库拒绝访问。" : "")
            )
          )
    );
  });
}
module.exports = { identifier, withOptions, run };
