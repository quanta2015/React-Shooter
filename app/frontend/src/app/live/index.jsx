import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useTrainingView } from "@/hooks/useTrainingView";
import { action } from "@/api/training";
import TrainingPicker from "@/component/TrainingPicker";
import LaneCard from "@/component/LaneCard";
const stateName = { waiting: "待开始", running: "接收中", paused: "已暂停", completed: "已完成" };
export default function Live() {
  const v = useTrainingView(),
    { isAdmin } = useAuth(),
    [dialog, setDialog] = useState(null),
    [cleared, setCleared] = useState(false),
    [busy, setBusy] = useState(false),
    data = v.data,
    group = data?.viewed.group,
    actual = data?.actualReception,
    round = data?.rounds.find((r) => r.id === data.viewed.roundId),
    assignments = data?.viewed.assignments || [],
    completed = assignments.filter((a) => a.shots.length === 10).length,
    next = data?.groups.find((g) => g.groupNo === (group?.groupNo || 0) + 1);
  const scopeKey = [v.trainingId, v.roundId, v.groupId || ""].join("/");
  useEffect(() => {
    if (dialog && dialog.scopeKey !== scopeKey) {
      setDialog(null);
      setCleared(false);
    }
  }, [dialog, scopeKey]);
  async function run(name, id, revision, confirmed = false) {
    setBusy(true);
    v.setError("");
    try {
      const r = await action(id, name, { expectedRevision: revision, cleared: confirmed });
      setDialog(null);
      if (name === "next") v.select({ groupId: r.groupId });
      await v.refresh();
    } catch (e) {
      v.setError(e.message);
      setDialog(null);
    } finally {
      setBusy(false);
    }
  }
  const show = (name) => {
    setCleared(false);
    setDialog({
      action: name,
      groupId: group.id,
      revision: group.revision,
      groupNo: group.groupNo,
      roundNo: round.roundNo,
      trainingName: data.training.name,
      scopeKey
    });
  };
  return (
    <div className="live-page">
      <div className="page-heading live-page-heading">
        <div>
          <span className="eyebrow">LIVE / EVERY SHOT</span>
          <h1>现场成绩</h1>
        </div>
        {data && (
          <div className="metrics live-title-metrics" aria-label="本组统计">
            <div>
              <small>本组学生</small>
              <strong>
                {assignments.length}
                <em> 人</em>
              </strong>
            </div>
            <div>
              <small>已完成</small>
              <strong>
                {completed}
                <em> / {assignments.length}</em>
              </strong>
            </div>
            <div>
              <small>已接收成绩</small>
              <strong>
                {assignments.reduce((s, a) => s + a.shots.length, 0)}
                <em> / {assignments.length * 10}</em>
              </strong>
            </div>
            <div>
              <small>接收状态</small>
              <strong className="metric-state">{stateName[group?.status] || "未分组"}</strong>
            </div>
          </div>

        )}
        <section className="live-status-card" aria-label="训练与接收状态">
          <div className="live-status-top">
            <TrainingPicker view={v} compact />
            <div className="live-connection-status" role="status">
              <span className={data?.mqtt.ready ? "connection-ready" : "connection-warning"}><i />{data?.mqtt.ready ? "MQTT 在线" : "MQTT 离线"}</span>
              <span className={v.connection === "online" ? "connection-ready" : "connection-warning"}><i />{v.connection === "online" ? "实时在线" : v.connection === "offline" ? "实时离线" : "正在同步"}</span>
            </div>
          </div>
          {data && <div className="live-status-bottom">
            <select className="live-round-select" aria-label="查看轮次" value={data.viewed.roundId} onChange={e=>v.select({roundId:e.target.value,groupId:null})}>{data.rounds.map(r=><option key={r.id} value={r.id}>第{r.roundNo}轮 · {r.roundNo===1?'全体学生':'晋级复赛'} · {r.status==='completed'?'已完成':r.status==='active'?'进行中':'待开始'}{r.id===data.viewed.roundId&&group ? ` / 第${group.groupNo}组` : ''}</option>)}</select>
            {actual && <div className="live-view-context"><small>实际接收：第{actual.roundNo}轮 / 第{actual.groupNo}组 · {stateName[actual.state]}<span className="actual-training-name"> · {actual.trainingName}</span></small></div>}
          </div>}
        </section>
      </div>
      {v.error && (
        <p role="alert" className="error">
          {v.error}
        </p>
      )}
      {data && (
        <div className="live-page-body">
          <div className="range-zones">
            {[
              ["步枪区", 1, 8],
              ["手枪区", 9, 14]
            ].map(([title, start, end]) => (
              <section key={title} className={start === 1 ? "rifle-zone" : "pistol-zone"}>
                <div className="zone-title">
                  <h2>{title}</h2>
                  <span>
                    {String(start).padStart(2, "0")}—{end} 号靶位
                  </span>
                </div>
                <div className="lane-grid">
                  {Array.from({ length: end - start + 1 }, (_, i) => start + i).map((n) => {
                    const p = assignments.find((a) => a.lane === n);
                    return (
                      <LaneCard
                        key={n}
                        lane={n}
                        assignment={p}
                        shots={p?.shots}
                      />
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
          {group && (
            <div className="bottom-bar">
          <div className="group-bar">
            {data.groups.map((g) => (
              <button
                key={g.id}
                className={`group-${g.status}${group?.id === g.id ? " selected" : ""}`}
                onClick={() => v.select({ groupId: g.id })}
              >
                第 {g.groupNo} 组 <small>{stateName[g.status]}</small>
              </button>
            ))}
          </div>
              {isAdmin && <div className="actions">
                <button
                  disabled={
                    busy || !data.mqtt.ready || group.status !== "waiting" || Boolean(actual)
                  }
                  className="primary"
                  onClick={() => show("start")}
                >
                  开始接收成绩
                </button>
                {actual && actual.groupId === group.id && (
                  <button
                    disabled={busy || (!data.mqtt.ready && actual.state === "paused")}
                    onClick={() =>
                      run(
                        actual.state === "running" ? "pause" : "resume",
                        actual.groupId,
                        actual.revision
                      )
                    }
                  >
                    {actual.state === "running" ? "暂停接收" : "恢复接收"}
                  </button>
                )}
                <button
                  disabled={
                    busy ||
                    group.status !== "completed" ||
                    !next ||
                    !data.mqtt.ready ||
                    Boolean(actual)
                  }
                  onClick={() => show("next")}
                >
                  下一组
                </button>
              </div>}
            </div>
          )}
          {!data.groups.length && <div className="empty">请先在轮次与分组页面生成分组。</div>}
        </div>
      )}
      {dialog && (
        <div className="modal-backdrop">
          <section role="dialog" aria-modal="true" className="dialog">
            <span className="eyebrow">RANGE CONTROL</span>
            <h2>{dialog.action === "start" ? "准备开始接收" : "准备下一组"}</h2>
            <p className="notice">
              {dialog.trainingName} · 第{dialog.roundNo}轮 / 第{dialog.groupNo}组
            </p>
            <p>请在现场靶机上清零，使发次从 1 开始。系统切换分组后，需要单独点击开始接收。</p>
            <label className="checkline">
              <input
                type="checkbox"
                checked={cleared}
                onChange={(e) => setCleared(e.target.checked)}
              />
              已在靶机完成清零，并核对学生与靶位
            </label>
            <div className="actions">
              <button onClick={() => setDialog(null)}>返回检查</button>
              <button
                className="primary"
                disabled={!cleared || busy}
                onClick={() => {
                  if (dialog.scopeKey !== scopeKey) {
                    setDialog(null);
                    return;
                  }
                  run(dialog.action, dialog.groupId, dialog.revision, true);
                }}
              >
                {dialog.action === "start" ? "确认开始" : "切换到下一组"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
