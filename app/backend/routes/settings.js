const { Router } = require("express");
const { createAuth } = require("../middleware/auth");
function createRouter(deps) {
  const r = Router(),
    a = createAuth(deps);
  r.use("/settings", a.requireAuth, a.requireAdmin);
  r.get("/settings/mqtt", async (req, res) =>
    res.json({ code: 200, data: await deps.services.mqttSettings.read(req.actor) })
  );
  r.put("/settings/mqtt", async (req, res) =>
    res.json({ code: 200, data: await deps.services.mqttSettings.update(req.actor, req.body) })
  );
  return r;
}
module.exports = { createRouter };
