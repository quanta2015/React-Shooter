function gunForLane(lane) {
  return lane <= 8 ? "rifle" : "pistol";
}
function buildFirstPlacements(students, mode) {
  if (!["rifle", "pistol", "mixed"].includes(mode)) throw new Error("Invalid mode");
  const lanes =
    mode === "rifle"
      ? [1, 2, 3, 4, 5, 6, 7, 8]
      : mode === "pistol"
        ? [9, 10, 11, 12, 13, 14]
        : Array.from({ length: 14 }, (_, i) => i + 1);
  return [...students]
    .sort((a, b) => a.importOrder - b.importOrder)
    .map((s, i) => ({
      studentId: String(s.id),
      groupNo: Math.floor(i / lanes.length) + 1,
      lane: lanes[i % lanes.length],
      gun: gunForLane(lanes[i % lanes.length])
    }));
}
function buildNextPlacements(advancers) {
  const counters = { rifle: 0, pistol: 0 };
  return advancers.map((a) => {
    const i = counters[a.gun]++,
      size = a.gun === "rifle" ? 8 : 6;
    return {
      studentId: String(a.student.id),
      groupNo: Math.floor(i / size) + 1,
      lane: (a.gun === "rifle" ? 1 : 9) + (i % size),
      gun: a.gun
    };
  });
}
const studentOf = (s) => ({
  id: String(s.id),
  trainingId: String(s.training_id),
  externalId: s.external_id,
  name: s.name,
  organization: s.organization,
  gender: s.gender,
  age: s.age,
  className: s.class_name,
  grade: s.grade,
  importOrder: s.import_order
});
async function insertPlacements(tx, roundId, placements, students, advancers = []) {
  const groups = new Map(),
    byId = new Map(students.map((s) => [String(s.id), s])),
    source = new Map(advancers.map((a) => [String(a.student.id), a]));
  for (const p of placements) {
    if (!groups.has(p.groupNo)) {
      const g = await tx.query("INSERT INTO shooting_groups(round_id,group_no) VALUES(?,?)", [
        roundId,
        p.groupNo
      ]);
      groups.set(p.groupNo, String(g.insertId));
    }
    const a = source.get(p.studentId);
    await tx.query(
      "INSERT INTO round_participants(round_id,group_id,student_id,lane,gun,student_snapshot,source_participant_id,source_rank,source_total_tenths) VALUES(?,?,?,?,?,?,?,?,?)",
      [
        roundId,
        groups.get(p.groupNo),
        p.studentId,
        p.lane,
        p.gun,
        JSON.stringify(byId.get(p.studentId)),
        a?.sourceAssignmentId || null,
        a?.sourceRank || null,
        a?.sourceTotalTenths ?? null
      ]
    );
  }
}
module.exports = {
  gunForLane,
  buildFirstPlacements,
  buildNextPlacements,
  studentOf,
  insertPlacements
};
