import { useState, useEffect, useCallback, useRef } from "react";
import { get, post, patch, put } from "@/api/client";
import { useTrainingView } from "@/hooks/useTrainingView";
import TrainingPicker from "@/component/TrainingPicker";
export default function Settings() {
  const v = useTrainingView(),
    [accounts, setAccounts] = useState([]),
    [mqtt, setMqtt] = useState(null),
    [exceptions, setExceptions] = useState([]),
    [detail, setDetail] = useState(null),
    [notice, setNotice] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [reason, setReason] = useState(""),
    [assignmentId, setAssignmentId] = useState(""),
    [filters, setFilters] = useState({ reason: "", lane: "", from: "", to: "" }),
    [page, setPage] = useState(1),
    [paging, setPaging] = useState({ total: 0, pages: 0 });
  const listRequest = useRef(0),
    scopeKey = [v.trainingId, v.roundId, v.data?.viewed.groupId || ""].join("/");
  useEffect(() => {
    setAssignmentId("");
  }, [scopeKey]);
  const scopeMatches =
    v.data?.training.id === v.trainingId &&
    v.data?.viewed.roundId === v.roundId &&
    (!v.groupId || v.data?.viewed.groupId === v.groupId);
  const selectedTarget =
    scopeMatches &&
    v.data?.viewed.assignments.find((a) => a.id === assignmentId && a.lane === detail?.lane);
  const updateFilter = (key, value) => {
    setPage(1);
    setFilters((old) => ({ ...old, [key]: value }));
  };
  const load = useCallback(async () => {
    const current = ++listRequest.current;
    const params = {
      page,
      ...filters,
      from: filters.from ? new Date(filters.from).toISOString() : undefined,
      to: filters.to ? new Date(filters.to).toISOString() : undefined
    };
    const [a, m, e] = await Promise.all([
      get("/viewers"),
      get("/settings/mqtt"),
      get("/exceptions", params)
    ]);
    if (current !== listRequest.current) return;
    setPaging(e);
    setAccounts(a);
    setMqtt(m);
    setExceptions(e.rows);
  }, [page, filters]);
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);
  async function run(fn) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">SYSTEM / CONTROL</span>
          <h1>系统设置</h1>
          <p>管理浏览账号、MQTT连接与异常成绩核对。</p>
        </div>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <div className="settings-grid">
        <section className="panel">
          <h2>浏览与大屏账号</h2>
          <p className="muted">浏览账号可查看名单、现场成绩及排名；Guest 仅可查看现场成绩大屏。</p>
          <form
            className="account-form"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget,
                body = Object.fromEntries(new FormData(form));
              run(async () => {
                await post("/viewers", body);
                form.reset();
                setNotice("账号已创建");
              });
            }}
          >
            <label>
              用户名
              <input name="username" required minLength={2} maxLength={64} autoComplete="off" />
            </label>
            <label>
              初始密码
              <input
                name="password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
              />
            </label>
            <label>角色<select name="role" aria-label="角色"><option value="viewer">只读浏览</option><option value="guest">Guest · 现场大屏</option></select></label>
            <button className="primary" disabled={busy}>
              创建账号
            </button>
          </form>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>用户名</th><th>角色</th>
                  <th>状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((a) => (
                  <tr key={a.id}>
                    <td>{a.username}</td><td>{a.role === "guest" ? "Guest · 现场大屏" : "只读浏览"}</td>
                    <td>{a.enabled ? "已启用" : "已停用"}</td>
                    <td>
                      <button
                        disabled={busy}
                        onClick={() =>
                          run(() => patch("/viewers/" + a.id, { enabled: !a.enabled }))
                        }
                      >
                        {a.enabled ? "停用" : "启用"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel">
          <div className="section-heading">
            <h2>MQTT 连接</h2>
            <span className="role-tag">{mqtt?.ready ? "订阅就绪" : "未就绪"}</span>
            <button className="text-button" onClick={() => run(load)}>
              刷新状态
            </button>
          </div>
          <p className="muted">只有场地空闲时可以修改 MQTT 配置。</p>
          {mqtt && (
            <form
              key={mqtt.revision}
              onSubmit={(e) => {
                e.preventDefault();
                const body = Object.fromEntries(new FormData(e.currentTarget));
                if (body.password === "") delete body.password;
                body.topicLaneIndex = Number(body.topicLaneIndex);
                body.expectedRevision = mqtt.revision;
                run(async () => {
                  const saved = await put("/settings/mqtt", body);
                  setMqtt(saved);
                  setNotice("MQTT配置已保存；连接状态以订阅就绪标识为准。");
                });
              }}
            >
              <label>
                Broker 地址
                <input
                  name="url"
                  defaultValue={mqtt.url}
                  placeholder="mqtt://192.168.1.10:1883"
                  required
                />
              </label>
              <div className="form-row">
                <label>
                  MQTT用户名
                  <input name="username" defaultValue={mqtt.username} />
                </label>
                <label>
                  MQTT密码
                  <input
                    name="password"
                    type="password"
                    defaultValue=""
                    autoComplete="new-password"
                    placeholder={mqtt.hasPassword ? "已保存密码，留空不修改" : "未设置"}
                  />
                </label>
              </div>
              <label>
                订阅主题
                <input name="topic" defaultValue={mqtt.topic || "2021/+/cu/+/display"} required />
              </label>
              <label>
                靶号提取索引
                <input name="topicLaneIndex" type="number" defaultValue={3} readOnly />
              </label>
              <button disabled={busy} className="primary">
                保存并重新连接
              </button>
            </form>
          )}
        </section>
      </div>
      <section className="panel">
        <div className="section-heading">
          <div>
            <h2>异常成绩核对</h2>
            <p className="muted">
              仅认领已有原始成绩，不能修改环数或发次。已生成复赛的来源轮成绩锁定。
            </p>
          </div>
          <div className="filters">
            <label>
              异常原因
              <input
                placeholder="原因包含文字"
                value={filters.reason}
                onChange={(e) => updateFilter("reason", e.target.value)}
              />
            </label>
            <label>
              靶号
              <input
                type="number"
                min="1"
                max="14"
                value={filters.lane}
                onChange={(e) => updateFilter("lane", e.target.value)}
              />
            </label>
            <label>
              收到时间从
              <input
                type="datetime-local"
                value={filters.from}
                onChange={(e) => updateFilter("from", e.target.value)}
              />
            </label>
            <label>
              至
              <input
                type="datetime-local"
                value={filters.to}
                onChange={(e) => updateFilter("to", e.target.value)}
              />
            </label>
          </div>
          <button onClick={() => run(load)}>刷新异常</button>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>消息ID</th>
                <th>靶位 / 发次</th>
                <th>成绩</th>
                <th>原因</th>
                <th>重复 / 冲突</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {exceptions.map((e) => (
                <tr key={e.id}>
                  <td>{e.id}</td>
                  <td>
                    {e.lane || "—"} / {e.shot_no || "—"}
                  </td>
                  <td>{e.score_tenths === null ? "—" : (e.score_tenths / 10).toFixed(1)}</td>
                  <td>{e.reason || e.status}</td>
                  <td>
                    {e.delivery_count} / {e.conflict_count}
                  </td>
                  <td>
                    <button
                      onClick={() =>
                        run(async () => {
                          setDetail(await get("/exceptions/" + e.id));
                          setReason("");
                          setAssignmentId("");
                        })
                      }
                    >
                      查看并核对
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="pagination">
          <button disabled={busy || page <= 1} onClick={() => setPage(page - 1)}>
            上一页异常
          </button>
          <span>
            共 {paging.total} 条 · 第 {page} / {Math.max(1, paging.pages)} 页
          </span>
          <button disabled={busy || page >= paging.pages} onClick={() => setPage(page + 1)}>
            下一页异常
          </button>
        </div>
        {!exceptions.length && <div className="empty">暂无待核对的异常消息。</div>}
      </section>
      <section className="panel">
        <h2>修改当前账号密码</h2>
        <p className="muted">修改后，该账号的所有登录令牌立即失效。</p>
        <form
          className="account-form"
          onSubmit={(e) => {
            e.preventDefault();
            const body = Object.fromEntries(new FormData(e.currentTarget));
            run(async () => {
              await post("/auth/password", body);
              window.dispatchEvent(new Event("auth-invalid"));
            });
          }}
        >
          <label>
            当前密码
            <input
              name="currentPassword"
              type="password"
              required
              autoComplete="current-password"
            />
          </label>
          <label>
            新密码
            <input
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
            />
          </label>
          <button disabled={busy}>修改密码并重新登录</button>
        </form>
      </section>
      {detail && (
        <div className="modal-backdrop">
          <section className="dialog wide" role="dialog" aria-modal="true">
            <h2>核对原始成绩 · {detail.id}</h2>
            <p className="muted">原因：{detail.reason || detail.status} / 原始成绩只读</p>
            <pre className="raw-message">{detail.rawText}</pre>
            {detail.history_json?.length > 0 && (
              <section>
                <h3>同ID冲突与认领历史</h3>
                {detail.history_json.map((entry, i) => (
                  <div key={i}>
                    <p className="muted">
                      {entry.action} · {new Date(entry.at).toLocaleString()} {entry.reason || ""}
                    </p>
                    {entry.payloadBase64 ? (
                      <pre className="raw-message">
                        {new TextDecoder().decode(
                          Uint8Array.from(atob(entry.payloadBase64), (c) => c.charCodeAt(0))
                        )}
                      </pre>
                    ) : (
                      <pre className="raw-message">{JSON.stringify(entry, null, 2)}</pre>
                    )}
                  </div>
                ))}
              </section>
            )}
            <TrainingPicker view={v} />
            <div className="form-row">
              <label>
                目标轮次
                <select
                  value={v.roundId || ""}
                  onChange={(e) => v.select({ roundId: e.target.value, groupId: null })}
                >
                  {v.data?.rounds.map((r) => (
                    <option key={r.id} value={r.id}>
                      第{r.roundNo}轮{r.lockedAt ? " · 已锁定" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                目标分组
                <select
                  value={v.data?.viewed.groupId || ""}
                  onChange={(e) => {
                    setAssignmentId("");
                    v.select({ groupId: e.target.value });
                  }}
                >
                  {v.data?.groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      第{g.groupNo}组
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              目标学生
              <select value={assignmentId} onChange={(e) => setAssignmentId(e.target.value)}>
                <option value="">请选择原始靶号对应学生</option>
                {v.data?.viewed.assignments
                  .filter((a) => a.lane === detail.lane)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.lane}号靶 · {a.student.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              认领原因
              <textarea
                value={reason}
                maxLength={255}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            {v.data?.rounds.find((r) => r.id === v.data.viewed.roundId)?.lockedAt && (
              <p className="error">来源轮已生成复赛，成绩已锁定。</p>
            )}
            <div className="actions">
              <button onClick={() => setDetail(null)}>关闭</button>
              <button
                className="primary"
                disabled={
                  busy ||
                  !selectedTarget ||
                  !reason.trim() ||
                  Boolean(v.data?.rounds.find((r) => r.id === v.data.viewed.roundId)?.lockedAt) ||
                  detail.status !== "quarantined"
                }
                onClick={() =>
                  run(async () => {
                    if (!selectedTarget) throw new Error("目标学生已变化，请重新选择");
                    await post("/exceptions/" + detail.id + "/claim", {
                      roundId: v.data.viewed.roundId,
                      groupId: v.data.viewed.groupId,
                      assignmentId,
                      reason,
                      expectedRevision: v.data.revision
                    });
                    setDetail(null);
                    await v.refresh();
                    setNotice("原始成绩已认领");
                  })
                }
              >
                确认认领原始成绩
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
