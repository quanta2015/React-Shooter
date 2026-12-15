const { Router } = require("express");
const { createAuth } = require("../middleware/auth");
function safeRanking(data, actor) {
  if (actor.role === "admin") return data;
  for (const r of [...data.rows, ...data.incomplete]) {
    const id = r.student.externalId;
    delete r.student.externalId;
    r.student.externalIdMasked = id ? "****" + id.slice(-4) : "";
  }
  return data;
}
function createRouter(deps) {
  const r = Router(),
    a = createAuth(deps);
  r.use(a.requireAuth);
  r.get("/rounds/:id/rankings", async (req, res) =>
    res.json({
      code: 200,
      data: safeRanking(
        await deps.services.promotion.ranking({ roundId: req.params.id, filters: req.query }),
        req.actor
      )
    })
  );
  r.post("/rounds/:id/promotion-preview", a.requireAdmin, async (req, res) =>
    res.json({
      code: 200,
      data: await deps.services.promotion.preview(req.actor, {
        ...req.body,
        sourceRoundId: req.params.id
      })
    })
  );
  r.post("/rounds/:id/promotions", a.requireAdmin, async (req, res) =>
    res.json({
      code: 200,
      data: await deps.services.promotion.create(req.actor, {
        ...req.body,
        sourceRoundId: req.params.id
      })
    })
  );
  return r;
}
module.exports = { createRouter };
