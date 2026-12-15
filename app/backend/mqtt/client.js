const mqtt = require("mqtt");
const { createHash } = require("node:crypto");
function connectMqtt({ settings, onEnvelope, onStatus, onError = () => {} }) {
  let closed = false,
    queue = Promise.resolve();
  const client = mqtt.connect(settings.url, {
    protocolVersion: 4,
    clientId:
      settings.clientId ||
      "shooting-stats-" +
        createHash("sha256")
          .update(settings.instanceId || settings.url)
          .digest("hex")
          .slice(0, 16),
    clean: false,
    // 每次连接都由下方的显式订阅核对 SUBACK，避免 MQTT.js 去重后返回空授权列表。
    resubscribe: false,
    username: settings.username || undefined,
    password: settings.password || undefined,
    reconnectPeriod: 2000,
    connectTimeout: 10000,
    keepalive: 30
  });
  const offline = () => onStatus(false);
  client.on("connect", () => {
    client.subscribe(settings.topic || "2021/+/cu/+/display", { qos: 1 }, (err, granted) => {
      if (err || !granted?.length || granted.some((g) => g.qos === 128)) {
        offline();
        onError(err || new Error("subscription rejected"));
      } else onStatus(true);
    });
  });
  for (const event of ["offline", "close", "disconnect", "reconnect"]) client.on(event, offline);
  client.on("error", (e) => {
    offline();
    onError(e);
  });
  client.handleMessage = (packet, callback) => {
    const envelope = {
      topic: packet.topic,
      payload: Buffer.from(packet.payload),
      retained: packet.retain,
      receivedAtMs: Date.now()
    };
    queue = Promise.resolve().then(() => onEnvelope(envelope));
    queue.then(
      () => callback(),
      (error) => {
        offline();
        onError(error);
        client.stream.destroy();
        callback(error);
      }
    );
  };
  return {
    async close() {
      if (closed) return;
      closed = true;
      offline();
      await new Promise((resolve) => client.end(true, {}, resolve));
      await queue.catch(() => {});
    }
  };
}
module.exports = { connectMqtt };
