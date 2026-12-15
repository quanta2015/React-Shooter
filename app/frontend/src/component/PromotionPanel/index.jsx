import { useState, useEffect, useRef } from "react";
import { post } from "@/api/client";
import TiePicker from "@/component/TiePicker";
export default function PromotionPanel({
  roundId,
  sourceRevision,
  roundNo,
  ranking,
  locked,
  onCreated,
  onBusyChange
}) {
  const [n, setN] = useState(Math.min(10, ranking.rows.length) || 1),
    [preview, setPreview] = useState(null),
    [selection, setSelection] = useState([]),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    request = useRef(0),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    let alive = true;
    const current = ++request.current;
    setSelection([]);
    setReason("");
    setPreview(null);
    setError("");
    if (!ranking.official || locked) return;
    const timer = setTimeout(
      () =>
        post("/rounds/" + roundId + "/promotion-preview", { n: Number(n) })
          .then((p) => {
            if (alive && current === request.current) setPreview(p);
          })
          .catch((e) => {
            if (alive) setError(e.message);
          }),
      200
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [roundId, n, sourceRevision, ranking.official, locked]);
  async function changeSelection(ids) {
    setSelection(ids);
    const current = ++request.current;
    setPreview(null);
    try {
      const p = await post("/rounds/" + roundId + "/promotion-preview", {
        n: Number(n),
        tieSelection: ids
      });
      if (mounted.current && current === request.current) setPreview(p);
    } catch (e) {
      if (mounted.current && current === request.current) setError(e.message);
    }
  }
  async function create() {
    setBusy(true);
    onBusyChange?.(true);
    setError("");
    try {
      const r = await post("/rounds/" + roundId + "/promotions", {
        n: Number(n),
        tieSelection: selection,
        sourceRevision: preview.sourceRevision,
        reason
      });
      if (mounted.current) await onCreated(r.roundId);
    } catch (e) {
      if (mounted.current) {
        setError(e.message);
        if (e.status === 409) setPreview(null);
      }
    } finally {
      if (mounted.current) {setBusy(false);onBusyChange?.(false);}
    }
  }
  return (
    <aside className="promotion-panel">
      <span className="eyebrow">
        ROUND {String(roundNo).padStart(2, "0")} → {String(roundNo + 1).padStart(2, "0")}
      </span>
      <h2>选出下一轮参赛学生</h2>
      <p className="muted">根据整轮10发总成绩选择前N名，沿用原枪种重新分组。</p>
      {!ranking.official && <p className="notice">本轮尚未全部完成，暂不能生成复赛。</p>}
      {locked && <p className="notice">后续轮次已生成，本轮成绩与晋级名单已锁定。</p>}
      <label>
        晋级人数
        <input
          type="number"
          min="1"
          max={ranking.rows.length}
          value={n}
          disabled={busy || locked || !ranking.official}
          onChange={(e) => setN(e.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {preview && (
        <>
          <div className="promotion-stats">
            <span>
              自动晋级 <b>{preview.automaticIds.length}</b> 人
            </span>
            <span>
              待选名额 <b>{preview.tieSlots}</b> 人
            </span>
          </div>
          {preview.tieSlots > 0 && (
            <>
              <TiePicker
                candidates={ranking.rows.filter((r) => preview.tieCandidateIds.includes(r.id))}
                required={preview.tieSlots}
                value={selection}
                onChange={changeSelection}
              />
              <label>
                同分选择原因
                <textarea
                  rows={2}
                  maxLength={255}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
            </>
          )}
          {preview.placements.length > 0 && (
            <div className="table-scroll">
              <table aria-label="晋级分组预览">
                <thead>
                  <tr>
                    <th>组 / 靶位</th>
                    <th>姓名</th>
                    <th>枪种</th>
                    <th>来源名次 / 总分</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.placements.map((p) => {
                    const r = ranking.rows.find((r) => r.studentId === p.studentId);
                    return (
                      <tr key={p.studentId}>
                        <td>
                          {p.groupNo} / {String(p.lane).padStart(2, "0")}
                        </td>
                        <td>{r?.student.name}</td>
                        <td>{p.gun === "rifle" ? "步枪" : "手枪"}</td>
                        <td>
                          {r?.rank} / {r ? (r.totalTenths / 10).toFixed(1) : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="preview-groups">
            {[...new Set(preview.placements.map((p) => p.groupNo))].map((g) => (
              <div key={g}>
                <b>第 {g} 组</b>
                <span>
                  {preview.placements.filter((p) => p.groupNo === g && p.gun === "rifle").length}{" "}
                  步枪 /{" "}
                  {preview.placements.filter((p) => p.groupNo === g && p.gun === "pistol").length}{" "}
                  手枪
                </span>
              </div>
            ))}
          </div>
        </>
      )}
      <button
        className="primary"
        disabled={
          busy ||
          locked ||
          !ranking.official ||
          !preview ||
          preview.selectedIds.length !== Number(n) ||
          (preview.tieSlots > 0 && !reason.trim())
        }
        onClick={create}
      >
        确认生成第{roundNo + 1}轮分组
      </button>
      <p className="muted">新轮次重新打10发；本轮成绩不会累加到复赛。</p>
    </aside>
  );
}
