const { AppError } = require("../middleware/errorHandler");
const { studentOf } = require("../domain/grouping");
const { json } = require("../domain/common");
const { rankTrainingAssignments } = require('../domain/training-ranking');
function studentProjection(s, actor) {
  const result = { ...s };
  if (actor.role !== "admin") {
    delete result.externalId;
    result.externalIdMasked = s.externalId ? "****" + s.externalId.slice(-4) : "";
  }
  return result;
}
const roundProjection = (r) => ({
  id: String(r.id),
  trainingId: String(r.root_round_id || r.id),
  roundNo: r.round_no,
  sourceRoundId: r.source_round_id ? String(r.source_round_id) : null,
  name: r.training_name,
  mode: r.mode,
  status: r.status,
  revision: Number(r.revision),
  imported: Boolean(r.import_key),
  filename: r.original_filename,
  startedAt: r.started_at,
  lockedAt: r.locked_at
});
const groupProjection = (g) => ({
  id: String(g.id),
  roundId: String(g.round_id),
  groupNo: g.group_no,
  status: g.status,
  revision: Number(g.revision),
  windowId: g.current_window_id
});
function createQueryService({ db, transport, services = {} }) {
  return {
    async liveDisplay(actor) {
      const selected = services.displayControl ? await services.displayControl.selection() : null;
      // Resolve the current reception afresh on every refresh, including training switches.
      let [current] = await db.query(`SELECT g.id group_id, g.round_id, COALESCE(r.root_round_id,r.id) training_id
        FROM shooting_groups g JOIN shooting_rounds r ON r.id=g.round_id
        ORDER BY CASE WHEN g.status IN ('running','paused') THEN 0 ELSE 1 END,
          g.updated_at DESC, g.id DESC LIMIT 1`);
      if (selected?.trainingId) current={training_id:selected.trainingId,round_id:selected.roundId,group_id:selected.groupId};
      if (!current) return null;
      const snapshot = await this.snapshot(actor, { trainingId: String(current.training_id),
        roundId: String(current.round_id), groupId: current.group_id ? String(current.group_id) : null });
      const round = snapshot.rounds.find(r => r.id === snapshot.viewed.roundId);
      const ranking = await this.trainingRanking(actor, {trainingId: String(current.training_id)});
      const lanes = await db.query(`SELECT p.student_id,p.lane FROM round_participants p
        JOIN shooting_rounds r ON r.id=p.round_id WHERE r.id=? OR r.root_round_id=? ORDER BY r.round_no,p.id`,
        [current.training_id,current.training_id]);
      const latestLane = new Map(lanes.map(p => [String(p.student_id),p.lane]));
      return { trainingId:String(current.training_id),selectionRevision:selected?.revision||0, trainingName: snapshot.training.name, roundNo: round.roundNo,
        trainingLeaders: ranking.rows.map(p => ({name:p.student.name, lane:latestLane.get(p.studentId), totalTenths:p.totalTenths})),
        mode: round.mode, groupNo: snapshot.viewed.group?.groupNo||null, state: snapshot.viewed.group?.status||null,
        assignments: snapshot.viewed.assignments.map(p => ({ lane: p.lane, gun: p.gun,
          name: p.student.name, shots: p.shots.map(s => ({ shotNo: s.shotNo, scoreTenths: s.scoreTenths })) })) };
    },
    async trainingRanking(actor, { trainingId }) {
      return db.readSnapshot(async tx => {
        const [training] = await tx.query('SELECT id FROM shooting_rounds WHERE id=? AND round_no=1', [trainingId]);
        if (!training) throw new AppError('NOT_FOUND', '训练不存在', 404);
        const participants = await tx.query('SELECT p.* FROM round_participants p JOIN shooting_rounds r ON r.id=p.round_id WHERE r.id=? OR r.root_round_id=? ORDER BY r.round_no,p.id', [trainingId, trainingId]);
        const scores = await tx.query("SELECT s.participant_id,s.shot_no,s.score_tenths FROM shooting_scores s JOIN round_participants p ON p.id=s.participant_id JOIN shooting_rounds r ON r.id=p.round_id WHERE (r.id=? OR r.root_round_id=?) AND s.status='accepted'", [trainingId, trainingId]);
        const shots = new Map();
        for (const s of scores) {
          const id = String(s.participant_id);
          if (!shots.has(id)) shots.set(id, []);
          shots.get(id).push({ shotNo: s.shot_no, scoreTenths: s.score_tenths });
        }
        const rows = rankTrainingAssignments(participants.map(p => ({
          id: String(p.id), studentId: String(p.student_id), gun: p.gun,
          student: json(p.student_snapshot), shots: shots.get(String(p.id)) || []
        }))).slice(0, 10).map(row => ({ ...row, student: studentProjection(row.student, actor) }));
        return { trainingId: String(trainingId), rows };
      });
    },
    async listTrainings(actor, { search = "", page, pageSize = 10 } = {}) {
      const pattern="%"+String(search).slice(0,128)+"%";
      const paged=page!==undefined;const current=paged?Number(page):1,size=paged?Number(pageSize):200;
      if(!Number.isInteger(current)||current<1||!Number.isInteger(size)||size<1||size>200)throw new AppError('INVALID_PAGE','分页参数错误');
      const [count]=await db.query("SELECT COUNT(*) n FROM shooting_rounds WHERE round_no=1 AND training_name LIKE ?",[pattern]);
      const rows=await db.query("SELECT r.*,(SELECT COUNT(*) FROM students s WHERE s.training_id=r.id) student_count FROM shooting_rounds r WHERE r.round_no=1 AND r.training_name LIKE ? ORDER BY r.id DESC LIMIT ? OFFSET ?",[pattern,size,(current-1)*size]);
      return {rows:rows.map(r=>({...roundProjection(r),studentCount:Number(r.student_count)})),total:Number(count.n),page:current,pageSize:size};
    },
    async listStudents(actor, { trainingId, organization, grade, className, search = "" } = {}) {
      const clauses = [
          "training_id=?",
          actor.role === "admin" ? "(name LIKE ? OR external_id LIKE ?)" : "name LIKE ?"
        ],
        params = [trainingId, "%" + search + "%"];
      if (actor.role === "admin") params.push("%" + search + "%");
      for (const [key, v] of [
        ["organization", organization],
        ["grade", grade],
        ["class_name", className]
      ])
        if (v) {
          clauses.push(key + "=?");
          params.push(v);
        }
      const rows = await db.query(
        "SELECT * FROM students WHERE " +
          clauses.join(" AND ") +
          " ORDER BY import_order LIMIT 10000",
        params
      );
      return { rows: rows.map((s) => studentProjection(studentOf(s), actor)) };
    },
    async snapshot(actor, { trainingId, roundId, groupId }) {
      return db.transaction(async (tx) => {
        const rounds = await tx.query(
          "SELECT * FROM shooting_rounds WHERE id=? OR root_round_id=? ORDER BY round_no",
          [trainingId, trainingId]
        );
        const training = rounds.find(
          (r) => String(r.id) === String(trainingId) && r.round_no === 1
        );
        if (!training) throw new AppError("NOT_FOUND", "训练不存在", 404);
        const viewedRound = rounds.find((r) => String(r.id) === String(roundId || trainingId));
        if (!viewedRound) throw new AppError("INVALID_ROUND", "所选轮次不属于此训练");
        const groups = await tx.query(
          "SELECT * FROM shooting_groups WHERE round_id=? ORDER BY group_no",
          [viewedRound.id]
        );
        const viewedGroup = groupId
          ? groups.find((g) => String(g.id) === String(groupId))
          : groups[0];
        if (groupId && !viewedGroup) throw new AppError("INVALID_GROUP", "所选分组不属于此轮次");
        const ps = viewedGroup
          ? await tx.query("SELECT * FROM round_participants WHERE group_id=? ORDER BY lane", [
              viewedGroup.id
            ])
          : [];
        const shots = viewedGroup
          ? await tx.query(
              "SELECT s.id,s.participant_id,s.lane,s.shot_no,s.score_tenths,s.x,s.y,s.project_name,s.shooting_at FROM shooting_scores s JOIN round_participants p ON p.id=s.participant_id WHERE p.group_id=? AND s.status='accepted' ORDER BY s.shot_no",
              [viewedGroup.id]
            )
          : [];
        const [actual] = await tx.query(
          "SELECT g.*,r.round_no actual_round_no,COALESCE(r.root_round_id,r.id) actual_training_id,r.training_name FROM shooting_groups g JOIN shooting_rounds r ON r.id=g.round_id WHERE g.status IN ('running','paused') LIMIT 1"
        );
        const assignments = ps.map((p) => ({
          id: String(p.id),
          studentId: String(p.student_id),
          sourceAssignmentId: p.source_participant_id ? String(p.source_participant_id) : null,
          sourceRank: p.source_rank,
          sourceTotalTenths: p.source_total_tenths,
          lane: p.lane,
          gun: p.gun,
          student: studentProjection(json(p.student_snapshot), actor),
          shots: shots
            .filter((s) => String(s.participant_id) === String(p.id))
            .map((s) => ({
              id: String(s.id),
              shotNo: s.shot_no,
              scoreTenths: s.score_tenths,
              x: s.x === null ? null : Number(s.x),
              y: s.y === null ? null : Number(s.y),
              projectName: s.project_name,
              shootingAt: s.shooting_at
            }))
        }));
        return {
          revision: Number(viewedRound.revision),
          training: roundProjection(training),
          rounds: rounds.map(roundProjection),
          groups: groups.map(groupProjection),
          viewed: {
            roundId: String(viewedRound.id),
            groupId: viewedGroup ? String(viewedGroup.id) : null,
            group: viewedGroup ? groupProjection(viewedGroup) : null,
            assignments
          },
          actualReception: actual
            ? {
                roundId: String(actual.round_id),
                trainingId: String(actual.actual_training_id),
                trainingName: actual.training_name,
                roundNo: actual.actual_round_no,
                groupNo: actual.group_no,
                groupId: String(actual.id),
                state: actual.status,
                revision: Number(actual.revision)
              }
            : null,
          mqtt: { ready: transport.isReady() },
          permissions: { canManage: actor.role === "admin" }
        };
      });
    }
  };
}
module.exports = { createQueryService };
