const path = require("node:path");
function loadConfig(env = process.env) {
  const secret = env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32)
    throw new Error("JWT_SECRET must contain at least 32 bytes");
  if (!env.DB_USER || env.DB_PASSWORD === undefined || !env.DB_NAME)
    throw new Error("Explicit DB_USER, DB_PASSWORD and DB_NAME required");
  // 靶机与服务器时钟不一致时，允许成绩时间戳领先服务器收到时间；默认 5 分钟。
  // 设为 0 恢复严格模式，上限 1 小时防止误配把任意未来消息计入当前窗口。
  const rawTolerance = env.FUTURE_TOLERANCE_MS;
  const futureToleranceMs =
    rawTolerance === undefined || rawTolerance === "" ? 300000 : Number(rawTolerance);
  if (
    !Number.isInteger(futureToleranceMs) ||
    futureToleranceMs < 0 ||
    futureToleranceMs > 3600000
  )
    throw new Error("FUTURE_TOLERANCE_MS must be an integer between 0 and 3600000");
  return {
    host: env.HOST || "127.0.0.1",
    port: Number(env.PORT || 3000),
    dataDir: path.resolve(env.DATA_DIR || path.join(__dirname, "../data")),
    jwtSecret: secret,
    jwtIssuer: "shooting-stats",
    jwtAudience: "shooting-stats-web",
    jwtExpiresIn: "2h",
    timezone: env.SITE_TIMEZONE || "Asia/Shanghai",
    futureToleranceMs,
    mqttEnabled: env.MQTT_ENABLED === "true",
    mqtt: {
      url: env.MQTT_URL || "",
      username: env.MQTT_USERNAME || "",
      password: env.MQTT_PASSWORD || "",
      topic: env.MQTT_TOPIC || "2021/+/cu/+/display",
      topicLaneIndex: 3
    },
    database: {
      ...(env.DB_SOCKET
        ? { socketPath: env.DB_SOCKET }
        : { host: env.DB_HOST || "127.0.0.1", port: Number(env.DB_PORT || 3306) }),
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      database: env.DB_NAME
    }
  };
}
module.exports = { loadConfig };
