/**
 * mqtt-score.js
 * 监听射击成绩
 */

const mqtt = require("mqtt");

require("dotenv").config({ path: require("node:path").join(__dirname, "../.env") });
const BROKER = process.env.MQTT_URL || "mqtt://127.0.0.1:9005";
const TOPIC = process.env.MQTT_TOPIC || "2021/+/cu/+/display";

let total = 0;
const seen = new Set();

const client = mqtt.connect(BROKER, {
  protocolVersion: 4,
  username: process.env.MQTT_USERNAME || undefined,
  password: process.env.MQTT_PASSWORD || undefined,
  clientId: "score_" + Date.now(),
  clean: true,
  keepalive: 60,
  connectTimeout: 10000,
  reconnectPeriod: 2000
});

client.on("connect", () => {
  console.log("MQTT 已连接");

  client.subscribe(TOPIC, { qos: 1 }, err => {
    if (err) {
      console.error("订阅失败:", err.message);
      return;
    }

    console.log(`已订阅: ${TOPIC}`);
    console.log("等待打靶成绩...\n");
  });
});

client.on("message", (topic, payload) => {
  let data;

  try {
    data = JSON.parse(payload.toString("utf8"));
  } catch {
    console.error("收到无法解析的 JSON 数据");
    return;
  }

  // 必须包含成绩
  if (data.score === undefined) {
    return;
  }

  // 防止 QoS 1 等情况下重复处理
  if (data.scoreId) {
    if (seen.has(data.scoreId)) {
      return;
    }

    seen.add(data.scoreId);
  }

  total++;

  const project =
    data.projectInfo?.matchProjectName || "-";

  const shooter =
    data.playerName ||
    data.registerNum ||
    data.identityId ||
    "-";

  const device = data.deviceId || "-";

  console.log("────────────────────────────────────────");
  console.log(`🎯 第 ${total} 条成绩`);
  console.log("");
  console.log(`靶位     : ${data.lane ?? "-"}`);
  console.log(`第几发   : ${data.num ?? "-"}`);
  console.log(`成绩     : ${data.score ?? "-"} 环`);
  console.log(`坐标     : X=${format(data.x)}  Y=${format(data.y)}`);
  console.log(`项目     : ${project}`);
  console.log(`选手     : ${shooter}`);
  console.log(`时间     : ${data.shootingTime || "-"}`);
  console.log(`靶机     : ${device}`);
  console.log(`ScoreID  : ${data.scoreId || "-"}`);
  console.log(`Topic    : ${topic}`);
  console.log("────────────────────────────────────────\n");
});

client.on("error", err => {
  console.error("MQTT 错误:", err.message);
});

client.on("reconnect", () => {
  console.log("MQTT 重连中...");
});

function stop() {
  console.log(`\n程序退出，共收到 ${total} 条成绩`);

  client.end(true, () => {
    process.exit(0);
  });
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);

function format(value) {
  if (value === undefined || value === null) {
    return "-";
  }

  const num = Number(value);

  return Number.isNaN(num)
    ? value
    : num.toFixed(2);
}
