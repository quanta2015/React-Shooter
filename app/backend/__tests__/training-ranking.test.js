const { test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createHarness } = require('./support/harness');
const { competition, shotEnvelope } = require('./support/fixtures');
const { rankTrainingAssignments } = require('../domain/training-ranking');

function assignment(id, studentId, score, count = 10) {
  return { id: String(id), studentId: String(studentId), student: { id: String(studentId), name: '学生' + studentId }, gun: 'rifle',
    shots: Array.from({ length: count }, (_, i) => ({ shotNo: i + 1, scoreTenths: score })) };
}
test('training totals accumulate by student, exclude any unfinished assigned round and retain non-advancers and zero scores', () => {
  const rows = rankTrainingAssignments([
    assignment(1, 1, 80), assignment(2, 2, 90), assignment(3, 3, 0),
    assignment(4, 1, 70), assignment(5, 2, 100, 9), assignment(6, 4, 150)
  ]);
  assert.deepEqual(rows.map(r => [r.studentId, r.totalTenths, r.rank]), [['1', 1500, 1], ['4', 1500, 1], ['3', 0, 3]]);
});
test('training totals reject duplicate or invalid shot numbers as unfinished', () => {
  const repeated = assignment(1, 1, 90);
  repeated.shots[9].shotNo = 9;
  const invalid = assignment(2, 2, 90);
  invalid.shots[9].shotNo = 11;
  assert.deepEqual(rankTrainingAssignments([repeated, invalid]), []);
});
test('training ranking API isolates training, masks viewer IDs, limits to ten, and changes after a later round completes', async t => {
  const h = await createHarness(); t.after(() => h.close());
  const f = await competition(h, 2, 'rifle');
  const reception = require('../services/reception').createReceptionService(h);
  const scoring = require('../services/scoring').createScoringService(h);
  await reception.start(f.actor, { groupId: f.groups[0].id, cleared: true, expectedRevision: 0 });
  for (let lane = 1; lane <= 2; lane++) for (let num = 1; num <= 10; num++)
    await scoring.ingest(shotEnvelope({ lane, num, score: lane === 1 ? 10 : 8 }, h.clock.now()));
  const config = { jwtSecret: 'synthetic-secret-at-least-thirty-two-bytes', jwtIssuer: 'shooting-stats', jwtAudience: 'shooting-stats-web' };
  const services = require('../services').createServices({ ...h, config });
  const viewer = await services.accounts.createViewer(f.actor, { username: 'training_viewer', password: 'Viewer-pass-123' });
  const token = require('../middleware/auth').createAuth({ ...h, config }).signToken(viewer, 1);
  const app = require('../app').createApp({ ...h, config, services });
  const read = () => request(app).get('/api/trainings/' + f.roundId + '/rankings').set('Authorization', 'Bearer ' + token);
  const initial = await read(); assert.equal(initial.status, 200);
  assert.equal(initial.body.data.rows.length, 2);
  assert.equal(initial.body.data.rows[0].totalTenths, 1000);
  assert.ok(!JSON.stringify(initial.body).includes('ST000001'));
  assert.equal(initial.body.data.rows[0].student.externalIdMasked, '****0001');
  const preview = await services.promotion.preview(f.actor, { sourceRoundId: f.roundId, n: 1 });
  const next = await services.promotion.create(f.actor, { sourceRoundId: f.roundId, n: 1, sourceRevision: preview.sourceRevision });
  assert.equal((await read()).body.data.rows.length, 1);
  assert.equal((await read()).body.data.rows[0].totalTenths, 800);
  const snap = await services.queries.snapshot(f.actor, { trainingId: f.roundId, roundId: next.roundId });
  await reception.start(f.actor, { groupId: snap.groups[0].id, cleared: true, expectedRevision: 0 });
  for (let num = 1; num <= 10; num++) await scoring.ingest(shotEnvelope({ lane: 1, num, score: 9 }, h.clock.now()));
  assert.equal((await read()).body.data.rows[0].totalTenths, 1900);
  const other = await competition(h, 1, 'rifle');
  assert.deepEqual((await services.queries.trainingRanking(f.actor, { trainingId: other.roundId })).rows, []);
  assert.equal((await request(app).get('/api/trainings/' + next.roundId + '/rankings').set('Authorization', 'Bearer ' + token)).status, 404);
});
