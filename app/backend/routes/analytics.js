const {
  Router
} = require('express');
const {
  createAuth
} = require('../middleware/auth');
function createRouter(deps) {
  const r = Router();
  r.use(createAuth(deps).requireAuth);
  r.get('/rounds/:id/analytics', async (req, res) => res.json({
    code: 200,
    data: await deps.services.analytics.get({
      roundId: req.params.id,
      filters: req.query
    })
  }));
  return r;
}
module.exports = {
  createRouter
};
