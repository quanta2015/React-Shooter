const { Router } = require("express");
const { createAuth } = require("../middleware/auth");
function createRouter(deps) {
  const r = Router(),
    a = createAuth(deps);
  r.use("/groups", a.requireAuth, a.requireAdmin);
  for (const action of ["start", "pause", "resume", "next"])
    r.post("/groups/:id/" + action, async (req, res) =>
      res.json({
        code: 200,
        data: await deps.services.reception[action](req.actor, {
          ...req.body,
          groupId: req.params.id
        })
      })
    );
  return r;
}
module.exports = { createRouter };
