const { Router } = require("express");
const { createAuth } = require("../middleware/auth");
function createRouter(deps) {
  const r = Router(),
    a = createAuth(deps);
  r.use("/exceptions", a.requireAuth, a.requireAdmin);
  r.get("/exceptions", async (req, res) =>
    res.json({ code: 200, data: await deps.services.exceptions.list(req.actor, req.query) })
  );
  r.get("/exceptions/:id", async (req, res) =>
    res.json({ code: 200, data: await deps.services.exceptions.detail(req.actor, req.params.id) })
  );
  r.post("/exceptions/:id/claim", async (req, res) =>
    res.json({
      code: 200,
      data: await deps.services.exceptions.claim(req.actor, {
        ...req.body,
        messageId: req.params.id
      })
    })
  );
  return r;
}
module.exports = { createRouter };
