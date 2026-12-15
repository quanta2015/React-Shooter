const { createHash } = require("node:crypto");
const { parseShotTime } = require("./time");
const hash = (v) => createHash("sha256").update(v).digest("hex");
const integer = (v) =>
  typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : NaN;
const stable = (v) =>
  Array.isArray(v)
    ? "[" + v.map(stable).join(",") + "]"
    : v && typeof v === "object"
      ? "{" +
        Object.keys(v)
          .sort()
          .map((k) => JSON.stringify(k) + ":" + stable(v[k]))
          .join(",") +
        "}"
      : JSON.stringify(v);
function normalizeMessage(envelope, { timezone = "Asia/Shanghai", topicLaneIndex = 3 } = {}) {
  const rawKey =
    "raw:" + hash(Buffer.concat([Buffer.from(envelope.topic), Buffer.from([0]), envelope.payload]));
  let d;
  const failure = (reason) => ({
    status: "quarantined",
    reason,
    dedupeKey: rawKey,
    canonicalHash: hash(envelope.payload),
    shot: null
  });
  try {
    d = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(envelope.payload));
  } catch {
    return failure("INVALID_JSON");
  }
  if (!d || typeof d !== "object" || Array.isArray(d)) return failure("INVALID_OBJECT");
  if (d.score === undefined) return { ...failure("STATUS_MESSAGE"), status: "ignored" };
  const parts = envelope.topic.split("/"),
    lane = integer(d.lane),
    shotNo = integer(d.num),
    score = d.score;
  if (
    parts.length !== 5 ||
    parts[0] !== "2021" ||
    parts[2] !== "cu" ||
    parts[4] !== "display" ||
    !/^\d+$/.test(parts[topicLaneIndex]) ||
    !Number.isInteger(lane) ||
    lane < 1 ||
    lane > 14 ||
    Number(parts[topicLaneIndex]) !== lane
  )
    return failure("LANE_MISMATCH");
  if (
    !Number.isInteger(shotNo) ||
    shotNo < 1 ||
    shotNo > 10 ||
    d.num === null ||
    typeof d.num === "boolean"
  )
    return failure("INVALID_SHOT_NO");
  if (
    !["number", "string"].includes(typeof score) ||
    !/^\d+(?:\.\d)?$/.test(String(score)) ||
    Number(score) < 0 ||
    Number(score) > 10.9
  )
    return failure("INVALID_SCORE");
  const shotAtMs = parseShotTime(d.shootingTime, timezone),
    projectName = d.projectInfo?.matchProjectName || "",
    deviceId = d.deviceId || "";
  if (shotAtMs === null) return failure("INVALID_TIME");
  const x = d.x == null ? null : Number(d.x),
    y = d.y == null ? null : Number(d.y);
  if ([x, y].some((v) => v !== null && (!Number.isFinite(v) || Math.abs(v) > 99999999)))
    return failure("INVALID_COORDINATES");
  if (
    typeof projectName !== "string" ||
    projectName.length > 128 ||
    typeof deviceId !== "string" ||
    deviceId.length > 160
  )
    return failure("INVALID_DEVICE");
  const scoreTenths = Math.round(Number(score) * 10),
    fingerprintHash = hash(
      JSON.stringify([
        envelope.topic,
        lane,
        shotNo,
        scoreTenths,
        x,
        y,
        projectName,
        deviceId,
        shotAtMs
      ])
    );
  if (
    d.scoreId !== undefined &&
    (typeof d.scoreId !== "string" || !/^[\x21-\x7e]{1,128}$/.test(d.scoreId))
  )
    return failure("INVALID_SCORE_ID");
  if (!d.scoreId && !deviceId) return failure("MISSING_FINGERPRINT_FIELDS");
  const result = {
    status: "valid",
    dedupeKey: d.scoreId ? "id:" + d.scoreId : "fp:" + fingerprintHash,
    canonicalHash: hash(stable(d)),
    scoreId: d.scoreId || null,
    shot: { lane, shotNo, scoreTenths, x, y, projectName, deviceId, shotAtMs }
  };
  if (envelope.retained) return { ...result, status: "quarantined", reason: "RETAINED_MESSAGE" };
  if ((lane <= 8 && projectName.includes("手枪")) || (lane >= 9 && projectName.includes("步枪")))
    return { ...result, status: "quarantined", reason: "PROJECT_MISMATCH" };
  return result;
}
module.exports = { normalizeMessage };
