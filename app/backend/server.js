require("dotenv").config();
const { loadConfig } = require("./config");
const { openDatabase } = require("./db");
const { createEventBus } = require("./domain/events");
const { createApp } = require("./app");
async function start() {
  const config = loadConfig();
  const db = openDatabase(config.database);
  await db.query("SELECT 1");
  const events = createEventBus();
  const transport = {
    ready: false,
    isReady() {
      return this.ready;
    }
  };
  const clock = { now: Date.now };
  let mqttClient;
  async function reconnect(settings) {
    transport.ready = false;
    await mqttClient?.close();
    mqttClient = require("./mqtt/client").connectMqtt({
      settings: { ...settings, instanceId: config.database.database },
      onEnvelope: (e) => services.scoring.ingest(e),
      onStatus: (ready) => {
        transport.ready = ready;
        events.publish({ type: "transport.changed" });
        if (ready)
          services.scoring.finalizeCompletedRounds().catch(() => console.error("完成状态更新失败"));
      },
      onError: () => console.error("MQTT连接或成绩处理失败，请检查配置和异常列表")
    });
  }
  const deps = { db, config, events, transport, clock, dataDir: config.dataDir, reconnect };
  const services = require("./services").createServices(deps);
  await services.reception.recoverAfterRestart();
  const saved = await require("./services/mqttSettings").loadSavedSettings(
    config.dataDir,
    config.mqtt
  );
  if (config.mqttEnabled || saved.settings.enabled) await reconnect(saved.settings);
  const app = createApp({ ...deps, services });
  const server = app.listen(config.port, config.host, () =>
    console.log("打靶系统已启动：http://" + config.host + ":" + config.port)
  );
  async function close() {
    await services.reception.recoverAfterRestart();
    await mqttClient?.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await db.close();
  }
  process.once("SIGINT", () => close().then(() => process.exit()));
  process.once("SIGTERM", () => close().then(() => process.exit()));
  return { app, server, db, close };
}
if (require.main === module)
  start().catch(() => {
    console.error("启动失败，请检查数据库与环境配置");
    process.exitCode = 1;
  });
module.exports = { start };
