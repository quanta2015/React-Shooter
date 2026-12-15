const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { requireAdmin } = require("./accounts");
const { AppError } = require("../middleware/errorHandler");
async function loadSavedSettings(dataDir, fallback = {}) {
  try {
    return JSON.parse(await fs.readFile(path.join(dataDir, "mqtt-settings.json"), "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    return { revision: 0, settings: fallback, history: [] };
  }
}
function validate(settings) {
  let url;
  try {
    url = new URL(settings.url);
  } catch {
    throw new AppError("INVALID_BROKER", "请输入有效的MQTT地址");
  }
  if (
    !["mqtt:", "mqtts:", "ws:", "wss:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    settings.url.length > 512
  )
    throw new AppError("INVALID_BROKER", "MQTT地址不支持此协议，账号密码需单独填写");
  if (
    !/^2021\/(?:\+|[\w-]+)\/cu\/\+\/display$/.test(settings.topic) ||
    settings.topicLaneIndex !== 3
  )
    throw new AppError("INVALID_TOPIC", "主题需为2021/通道/cu/+/display，靶号索引为3");
  if (
    typeof settings.username !== "string" ||
    settings.username.length > 128 ||
    typeof settings.password !== "string" ||
    settings.password.length > 256 ||
    /^\*+$/.test(settings.password)
  )
    throw new AppError("INVALID_MQTT_CREDENTIALS", "MQTT账号或密码格式错误");
}
function createMqttSettingsService({
  db,
  clock,
  transport,
  events,
  reconnect = async () => {},
  dataDir,
  config = {}
}) {
  const dir = dataDir || config.dataDir,
    fallback = {
      username: "",
      password: "",
      topic: "2021/+/cu/+/display",
      topicLaneIndex: 3,
      ...config.mqtt
    };
  const read = async (actor) => {
    requireAdmin(actor);
    const saved = await loadSavedSettings(dir, fallback);
    const { password, ...settings } = saved.settings;
    return {
      ...settings,
      hasPassword: Boolean(password),
      revision: saved.revision,
      ready: transport?.isReady() || false
    };
  };
  return {
    read,
    async update(actor, input) {
      requireAdmin(actor);
      await db.withVenueLock(async (tx) => {
        const [active] = await tx.query(
          "SELECT id FROM shooting_groups WHERE status IN ('running','paused') LIMIT 1"
        );
        if (active) throw new AppError("VENUE_BUSY", "接收中或暂停时不能修改MQTT配置", 409);
        const saved = await loadSavedSettings(dir, fallback);
        if (input.expectedRevision !== saved.revision)
          throw new AppError("STALE_REVISION", "配置已更新，请刷新后重试", 409);
        const settings = {
          url: input.url,
          username: input.username || "",
          password: input.password === undefined ? saved.settings.password : input.password,
          topic: input.topic,
          topicLaneIndex: input.topicLaneIndex,
          enabled: true
        };
        validate(settings);
        const next = {
          revision: saved.revision + 1,
          settings,
          history: [
            ...(saved.history || []),
            {
              action: "update",
              actorId: actor.id,
              at: clock.now(),
              url: settings.url,
              topic: settings.topic
            }
          ]
        };
        await fs.mkdir(dir, { recursive: true, mode: 0o700 });
        const temp = path.join(dir, ".mqtt-" + randomUUID());
        await fs.writeFile(temp, JSON.stringify(next), { mode: 0o600, flag: "wx" });
        await fs.rename(temp, path.join(dir, "mqtt-settings.json"));
        await reconnect(settings);
        tx.afterCommit(() => events?.publish({ type: "transport.changed" }));
      });
      return read(actor);
    }
  };
}
module.exports = { createMqttSettingsService, loadSavedSettings };
