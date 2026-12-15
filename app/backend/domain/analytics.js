const {
  AppError
} = require('../middleware/errorHandler');
const guns = ['rifle', 'pistol'];
const dimensionKey = parts => JSON.stringify(parts);
const normalized = v => typeof v === 'string' && v.trim() ? v.trim() : null;
const dimensions = student => [student.organization, student.grade, student.className].map(normalized);
const collator = new Intl.Collator('zh-CN', {
  numeric: true
});
function validateAnalyticsFilters(query = {}) {
  const filters = {},
    lengths = {
      organizationKey: 1,
      gradeKey: 2,
      classKey: 3
    };
  const fail = () => {
    throw new AppError('INVALID_ANALYTICS_FILTER', '统计筛选参数不正确');
  };
  for (const [key, value] of Object.entries(query)) {
    if (typeof value !== 'string' || value.length > 2048 || !['gun', ...Object.keys(lengths)].includes(key)) fail();
    if (!value) continue;
    if (key === 'gun') {
      if (!guns.includes(value)) fail();
      filters.gun = value;
      continue;
    }
    let parts;
    try {
      parts = JSON.parse(value);
    } catch {
      fail();
    }
    if (!Array.isArray(parts) || parts.length !== lengths[key] || parts.some((p, i) => p !== null && (typeof p !== 'string' || !p.trim() || p !== p.trim() || p.length > (i ? 64 : 128)))) fail();
    filters[key] = dimensionKey(parts);
  }
  const scopes = Object.keys(lengths).filter(k => filters[k]).map(k => JSON.parse(filters[k]));
  for (const a of scopes) for (const b of scopes) if (a.length <= b.length && a.some((v, i) => v !== b[i])) fail();
  return filters;
}
function matches(student, filters, gun) {
  const parts = dimensions(student);
  return (!filters.gun || !gun || filters.gun === gun) && ['organizationKey', 'gradeKey', 'classKey'].every((k, i) => !filters[k] || dimensionKey(parts.slice(0, i + 1)) === filters[k]);
}
function counts(rows) {
  const completedCount = rows.filter(r => r.shotCount === 10).length;
  const startedCount = rows.filter(r => r.shotCount > 0 && r.shotCount < 10).length;
  return {
    participantCount: rows.length,
    completedCount,
    startedCount,
    waitingCount: rows.length - completedCount - startedCount,
    completionRate: rows.length ? completedCount / rows.length * 100 : null
  };
}
function gunStats(rows, gun) {
  const selected = rows.filter(r => r.gun === gun),
    complete = selected.filter(r => r.shotCount === 10);
  return {
    participantCount: selected.length,
    completedCount: complete.length,
    meanTotalTenths: complete.length ? complete.reduce((n, r) => n + r.totalTenths, 0) / complete.length : null,
    maxTotalTenths: complete.length ? Math.max(...complete.map(r => r.totalTenths)) : null
  };
}
const gunSummary = rows => Object.fromEntries(guns.map(g => [g, gunStats(rows, g)]));
function dimensionRows(rows, depth) {
  const groups = new Map();
  for (const r of rows) {
    const parts = dimensions(r.student).slice(0, depth),
      key = dimensionKey(parts);
    if (!groups.has(key)) groups.set(key, {
      key,
      parts,
      rows: []
    });
    groups.get(key).rows.push(r);
  }
  return [...groups.values()].map(g => ({
    key: g.key,
    label: g.parts.map((p, i) => p ?? ['未填写组织', '未填写年级', '未填写班级'][i]).join(' / '),
    organizationKey: dimensionKey(g.parts.slice(0, 1)),
    ...(depth === 3 ? {
      gradeKey: dimensionKey(g.parts.slice(0, 2))
    } : {}),
    ...counts(g.rows),
    guns: gunSummary(g.rows)
  })).sort((a, b) => collator.compare(a.label, b.label));
}
function buildAnalytics({
  results,
  roster = [],
  filters = {}
}) {
  filters = validateAnalyticsFilters(filters);
  const all = [...results.rows, ...results.incomplete],
    rows = all.filter(r => matches(r.student, filters, r.gun)),
    complete = rows.filter(r => r.shotCount === 10),
    first = results.round.round_no === 1;
  const optionStudents = all.length ? all.map(r => r.student) : first ? roster : [];
  const optionMaps = [new Map(), new Map(), new Map()];
  for (const s of optionStudents) {
    const parts = dimensions(s);
    for (let i = 0; i < 3; i++) {
      const key = dimensionKey(parts.slice(0, i + 1));
      optionMaps[i].set(key, {
        key,
        label: parts.slice(0, i + 1).map((p, j) => p ?? ['未填写组织', '未填写年级', '未填写班级'][j]).join(' / '),
        ...(i > 0 ? {
          organizationKey: dimensionKey(parts.slice(0, 1))
        } : {}),
        ...(i > 1 ? {
          gradeKey: dimensionKey(parts.slice(0, 2))
        } : {})
      });
    }
  }
  const edges = [0, 200, 400, 600, 800, 1000, 1091],
    labels = ['0–<20', '20–<40', '40–<60', '60–<80', '80–<100', '100–109'];
  const distribution = labels.map((label, i) => ({
    key: String(i),
    label,
    lowerTenths: edges[i],
    upperExclusiveTenths: edges[i + 1],
    ...Object.fromEntries(guns.map(g => {
      const sample = complete.filter(r => r.gun === g),
        count = sample.filter(r => r.totalTenths >= edges[i] && r.totalTenths < edges[i + 1]).length;
      return [g, {
        count,
        percent: sample.length ? count / sample.length * 100 : null
      }];
    }))
  }));
  const series = Array.from({
    length: 10
  }, (_, i) => ({
    shotNo: i + 1,
    ...Object.fromEntries(guns.map(g => {
      const sample = complete.filter(r => r.gun === g),
        sum = sample.reduce((n, r) => n + r.shots.find(s => s.shotNo === i + 1).scoreTenths, 0);
      return [g, {
        count: sample.length,
        meanTenths: sample.length ? sum / sample.length : null
      }];
    }))
  }));
  const classes = dimensionRows(rows, 3);
  if (filters.gun) classes.sort((a, b) => (b.guns[filters.gun].meanTotalTenths ?? -1) - (a.guns[filters.gun].meanTotalTenths ?? -1) || collator.compare(a.label, b.label));
  return {
    scope: {
      trainingId: String(results.round.root_round_id || results.round.id),
      roundId: results.roundId,
      roundNo: results.round.round_no,
      revision: results.revision,
      official: results.official,
      grouped: all.length > 0,
      cohort: first ? 'all' : 'promoted'
    },
    filters,
    options: Object.fromEntries(['organizations', 'grades', 'classes'].map((k, i) => [k, [...optionMaps[i].values()].sort((a, b) => collator.compare(a.label, b.label))])),
    summary: {
      importedCount: first ? roster.filter(s => matches(s, filters)).length : null,
      ...counts(rows)
    },
    guns: gunSummary(rows),
    grades: dimensionRows(rows, 2),
    classes,
    distribution,
    series
  };
}
module.exports = {
  buildAnalytics,
  dimensionKey,
  validateAnalyticsFilters
};
