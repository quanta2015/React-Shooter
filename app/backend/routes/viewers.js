const { Router } = require("express");
function createRouter({ services, auth }) {
  const r = Router();
  r.use(auth.requireAuth, auth.requireAdmin);
  r.get("/", async (req, res) =>
    res.json({ code: 200, data: await services.accounts.listViewers(req.actor) })
  );
  r.post("/", async (req, res) =>
    res.json({ code: 200, data: await services.accounts.createViewer(req.actor, req.body) })
  );
  r.patch("/:id", async (req, res) => {
    await services.accounts.setViewerActive(req.actor, req.params.id, req.body.enabled);
    res.json({ code: 200, data: null });
  });
  return r;
}
module.exports = { createRouter };
