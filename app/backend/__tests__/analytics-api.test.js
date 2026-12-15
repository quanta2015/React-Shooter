const {
  test
} = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const {
  createHarness
} = require('./support/harness');
const {
  competition,
  shotEnvelope
} = require('./support/fixtures');
test('authenticated analytics reports accepted complete samples, anonymous data and validates scope', async t => {
  const h = await createHarness();
  t.after(() => h.close());
  const f = await competition(h, 2, 'rifle');
  const config = {
    jwtSecret: 'analytics-test-secret-at-least-thirty-two-bytes',
    jwtIssuer: 'shooting-stats',
    jwtAudience: 'shooting-stats-web'
  };
  const services = require('../services').createServices({
      ...h,
      config
    }),
    auth = require('../middleware/auth').createAuth({
      ...h,
      config
    });
  const viewer = await services.accounts.createViewer(f.actor, {
    username: 'analytics_viewer',
    password: 'Viewer-pass-123'
  });
  const app = require('../app').createApp({
      ...h,
      config,
      services
    }),
    path = '/api/rounds/' + f.roundId + '/analytics';
  assert.equal((await request(app).get(path)).status, 401);
  const read = (url = path, actor = f.actor) => request(app).get(url).set('Authorization', 'Bearer ' + auth.signToken(actor, 1));
  const first = await read();
  assert.equal(first.status, 200);
  assert.equal(first.body.data.summary.waitingCount, 2);
  await services.reception.start(f.actor, {
    groupId: f.groups[0].id,
    cleared: true,
    expectedRevision: 0
  });
  for (let num = 1; num <= 9; num++) await services.scoring.ingest(shotEnvelope({
    lane: 1,
    num,
    score: 0
  }, h.clock.now()));
  assert.equal((await read()).body.data.summary.completedCount, 0);
  await services.scoring.ingest(shotEnvelope({
    lane: 1,
    num: 10,
    score: 0
  }, h.clock.now()));
  const admin = (await read()).body.data,
    view = (await read(path, viewer)).body.data;
  assert.deepEqual(admin, view);
  assert.equal(admin.summary.completedCount, 1);
  assert.equal(admin.guns.rifle.meanTotalTenths, 0);
  assert.equal(admin.scope.official, false);
  for (const secret of ['ST000001', '学生1', 'raw_payload', 'deviceId', 'externalId']) assert.ok(!JSON.stringify(admin).includes(secret));
  for (const q of ['?gun=other', '?gun=rifle&gun=pistol', '?bad=x', '?classKey=%7B%7D']) assert.equal((await read(path + q)).status, 422);
  assert.equal((await read('/api/rounds/not-id/analytics')).status, 422);
  assert.equal((await read('/api/rounds/18446744073709551616/analytics')).status, 422);
  assert.equal((await read('/api/rounds/18446744073709551615/analytics')).status, 404);
  const empty = (await read(path + '?organizationKey=' + encodeURIComponent('["其他学校"]'))).body.data;
  assert.equal(empty.summary.participantCount, 0);
  assert.equal(empty.guns.rifle.meanTotalTenths, null);
});
