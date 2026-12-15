const { normalizeMessage } = require("../mqtt/normalize");
const { sqlTime, json, changed } = require("../domain/common");
const { AppError } = require("../middleware/errorHandler");
async function recordShotTx(
  { tx, clock, transport, events },
  { messageId, assignmentId, shot, actorId, claimReason }
) {
  const [p] = await tx.query(
    "SELECT p.*,r.locked_at,r.status round_status FROM round_participants p JOIN shooting_rounds r ON r.id=p.round_id WHERE p.id=? FOR UPDATE",
    [assignmentId]
  );
  if (!p || p.locked_at) throw new AppError("ROUND_LOCKED", "目标不存在或来源轮已锁定", 409);
  if (p.lane !== shot.lane) throw new AppError("LANE_MISMATCH", "原始靶号与目标不一致");
  const [occupied] = await tx.query(
    "SELECT id FROM shooting_scores WHERE participant_id=? AND accepted_shot_no=?",
    [assignmentId, shot.shotNo]
  );
  if (occupied) throw new AppError("SHOT_OCCUPIED", "目标发次已有成绩", 409);
  const [g] = await tx.query("SELECT * FROM shooting_groups WHERE id=? FOR UPDATE", [p.group_id]);
  await tx.query(
    "UPDATE shooting_scores SET status='accepted',reason=NULL,participant_id=?,claimed_by=?,claimed_at=?,claim_reason=? WHERE id=?",
    [
      assignmentId,
      actorId || null,
      actorId ? sqlTime(clock.now()) : null,
      claimReason || null,
      messageId
    ]
  );
  await tx.query("UPDATE shooting_groups SET revision=revision+1 WHERE id=?", [p.group_id]);
  await tx.query(
    "UPDATE shooting_rounds SET revision=revision+1,started_at=COALESCE(started_at,?),status=IF(status='draft','active',status) WHERE id=?",
    [sqlTime(clock.now()), p.round_id]
  );
  const [incomplete] = await tx.query(
    "SELECT p.id FROM round_participants p LEFT JOIN shooting_scores s ON s.participant_id=p.id AND s.status='accepted' WHERE p.group_id=? GROUP BY p.id HAVING COUNT(s.id)<>10 LIMIT 1",
    [p.group_id]
  );
  let groupCompleted = false,
    roundCompleted = false;
  if (!incomplete && g.status !== "completed") {
    const windows = json(g.receive_windows);
    if (windows.at(-1)?.endAt === null) windows.at(-1).endAt = clock.now();
    await tx.query(
      "UPDATE shooting_groups SET status='completed',completed_at=?,receive_ended_at=COALESCE(receive_ended_at,?),receive_windows=? WHERE id=?",
      [sqlTime(clock.now()), sqlTime(clock.now()), JSON.stringify(windows), g.id]
    );
    groupCompleted = true;
    tx.afterCommit(() =>
      events?.publish({
        type: "group.completed",
        roundId: String(p.round_id),
        groupId: String(g.id)
      })
    );
  }
  const [remaining] = await tx.query(
    "SELECT id FROM shooting_groups WHERE round_id=? AND status<>'completed' LIMIT 1",
    [p.round_id]
  );
  if (!remaining && transport.isReady() && p.round_status !== "completed") {
    await tx.query("UPDATE shooting_rounds SET status='completed',completed_at=? WHERE id=?", [
      sqlTime(clock.now()),
      p.round_id
    ]);
    roundCompleted = true;
    tx.afterCommit(() => events?.publish({ type: "round.completed", roundId: String(p.round_id) }));
  }
  changed(tx, events, p.round_id);
  return { assignmentId: String(assignmentId), groupCompleted, roundCompleted };
}
function createScoringService({ db, clock, transport, events, config = {} }) {
  return {
    async ingest(envelope) {
      const m = normalizeMessage(envelope, config);
      return db.withVenueLock(async (tx) => {
        const [existing] = await tx.query(
          "SELECT * FROM shooting_scores WHERE dedupe_key=? FOR UPDATE",
          [m.dedupeKey]
        );
        if (existing) {
          const collision = existing.canonical_hash !== m.canonicalHash;
          await tx.query(
            "UPDATE shooting_scores SET delivery_count=delivery_count+1,last_received_at=?,conflict_count=conflict_count+?,history_json=IF(?,JSON_ARRAY_APPEND(COALESCE(history_json,JSON_ARRAY()),'$',CAST(? AS JSON)),history_json) WHERE id=?",
            [
              sqlTime(envelope.receivedAtMs),
              collision ? 1 : 0,
              collision,
              JSON.stringify({
                action: "collision",
                at: envelope.receivedAtMs,
                topic: envelope.topic,
                payloadBase64: envelope.payload.toString("base64")
              }),
              existing.id
            ]
          );
          return { status: collision ? "collision" : "duplicate", messageId: String(existing.id) };
        }
        const s = m.shot;
        let status = m.status === "valid" ? "pending" : m.status,
          reason = m.reason || null,
          assignmentId;
        if (status === "pending") {
          const [g] = await tx.query(
            "SELECT * FROM shooting_groups WHERE status='running' FOR UPDATE"
          );
          if (!g) reason = "NO_RUNNING_GROUP";
          else {
            const windows = json(g.receive_windows),
              w = windows.at(-1);
            if (
              s.shotAtMs < w.startAt ||
              s.shotAtMs > envelope.receivedAtMs + (config.futureToleranceMs ?? 300000)
            )
              reason = "OUTSIDE_WINDOW";
            else {
              const [p] = await tx.query(
                "SELECT * FROM round_participants WHERE group_id=? AND lane=?",
                [g.id, s.lane]
              );
              if (!p) reason = "EMPTY_LANE";
              else assignmentId = String(p.id);
            }
          }
          if (reason) status = "quarantined";
        }
        const result = await tx.query(
          "INSERT INTO shooting_scores(dedupe_key,score_id,canonical_hash,lane,shot_no,score_tenths,x,y,project_name,device_id,topic,raw_payload,is_retained,shooting_at,received_at,last_received_at,status,reason) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          [
            m.dedupeKey,
            m.scoreId || null,
            m.canonicalHash,
            s?.lane ?? null,
            s?.shotNo ?? null,
            s?.scoreTenths ?? null,
            s?.x ?? null,
            s?.y ?? null,
            s?.projectName || null,
            s?.deviceId || null,
            envelope.topic,
            envelope.payload,
            envelope.retained ? 1 : 0,
            s ? sqlTime(s.shotAtMs) : null,
            sqlTime(envelope.receivedAtMs),
            sqlTime(envelope.receivedAtMs),
            status,
            reason
          ]
        );
        const messageId = String(result.insertId);
        if (assignmentId) {
          try {
            const recorded = await recordShotTx(
              { tx, clock, transport, events },
              { messageId, assignmentId, shot: s }
            );
            return { status: "accepted", messageId, ...recorded };
          } catch (e) {
            if (e.errorKey !== "SHOT_OCCUPIED") throw e;
            await tx.query(
              "UPDATE shooting_scores SET status='quarantined',reason='SHOT_OCCUPIED' WHERE id=?",
              [messageId]
            );
            status = "quarantined";
          }
        }
        tx.afterCommit(() => events?.publish({ type: "exceptions.changed" }));
        return { status, messageId };
      });
    },
    async finalizeCompletedRounds() {
      if (!transport.isReady()) return;
      await db.withVenueLock(async (tx) => {
        const rounds = await tx.query(
          "SELECT r.id FROM shooting_rounds r WHERE r.status='active' AND EXISTS(SELECT 1 FROM shooting_groups g WHERE g.round_id=r.id) AND NOT EXISTS(SELECT 1 FROM shooting_groups g WHERE g.round_id=r.id AND g.status<>'completed') FOR UPDATE"
        );
        for (const r of rounds) {
          await tx.query(
            "UPDATE shooting_rounds SET status='completed',completed_at=?,revision=revision+1 WHERE id=?",
            [sqlTime(clock.now()), r.id]
          );
          tx.afterCommit(() => events?.publish({ type: "round.completed", roundId: String(r.id) }));
        }
      });
    }
  };
}
module.exports = { createScoringService, recordShotTx };
