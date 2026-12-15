function rankAssignments(assignments) {
  const complete = [],
    incomplete = [];
  for (const a of assignments) {
    const shots = a.shots || [],
      unique = new Set(shots.map((s) => s.shotNo));
    const row = {
      ...a,
      shotCount: unique.size,
      totalTenths: shots.reduce((sum, s) => sum + s.scoreTenths, 0)
    };
    (shots.length === 10 &&
    unique.size === 10 &&
    shots.every((s) => s.shotNo >= 1 && s.shotNo <= 10)
      ? complete
      : incomplete
    ).push(row);
  }
  complete.sort((a, b) => b.totalTenths - a.totalTenths || (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
  let previous,
    rank = 0;
  complete.forEach((r, i) => {
    if (r.totalTenths !== previous) rank = i + 1;
    r.rank = rank;
    previous = r.totalTenths;
  });
  return { rows: complete, incomplete };
}
module.exports = { rankAssignments };
