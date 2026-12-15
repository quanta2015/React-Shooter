const { Router } = require("express");
const { rateLimit } = require("express-rate-limit");
const { createAuth } = require("../middleware/auth");
function createRouter(deps) {
  const r = Router(),
    auth = createAuth(deps),
    accounts = deps.services.accounts;
  r.post(
    "/auth/login",
    rateLimit({ windowMs: 60000, limit: 20, standardHeaders: "draft-7", legacyHeaders: false }),
    async (req, res) => {
      const { actor, authVersion } = await accounts.authenticate(
        req.body.username,
        req.body.password
      );
      const token = auth.signToken(actor, authVersion);
      res.json({
        code: 200,
        data: { token, expiresAt: new Date(deps.clock.now() + 7200000).toISOString(), user: actor }
      });
    }
  );
  r.get("/auth/me", auth.requireAuth, (req, res) =>
    res.json({ code: 200, data: { user: req.actor } })
  );
  r.post("/auth/logout", auth.requireAuth, async (req, res) => {
    await accounts.invalidateTokens(req.actor);
    res.json({ code: 200, data: null });
  });
  r.post("/auth/password", auth.requireAuth, async (req, res) => {
    await accounts.changePassword(req.actor, req.body.currentPassword, req.body.password);
    res.json({ code: 200, data: null });
  });
  r.use("/viewers", require("./viewers").createRouter({ ...deps, auth }));
  return r;
}
module.exports = { createRouter };
