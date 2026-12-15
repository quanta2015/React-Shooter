const { createHarness } = require("../../../backend/__tests__/support/harness");
(async () => {
  const h = await createHarness({ nowMs: Date.now() });
  h.clock.now = Date.now;
  const config = {
    dataDir: h.dataDir,
    jwtSecret: "isolated-browser-test-secret-at-least-32-bytes",
    jwtIssuer: "shooting-stats",
    jwtAudience: "shooting-stats-web",
    jwtExpiresIn: "2h",
    timezone: "Asia/Shanghai"
  };
  const broker = await require("../../../backend/__tests__/support/broker").startTestBroker();
  require("node:fs").writeFileSync(
    "/tmp/shooter-browser-broker.json",
    JSON.stringify({ url: broker.url }),
    { mode: 0o600 }
  );
  const services = require("../../../backend/services").createServices({ ...h, config });
  await require("../../../backend/scripts/init-admin").initializeAdmin(
    h.db,
    "browser_admin",
    "Browser-pass-123"
  );
  const { actor } = await services.accounts.authenticate("browser_admin", "Browser-pass-123");
  await services.accounts.createViewer(actor, {
    username: "browser_viewer",
    password: "Browser-pass-123"
  });
  h.transport.ready = false;
  let subscribed = false;
  const mqttClient = require("../../../backend/mqtt/client").connectMqtt({
    settings: { url: broker.url, topic: "2021/+/cu/+/display" },
    onEnvelope: (e) => services.scoring.ingest(e),
    onStatus: (ready) => {
      h.transport.ready = ready;
      if (ready) subscribed = true;
    },
    onError: (e) => console.error(e.message)
  });
  for (let i = 0; i < 100 && !subscribed; i++) await new Promise((r) => setTimeout(r, 20));
  if (!subscribed) throw Error("test broker not ready");
  // 浏览器测试使用本次构建，避免误测上次发布的 backend/public。
  const staticDir = require("node:path").resolve(__dirname, "../../dist");
  const app = require("../../../backend/app").createApp({ ...h, config, services, staticDir });
  const server = app.listen(3167, "127.0.0.1", () => console.log("browser-test-ready"));
  let closing = false;
  async function close() {
    if (closing) return;
    closing = true;
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    await mqttClient.close();
    await broker.close();
    await h.close();
    require("node:fs").rmSync("/tmp/shooter-browser-broker.json", { force: true });
    process.exit();
  }
  process.once("SIGTERM", close);
  process.once("SIGINT", close);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
