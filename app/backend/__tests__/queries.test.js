const { test } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createHarness } = require("./support/harness");
const { competition } = require("./support/fixtures");
test("viewer snapshots hide IDs, viewing another group leaves actual reception unchanged and rejects cross training", async (t) => {
  const { createQueryService } = require("../services/queries");
  const h = await createHarness();
  t.after(() => h.close());
  const f = await competition(h, 15);
  await require("../services/reception")
    .createReceptionService(h)
    .start(f.actor, { groupId: f.groups[0].id, cleared: true, expectedRevision: 0 });
  const q = createQueryService(h),
    viewer = { id: "99", role: "viewer" };
  const snapshot = await q.snapshot(viewer, { trainingId: f.roundId, groupId: f.groups[1].id });
  assert.equal(snapshot.actualReception.groupId, String(f.groups[0].id));
  assert.equal(snapshot.viewed.groupId, String(f.groups[1].id));
  assert.ok(!JSON.stringify(snapshot).includes("ST000015"));
  assert.equal(
    (await q.listStudents(f.actor, { trainingId: f.roundId })).rows[0].externalId,
    "ST000001"
  );
  const other = await competition(h, 1);
  await assert.rejects(
    () => q.snapshot(viewer, { trainingId: f.roundId, roundId: other.roundId }),
    (e) => e.statusCode === 422
  );
  const cfg = {
    jwtSecret: "synthetic-secret-at-least-thirty-two-bytes",
    jwtIssuer: "shooting-stats",
    jwtAudience: "shooting-stats-web"
  };
  const token = require("../middleware/auth")
    .createAuth({ ...h, config: cfg })
    .signToken(f.actor, 1);
  const app = require("../app").createApp({ ...h, config: cfg, services: { queries: q } });
  assert.equal(
    (
      await request(app)
        .get("/api/trainings")
        .set("Authorization", "Bearer " + token)
    ).status,
    200
  );
});
test("full application permits viewer reads while denying business writes", async (t) => {
  const h = await createHarness();
  t.after(() => h.close());
  const f = await competition(h, 1),
    config = {
      jwtSecret: "synthetic-secret-at-least-thirty-two-bytes",
      jwtIssuer: "shooting-stats",
      jwtAudience: "shooting-stats-web"
    };
  const services = require("../services").createServices({ ...h, config });
  const viewer = await services.accounts.createViewer(f.actor, {
    username: "full_viewer",
    password: "Viewer-pass-123"
  });
  const token = require("../middleware/auth")
      .createAuth({ ...h, config })
      .signToken(viewer, 1),
    app = require("../app").createApp({ ...h, config, services });
  assert.equal(
    (
      await request(app)
        .get("/api/trainings")
        .set("Authorization", "Bearer " + token)
    ).status,
    200
  );
  assert.equal(
    (
      await request(app)
        .post("/api/trainings")
        .set("Authorization", "Bearer " + token)
        .send({ name: "无权", mode: "mixed" })
    ).status,
    403
  );
});
