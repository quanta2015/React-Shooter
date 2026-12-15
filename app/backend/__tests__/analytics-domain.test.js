const {
  test
} = require('node:test');
const assert = require('node:assert/strict');
const {
  buildAnalytics,
  dimensionKey,
  validateAnalyticsFilters
} = require('../domain/analytics');
const {
  rankAssignments
} = require('../domain/ranking');
function row(id, total, gun = 'rifle', student = {}, count = 10) {
  return {
    id: String(id),
    student: {
      organization: '学校甲',
      grade: '一年级',
      className: '1班',
      ...student
    },
    gun,
    shots: Array.from({
      length: count
    }, (_, i) => ({
      shotNo: i + 1,
      scoreTenths: Math.floor(total / count) + (i < total % count ? 1 : 0)
    }))
  };
}
function result(rows, round = {}) {
  return {
    ...rankAssignments(rows),
    roundId: '1',
    revision: 2,
    official: false,
    round: {
      id: '1',
      round_no: 1,
      ...round
    }
  };
}
test('analytics excludes partial scores, counts zero and maximum, uses fixed complete samples', () => {
  const a = buildAnalytics({
    results: result([row(1, 0), row(2, 1090), row(3, 500, 'pistol'), row(4, 900, 'rifle', {}, 9)]),
    roster: [],
    filters: {}
  });
  assert.equal(a.summary.participantCount, 4);
  assert.equal(a.summary.completedCount, 3);
  assert.equal(a.summary.completionRate, 75);
  assert.equal(a.guns.rifle.meanTotalTenths, 545);
  assert.equal(a.guns.pistol.meanTotalTenths, 500);
  assert.equal(a.series[0].rifle.count, 2);
  assert.equal(a.series[0].rifle.meanTenths, 54.5);
  assert.deepEqual(a.distribution.map(b => b.rifle.count), [1, 0, 0, 0, 0, 1]);
});
test('distribution boundaries are unrounded integer totals', () => {
  const a = buildAnalytics({
    results: result([199, 200, 399, 400, 599, 600, 799, 800, 999, 1000, 1090].map((n, i) => row(i + 1, n))),
    roster: [],
    filters: {}
  });
  assert.deepEqual(a.distribution.map(b => b.rifle.count), [1, 2, 2, 2, 2, 2]);
  assert.equal(a.guns.pistol.meanTotalTenths, null);
});
test('compound identities separate schools, grades, missing data and literal missing labels', () => {
  const rows = [row(1, 500), row(2, 600, 'rifle', {
    organization: '学校乙'
  }), row(3, 700, 'rifle', {
    grade: '二年级'
  }), row(4, 800, 'rifle', {
    grade: null,
    className: null
  }), row(5, 900, 'rifle', {
    grade: '未填写年级',
    className: '未填写班级'
  })];
  const before = JSON.stringify(rows),
    r = result(rows),
    a = buildAnalytics({
      results: r,
      roster: [],
      filters: {}
    });
  assert.equal(a.classes.length, 5);
  assert.equal(a.grades.length, 5);
  assert.equal(JSON.stringify(rows), before);
  const b = buildAnalytics({
    results: r,
    roster: [],
    filters: {
      classKey: dimensionKey(['学校甲', null, null])
    }
  });
  assert.equal(b.summary.participantCount, 1);
  assert.equal(b.guns.rifle.meanTotalTenths, 800);
  assert.equal(b.options.classes.length, 5);
});
test('empty, ungrouped imports and promoted cohort do not invent participants or zero means', () => {
  const r = result([]),
    roster = [{
      organization: '学校甲',
      grade: '一年级',
      className: '1班'
    }];
  const a = buildAnalytics({
    results: r,
    roster,
    filters: {}
  });
  assert.equal(a.summary.importedCount, 1);
  assert.equal(a.summary.participantCount, 0);
  assert.equal(a.summary.completionRate, null);
  assert.equal(a.guns.rifle.meanTotalTenths, null);
  assert.equal(a.scope.grouped, false);
  const b = buildAnalytics({
    results: result([row(1, 0)], {
      round_no: 2,
      root_round_id: '1'
    }),
    roster,
    filters: {}
  });
  assert.equal(b.summary.importedCount, null);
  assert.equal(b.scope.cohort, 'promoted');
  assert.equal(b.summary.participantCount, 1);
});
test('filters reject malformed or contradictory dimension identities', () => {
  for (const q of [{
    gun: 'x'
  }, {
    gun: ['rifle']
  }, {
    gradeKey: '{}'
  }, {
    classKey: '["a"]'
  }, {
    bad: 'x'
  }, {
    gradeKey: '["a","g"]',
    classKey: '["b","g","c"]'
  }]) assert.throws(() => validateAnalyticsFilters(q));
  assert.deepEqual(validateAnalyticsFilters({
    gradeKey: '["a",null]'
  }), {
    gradeKey: '["a",null]'
  });
});
