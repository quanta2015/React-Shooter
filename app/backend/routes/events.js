const { Router } = require("express");
const { createAuth } = require("../middleware/auth");
function createRouter(deps) {
  const r = Router(),
    auth = createAuth(deps),
    q = deps.services.queries;
  r.use(auth.requireAuth);
  r.get("/trainings", async (req, res) =>
    res.json({ code: 200, data: await q.listTrainings(req.actor, req.query) })
  );
  r.get("/trainings/:id/students", async (req, res) =>
    res.json({
      code: 200,
      data: await q.listStudents(req.actor, { ...req.query, trainingId: req.params.id })
    })
  );
  r.get("/trainings/:id/snapshot", async (req, res) =>
    res.json({
      code: 200,
      data: await q.snapshot(req.actor, { ...req.query, trainingId: req.params.id })
    })
  );
  r.get('/trainings/:id/rankings', async (req, res) =>
    res.json({ code: 200, data: await q.trainingRanking(req.actor, { trainingId: req.params.id }) })
  );
  r.get("/events", (req, res) => {
    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no"
    });
    res.flushHeaders();
    res.write("event: snapshot-required\ndata: {}\n\n");
    let pending,
      closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      clearTimeout(pending);
      unsubscribe();
      res.end();
    };
    const unsubscribe = deps.events.subscribe((event) => {
      if (event.type === "auth.revoked") {
        if (String(event.userId) === req.actor.id) close();
        return;
      }
      if (!pending)
        pending = setTimeout(() => {
          pending = null;
          if (!closed) res.write("event: snapshot-required\ndata: {}\n\n");
        }, 100);
    });
    const heartbeat = setInterval(async () => {
      try {
        await auth.verify(req.token);
        if (!closed) res.write(": heartbeat\n\n");
      } catch {
        close();
      }
    }, 15000);
    req.on("close", close);
  });
  return r;
}
module.exports = { createRouter };
