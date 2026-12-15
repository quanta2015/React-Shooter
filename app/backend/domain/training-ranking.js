const { rankAssignments } = require('./ranking');

function rankTrainingAssignments(assignments) {
  const { rows, incomplete } = rankAssignments(assignments);
  const unfinished = new Set(incomplete.map(row => row.studentId));
  const totals = new Map();
  for (const row of rows) {
    if (unfinished.has(row.studentId)) continue;
    const total = totals.get(row.studentId) || {
      studentId: row.studentId, student: row.student, gun: row.gun, totalTenths: 0
    };
    total.totalTenths += row.totalTenths;
    totals.set(row.studentId, total);
  }
  const ranked = [...totals.values()].sort((a, b) => b.totalTenths - a.totalTenths || (BigInt(a.studentId) < BigInt(b.studentId) ? -1 : 1));
  let previous, rank = 0;
  return ranked.map((row, index) => {
    if (row.totalTenths !== previous) rank = index + 1;
    previous = row.totalTenths;
    return { ...row, rank };
  });
}
module.exports = { rankTrainingAssignments };
