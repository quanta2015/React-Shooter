const {
  rankAssignments
} = require("./ranking");
const {
  json
} = require("./common");
const {
  AppError
} = require("../middleware/errorHandler");
async function loadRoundResults(tx, roundId) {
  const [r] = await tx.query("SELECT * FROM shooting_rounds WHERE id=?", [roundId]);
  if (!r) throw new AppError("NOT_FOUND", "轮次不存在", 404);
  const ps = await tx.query("SELECT p.*,g.group_no FROM round_participants p JOIN shooting_groups g ON g.id=p.group_id WHERE p.round_id=? ORDER BY p.id", [roundId]);
  const shots = await tx.query("SELECT s.participant_id,s.shot_no,s.score_tenths FROM shooting_scores s JOIN round_participants p ON p.id=s.participant_id WHERE p.round_id=? AND s.status='accepted' ORDER BY s.shot_no", [roundId]);
  const byParticipant = new Map();
  for (const s of shots) {
    const key = String(s.participant_id);
    if (!byParticipant.has(key)) byParticipant.set(key, []);
    byParticipant.get(key).push({
      shotNo: s.shot_no,
      scoreTenths: s.score_tenths
    });
  }
  const result = rankAssignments(ps.map(p => ({
    id: String(p.id),
    studentId: String(p.student_id),
    student: json(p.student_snapshot),
    groupId: String(p.group_id),
    groupNo: p.group_no,
    lane: p.lane,
    gun: p.gun,
    shots: byParticipant.get(String(p.id)) || []
  })));
  return {
    ...result,
    roundId: String(roundId),
    revision: Number(r.revision),
    official: r.status === "completed" && result.incomplete.length === 0 && ps.length > 0,
    round: r
  };
}
module.exports = {
  loadRoundResults
};
