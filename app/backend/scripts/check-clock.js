require("dotenv").config();
const mqtt = require("mqtt");
const { parseShotTime } = require("../mqtt/time");
function main() {
  const config = require("../config").loadConfig();
  if (!config.mqtt.url) throw Error("请显式配置MQTT_URL");
  const client = mqtt.connect(config.mqtt.url, {
    username: config.mqtt.username || undefined,
    password: config.mqtt.password || undefined,
    clientId: "clock-check-" + process.pid,
    clean: true
  });
  client.on("connect", () => client.subscribe(config.mqtt.topic, { qos: 1 }));
  client.on("message", (topic, payload) => {
    try {
      const d = JSON.parse(payload);
      const time = parseShotTime(d.shootingTime, config.timezone);
      if (time !== null)
        console.log(
          JSON.stringify({
            lane: d.lane,
            offsetMs: Date.now() - time,
            receivedAt: new Date().toISOString()
          })
        );
    } catch {
      /* Non-score messages are not clock evidence. */
    }
  });
  client.on("error", () => console.error("订阅失败，请检查MQTT配置"));
  process.once("SIGINT", () => client.end(false, () => process.exit()));
}
if (require.main === module)
  try {
    main();
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
module.exports = { main };
