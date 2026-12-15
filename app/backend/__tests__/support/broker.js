const net = require("node:net");
const mqtt = require("mqtt");
async function startTestBroker() {
  const { Aedes } = await import("aedes");
  const aedes = await Aedes.createBroker();
  const server = net.createServer(aedes.handle);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const url = "mqtt://127.0.0.1:" + server.address().port;
  const publisher = mqtt.connect(url, { reconnectPeriod: 0 });
  await new Promise((resolve, reject) => {
    publisher.once("connect", resolve);
    publisher.once("error", reject);
  });
  let closed = false;
  return {
    url,
    publish: (topic, payload, { retain = false } = {}) =>
      new Promise((resolve, reject) =>
        publisher.publish(topic, payload, { qos: 1, retain }, (e) => (e ? reject(e) : resolve()))
      ),
    async close() {
      if (closed) return;
      closed = true;
      await new Promise((r) => publisher.end(true, {}, r));
      await new Promise((r) => aedes.close(r));
      await new Promise((r) => server.close(r));
    }
  };
}
module.exports = { startTestBroker };
