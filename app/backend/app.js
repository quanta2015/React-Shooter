const express = require("express");
const helmet = require("helmet");
const path = require("node:path");
const fs = require("node:fs");
const { errorHandler } = require("./middleware/errorHandler");

function createApp({
  db,
  config = {},
  staticDir = path.join(__dirname, "public"),
  clock = { now: Date.now },
  transport = { isReady: () => false },
  events,
  services = {}
}) {
  const app = express();
  app.disable("x-powered-by");
  // helmet 默认策略假定 HTTPS 部署。局域网明文 HTTP（http://局域网IP:3000）不是可信来源：
  // upgrade-insecure-requests 会把 JS/CSS/图片及 /api 请求改写为 https，导致 TLS 握手失败；
  // COOP、Origin-Agent-Cluster、HSTS 在该来源下也会被浏览器忽略并产生告警。
  // 按实际传输协议选择策略，HTTPS（含正确配置 trust proxy 的反向代理）保留完整安全头。
  const httpsHelmet = helmet();
  const httpHelmet = helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: { "upgrade-insecure-requests": null }
    },
    crossOriginOpenerPolicy: false,
    originAgentCluster: false,
    strictTransportSecurity: false
  });
  app.use((req, res, next) => (req.secure ? httpsHelmet : httpHelmet)(req, res, next));
  app.use(express.json({ limit: "2mb" }));
  app.get("/api/health", async (req, res) => {
    try {
      await db.query("SELECT 1 AS ok");
      res.json({
        code: 200,
        message: "ok",
        data: {
          database: "ready",
          mqtt: transport.isReady() ? "ready" : "offline",
          time: new Date(clock.now()).toISOString()
        }
      });
    } catch {
      res
        .status(503)
        .json({
          code: 503,
          message: "数据库暂不可用",
          data: { database: "offline", mqtt: transport.isReady() ? "ready" : "offline" }
        });
    }
  });
  const deps = { db, config, clock, transport, events, services };
  if (services.queries) {
    const auth = require("./middleware/auth").createAuth(deps);
    app.get("/api/guest/live", auth.requireAuth, async (req, res) =>
      res.json({ code: 200, data: await services.queries.liveDisplay(req.actor) })
    );
  }
  if (services.displayControl) app.use("/api/guest",require("./routes/guest").createRouter(deps));
  const modules = [
    ["accounts", "./routes/auth"],
    ["imports", "./routes/imports"],
    ["training", "./routes/training"],
    ["reception", "./routes/reception"],
    ["promotion", "./routes/rankings"],
    ["analytics", "./routes/analytics"],
    ["exceptions", "./routes/exceptions"],
    ["queries", "./routes/events"],
    ["mqttSettings", "./routes/settings"]
  ];
  for (const [key, file] of modules)
    if (services[key]) app.use("/api", require(file).createRouter(deps));
  const notFound = (req, res) => res.status(404).json({ code: 404, message: "接口不存在", data: null });
  app.use("/api", notFound);
  app.use(express.static(staticDir));
  const index = path.join(staticDir, "index.html");
  app.use((req, res, next) =>
    req.method === "GET" && !req.path.includes("/.") && !path.extname(req.path) && fs.existsSync(index)
      ? res.sendFile(index)
      : next()
  );
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
module.exports = { createApp };
