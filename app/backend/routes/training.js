const { Router } = require("express");
const { createAuth } = require("../middleware/auth");
function createRouter(deps) {
  const r = Router(),
    a = createAuth(deps);
  r.use(a.requireAuth);
  r.post("/trainings", a.requireAdmin, async (req, res) =>
    res.json({ code: 200, data: await deps.services.training.create(req.actor, req.body) })
  );
  r.post("/rounds/:id/regroup", a.requireAdmin, async (req, res) =>
    res.json({
      code: 200,
      data: await deps.services.training.regroup(req.actor, { ...req.body, roundId: req.params.id })
    })
  );
  r.post("/rounds/:id/swap", a.requireAdmin, async (req, res) =>
    res.json({
      code: 200,
      data: await deps.services.training.swap(req.actor, { ...req.body, roundId: req.params.id })
    })
  );
  return r;
}
module.exports = { createRouter };
