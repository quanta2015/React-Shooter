const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadConfig } = require("../config");
const { parseShotTime } = require("../mqtt/time");
const { createScoringService } = require("../services/scoring");

const baseEnv = {
  JWT_SECRET: "x".repeat(40),
  DB_USER: "u",
  DB_PASSWORD: "p",
  DB_NAME: "d"
};

test("未来容差默认为 5 分钟，可由环境变量覆盖", () => {
  assert.equal(loadConfig(baseEnv).futureToleranceMs, 300000);
  assert.equal(loadConfig({ ...baseEnv, FUTURE_TOLERANCE_MS: "60000" }).futureToleranceMs, 60000);
  assert.equal(loadConfig({ ...baseEnv, FUTURE_TOLERANCE_MS: "0" }).futureToleranceMs, 0);
});

test("非法未来容差被拒绝，避免 NaN 导致全部成绩被隔离", () => {
  for (const value of ["abc", "-1", "1.5", "3600001"])
    assert.throws(() => loadConfig({ ...baseEnv, FUTURE_TOLERANCE_MS: value }));
});

function makeEnvelope(offsetMs) {
  const shootingTime = "2026-12-02 13:24:04.974";
  const shotAtMs = parseShotTime(shootingTime, "Asia/Shanghai");
  const payload = Buffer.from(
    JSON.stringify({
      lane: 11,
      num: 5,
      score: "6.8",
      x: -24.63,
      y: -21.74,
      projectInfo: { matchProjectName: "男子10米气手枪" },
      deviceId: "LST2601281,EC:93:A7:5B:78:91",
      shootingTime,
      scoreId: "clock-offset-fixture"
    })
  );
  return {
    topic: "2021/m10/cu/11/display",
    payload,
    retained: false,
    receivedAtMs: shotAtMs - offsetMs,
    shotAtMs
  };
}

function makeDb(envelope) {
  const inserted = [];
  const group = {
    id: 19,
    status: "running",
    receive_windows: JSON.stringify([
      { id: "w1", startAt: envelope.shotAtMs - 60000, endAt: null, startRevision: 0 }
    ])
  };
  const db = {
    async withVenueLock(fn) {
      const callbacks = [];
      const tx = {
        async query(sql, params) {
          if (sql.startsWith("SELECT * FROM shooting_scores WHERE dedupe_key")) return [];
          if (sql.startsWith("SELECT * FROM shooting_groups WHERE status='running'")) return [group];
          if (sql.startsWith("SELECT * FROM round_participants WHERE group_id")) return [];
          if (sql.startsWith("INSERT INTO shooting_scores")) {
            inserted.push({ sql, params });
            return { insertId: 1 };
          }
          throw new Error("未预期的 SQL: " + sql);
        },
        afterCommit(cb) {
          callbacks.push(cb);
        }
      };
      const result = await fn(tx);
      callbacks.forEach((cb) => cb());
      return result;
    }
  };
  return {
    db,
    reason: () => inserted[0]?.params[17] ?? null
  };
}

test("服务器时钟慢 17 秒：默认容差下不再判 OUTSIDE_WINDOW，5 秒容差下仍隔离", async () => {
  const envelope = makeEnvelope(17649);
  const events = { publish() {} };

  const relaxed = makeDb(envelope);
  await createScoringService({
    db: relaxed.db,
    clock: { now: () => envelope.receivedAtMs },
    transport: { isReady: () => true },
    events,
    config: { timezone: "Asia/Shanghai", topicLaneIndex: 3 }
  }).ingest(envelope);
  // 靶位未绑定时仅剩 EMPTY_LANE，说明时间条件已通过
  assert.equal(relaxed.reason(), "EMPTY_LANE");

  const strict = makeDb(envelope);
  await createScoringService({
    db: strict.db,
    clock: { now: () => envelope.receivedAtMs },
    transport: { isReady: () => true },
    events,
    config: { timezone: "Asia/Shanghai", topicLaneIndex: 3, futureToleranceMs: 5000 }
  }).ingest(envelope);
  assert.equal(strict.reason(), "OUTSIDE_WINDOW");
});
