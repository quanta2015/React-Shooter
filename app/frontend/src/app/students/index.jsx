import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useTrainingView } from "@/hooks/useTrainingView";
import { get, post, upload, download } from "@/api/client";
export default function Students() {
  const { isAdmin } = useAuth(),
    v = useTrainingView(),
    [creating, setCreating] = useState(false),
    [students, setStudents] = useState([]),
    [preview, setPreview] = useState(null),
    [previewPage, setPreviewPage] = useState(1),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState(""),
    [studentPage,setStudentPage]=useState(1),
    [trainingPage,setTrainingPage]=useState(1),
    [trainingList,setTrainingList]=useState({rows:[],total:0});
  const { trainingId, setError } = v;
  useEffect(()=>{let alive=true;get('/trainings',{page:trainingPage,pageSize:10}).then(d=>{if(alive)setTrainingList(d);}).catch(e=>setError(e.message));return()=>{alive=false;};},[trainingPage,v.trainings,setError]);
  useEffect(()=>{setStudentPage(1);},[trainingId,search]);
  useEffect(() => {
    let alive = true;setStudents([]);
    if (trainingId)
      get("/trainings/" + trainingId + "/students", { search })
        .then((d) => {
          if (alive) setStudents(d.rows);
        })
        .catch((e) => setError(e.message));
    return () => {
      alive = false;
    };
  }, [trainingId, search, setError]);
  useEffect(() => {
    setPreview(null);
    setPreviewPage(1);
  }, [trainingId]);
  async function run(fn) {
    setBusy(true);
    setError("");
    try {
      await fn();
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
          <span className="eyebrow">STUDENTS / TRAINING</span>
          <h1>学生与训练</h1>
          <p>一份名单，一次训练。每轮成绩独立保存。</p>
        </div>
        {isAdmin && (
          <button className="primary" onClick={() => setCreating(true)}>
            新建训练
          </button>
        )}
      </div>
      {v.error && (
        <p role="alert" className="error">
          {v.error}
        </p>
      )}
      <div className="students-master-detail">
      <section className="panel training-list-panel"><div className="section-heading"><h2>训练列表 <span className="count">{trainingList.total}</span></h2></div>
      <div className="table-scroll"><table aria-label="训练列表"><thead><tr><th>训练名称</th><th>人数</th><th>状态</th></tr></thead><tbody>{trainingList.rows.map(t=><tr key={t.id} className={trainingId===t.id?'training-row-selected':''}><td><button className="training-row-button" aria-pressed={trainingId===t.id} onClick={()=>v.select({trainingId:t.id,roundId:null,groupId:null})}>{t.name}</button></td><td className="numeric">{t.studentCount}</td><td><span className="training-list-state">{t.status==='completed'?'已完成':t.status==='active'?'进行中':'待开始'}</span></td></tr>)}</tbody></table></div>
      {!trainingList.total&&<p className="empty">暂无训练，请先新建训练。</p>}
      <div className="pagination"><button disabled={trainingPage===1} onClick={()=>setTrainingPage(trainingPage-1)}>上一页训练</button><span>{trainingPage} / {Math.max(1,Math.ceil(trainingList.total/10))}</span><button disabled={trainingPage*10>=trainingList.total} onClick={()=>setTrainingPage(trainingPage+1)}>下一页训练</button></div>
      </section>
      {!trainingId && (
        <div className="empty">
          <b>开始你的第一场训练</b>
          <p>新建训练后，上传学校学生名单。</p>
        </div>
      )}
      {trainingId && (
        <section className="panel students-list-panel">
          <div className="section-heading">
            <div>
              <h2>
                {v.data?.training.name || "当前训练"} · 学生名单 <span className="count">{students.length}</span>
              </h2>
              <p className="muted">支持 CSV / XLSX；证件号或学号请使用文本格式。</p>
            </div>
            <input
              aria-label={isAdmin ? "搜索姓名或ID" : "搜索姓名"}
              placeholder={isAdmin ? "搜索姓名 / ID" : "搜索姓名"}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {isAdmin && !v.data?.training.imported && (
            <div className="import-bar">
              <button onClick={() => run(() => download("/imports/template", { format: "xlsx" }))}>
                下载 Excel 模板
              </button>
              <button onClick={() => run(() => download("/imports/template", { format: "csv" }))}>
                下载 CSV 模板
              </button>
              <label className="file-label">
                上传学生名单
                <input
                  aria-label="上传学生名单"
                  type="file"
                  accept=".csv,.xlsx"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files[0];
                    if (!f) return;
                    setPreview(null);
                    run(async () => {
                      const form = new FormData();
                      form.set("file", f);
                      setPreview(
                        await upload("/trainings/" + trainingId + "/imports/preview", form)
                      );
                    });
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          )}
          {preview && preview.trainingId === trainingId && (
            <div className="preview">
              <h3>
                {preview.errors.length
                  ? "名单需要修正"
                  : "预览通过 · " + preview.rows.length + " 名学生"}
              </h3>
              {preview.errors.map((e, i) => (
                <p className="error" key={i}>
                  第{e.row}行 / {e.column}：{e.reason}
                </p>
              ))}
              <div className="table-scroll">
                <table aria-label="导入名单预览">
                  <thead>
                    <tr>
                      {["原文件行", "姓名", "用户ID", "组织", "性别", "年龄", "班级", "年级"].map(
                        (h) => (
                          <th key={h}>{h}</th>
                        )
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.slice((previewPage - 1) * 20, previewPage * 20).map((s, i) => (
                      <tr key={i}>
                        <td>{s.rowNumber}</td>
                        <td>{s.name}</td>
                        <td className="numeric">{s.externalId}</td>
                        <td>{s.organization}</td>
                        <td>{s.gender || "—"}</td>
                        <td>{s.age ?? "—"}</td>
                        <td>{s.className || "—"}</td>
                        <td>{s.grade || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="pagination">
                <button
                  disabled={previewPage === 1}
                  onClick={() => setPreviewPage(previewPage - 1)}
                >
                  上一页名单
                </button>
                <span>
                  第{previewPage}页 / {Math.max(1, Math.ceil(preview.rows.length / 20))}页
                </span>
                <button
                  disabled={previewPage * 20 >= preview.rows.length}
                  onClick={() => setPreviewPage(previewPage + 1)}
                >
                  下一页名单
                </button>
              </div>
              <button
                className="primary"
                disabled={busy || preview.errors.length > 0}
                onClick={() =>
                  run(async () => {
                    await post(
                      "/trainings/" + preview.trainingId + "/imports/" + preview.id + "/commit"
                    );
                    setPreview(null);
                    await v.refresh();
                    await v.loadList();
                    setStudents((await get("/trainings/" + trainingId + "/students")).rows);
                  })
                }
              >
                确认导入
              </button>
            </div>
          )}
          <div className="table-scroll">
            <table aria-label="学生名单">
              <thead>
                <tr>
                  {["姓名", "用户ID", "组织", "性别", "年龄", "班级", "年级"].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {students.slice((studentPage-1)*20,studentPage*20).map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td className="numeric">{s.externalId || s.externalIdMasked}</td>
                    <td>{s.organization}</td>
                    <td>{s.gender || "—"}</td>
                    <td>{s.age ?? "—"}</td>
                    <td>{s.className || "—"}</td>
                    <td>{s.grade || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!students.length&&<p className="empty">{search?'未找到匹配的学生':'该训练暂无学生，请导入名单。'}</p>}
          <div className="pagination"><span>共 {students.length} 人 · 每页 20 人</span><button disabled={studentPage===1} onClick={()=>setStudentPage(studentPage-1)}>上一页学生</button><span>{studentPage} / {Math.max(1,Math.ceil(students.length/20))}</span><button disabled={studentPage*20>=students.length} onClick={()=>setStudentPage(studentPage+1)}>下一页学生</button></div>
        </section>
      )}
      </div>
      {creating && (
        <div className="modal-backdrop">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-title"
            className="dialog"
          >
            <h2 id="create-title">新建训练</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const values = Object.fromEntries(new FormData(e.currentTarget));
                run(async () => {
                  const r = await post("/trainings", values);
                  setTrainingPage(1);
                  await v.loadList();
                  v.select({ trainingId: r.trainingId, roundId: null, groupId: null });
                  setCreating(false);
                  setPreview(null);
                });
              }}
            >
              <label>
                训练名称
                <input name="name" required maxLength={128} />
              </label>
              <label>
                训练模式
                <select name="mode" defaultValue="mixed">
                  <option value="mixed">混合 · 8步枪 + 6手枪</option>
                  <option value="rifle">步枪 · 8人一组</option>
                  <option value="pistol">手枪 · 6人一组</option>
                </select>
              </label>
              <div className="actions">
                <button type="button" onClick={() => setCreating(false)}>
                  取消
                </button>
                <button className="primary" disabled={busy}>
                  创建训练
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
