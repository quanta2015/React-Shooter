import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useTrainingView } from "@/hooks/useTrainingView";
import { get, post } from "@/api/client";
import TrainingList from "@/component/TrainingList";
import RoundTabs from "@/component/RoundTabs";
import GroupTable from "@/component/GroupTable";
import {useRoundRanking} from '@/hooks/useRoundRanking';
import PromotionDrawer from './PromotionDrawer';
export default function Training() {
  const v = useTrainingView(),
    { isAdmin } = useAuth(),
    navigate = useNavigate(),
    [assignments, setAssignments] = useState([]),
    [mode, setMode] = useState("mixed"),
    [swap, setSwap] = useState(null),
    [busy, setBusy] = useState(false),
    [exporting, setExporting] = useState(false),
    [promotionScope,setPromotionScope] = useState(null);
  const { trainingId, setError } = v;
  const data = v.data?.training.id === trainingId && v.data?.viewed.roundId === v.roundId ? v.data : null,
    round = data?.rounds.find((r) => r.id === data.viewed.roundId),
    canEdit = isAdmin && round?.roundNo === 1 && !round.startedAt;
  const results=useRoundRanking({trainingId,roundId:round?.id,revision:round?.revision,enabled:isAdmin});
  const childRound=data?.rounds.find(r=>r.sourceRoundId===round?.id);
  const scope=JSON.stringify([trainingId,round?.id,round?.revision,childRound?.id]);
  const exportScope = JSON.stringify([trainingId, round?.id, round?.revision]);
  const exportScopeRef = useRef(exportScope);
  const exportControllerRef = useRef(null);
  exportScopeRef.current = exportScope;
  useEffect(() => {
    exportScopeRef.current = exportScope;
    setExporting(false);
    return () => {
      exportScopeRef.current = null;
      exportControllerRef.current?.abort();
      exportControllerRef.current = null;
    };
  }, [exportScope]);
  useEffect(()=>setPromotionScope(null),[scope]);
  useEffect(() => {
    let alive = true;
    if (data) {
      setMode(round?.mode || "mixed");
      Promise.all(
        data.groups.map((g) =>
          get("/trainings/" + trainingId + "/snapshot", {
            roundId: data.viewed.roundId,
            groupId: g.id
          })
        )
      )
        .then((all) => {
          if (alive)
            setAssignments(
              all.flatMap((d) =>
                d.viewed.assignments.map((p) => ({ ...p, groupId: d.viewed.groupId }))
              )
            );
        })
        .catch((e) => setError(e.message));
    }
    return () => {
      alive = false;
    };
  }, [data, trainingId, setError, round?.mode]);
  useEffect(()=>{setSwap(null);},[trainingId,v.roundId]);
  async function run(fn, resetGroup = false) {
    setBusy(true);
    setError("");
    try {
      await fn();
      if(resetGroup && v.groupId) v.select({groupId:null});
      else await v.refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function exportRoster() {
    if (!data || !round || !data.groups.length) return;
    const capturedScope = exportScope;
    const controller = new AbortController();
    exportControllerRef.current?.abort();
    exportControllerRef.current = controller;
    setExporting(true); setError('');
    try {
      const roster = await get('/rounds/' + round.id + '/rankings', {}, { signal: controller.signal });
      if (exportScopeRef.current !== capturedScope) return;
      if (roster.revision !== round.revision) {
        setError('分组已变化，请核对后重新导出');
        await v.refresh();
        return;
      }
      const { createRosterPdf, rosterFilename } = await import('./rosterPdf');
      if (exportScopeRef.current !== capturedScope) return;
      const pdf = await createRosterPdf({ trainingName: data.training.name, roundNo: round.roundNo, assignments: [...roster.rows, ...roster.incomplete], signal: controller.signal });
      if (exportScopeRef.current !== capturedScope) return;
      const confirmed = await get('/rounds/' + round.id + '/rankings', {}, { signal: controller.signal });
      if (exportScopeRef.current !== capturedScope) return;
      if (confirmed.revision !== roster.revision) {
        setError('分组已变化，请核对后重新导出');
        await v.refresh();
        return;
      }
      if (exportScopeRef.current === capturedScope) pdf.save(rosterFilename(data.training.name, round.roundNo));
    } catch (e) {
      if (e.name !== 'AbortError' && exportScopeRef.current === capturedScope) setError(e.message);
    } finally {
      if (exportControllerRef.current === controller) {
        exportControllerRef.current = null;
        setExporting(false);
      }
    }
  }
  return (
    <div className="training-overview">
      <div className="page-heading">
        <div>
          <span className="eyebrow">ROUNDS / GROUPS</span>
          <h1>轮次与分组</h1>
        </div>

      </div>
      {v.error && (
        <p role="alert" className="error">
          {v.error}
        </p>
      )}
      <div className="students-master-detail grouping-master-detail">
      <TrainingList view={v}/>
      <section className="grouping-detail">
      {data ? (
        <>
          <div className="grouping-detail-heading"><h2>{data.training.name}</h2><span>{round?.roundNo===1?'第一轮分组':'晋级复赛分组'}</span><button disabled={exporting || busy || !data.groups.length} onClick={exportRoster}>{exporting ? '正在生成 PDF…' : '导出名单 PDF'}</button></div>
          <RoundTabs
            rounds={data.rounds}
            selectedRoundId={data.viewed.roundId}
            onSelect={(id) => v.select({ roundId: id, groupId: null })}
          />
          <div className="toolbar">
            <span className="muted">
              {round?.startedAt
                ? "本轮已开始，分组已锁定。"
                : round?.roundNo===1 ? "第一轮按导入顺序分组，每人本轮只打一种枪。" : "复赛沿用原枪种，成绩独立计算。"}
            </span>
            {canEdit && (
              <div className="actions">
                <select
                  aria-label="分组模式"
                  value={mode}
                  onChange={(e) => setMode(e.target.value)}
                >
                  <option value="mixed">混合模式</option>
                  <option value="rifle">仅步枪</option>
                  <option value="pistol">仅手枪</option>
                </select>
                <button
                  className="primary"
                  disabled={busy || !data.training.imported}
                  onClick={() =>
                    run(() =>
                      post("/rounds/" + round.id + "/regroup", {
                        mode,
                        expectedRevision: round.revision
                      }), true
                    )
                  }
                >
                  {data.groups.length ? "重新分组" : "生成第一轮分组"}
                </button>
              </div>
            )}
            {isAdmin && round && (childRound ? <button onClick={()=>v.select({roundId:childRound.id,groupId:null})}>查看第{childRound.roundNo}轮</button> :
              <button className="primary" disabled={!results.ranking || results.loading || results.ranking.revision !== round.revision || Boolean(results.error)} onClick={()=>setPromotionScope(scope)}>选出下一轮参赛学生</button>)}
          </div>
          {isAdmin && results.error && <p className="error" role="alert">{results.error}<button onClick={results.retry}>重试</button></p>}
          {promotionScope===scope && results.ranking && <PromotionDrawer key={scope} source={{trainingId,roundId:round.id,roundNo:round.roundNo,revision:round.revision}} ranking={results.ranking} locked={Boolean(round.lockedAt)} onClose={()=>setPromotionScope(null)} onCreated={async id=>{setPromotionScope(null);v.select({roundId:id,groupId:null});}}/>}
          {swap && (
            <p className="notice">
              已选择一名学生，请选择另一名学生交换靶位。
              <button onClick={() => setSwap(null)}>取消交换</button>
            </p>
          )}
          <div className="grouping-tabs" role="tablist" aria-label="选择分组">{data.groups.map(g=><button key={g.id} id={'group-tab-'+g.id} role="tab" aria-selected={data.viewed.groupId===g.id} aria-controls="grouping-panel" onClick={()=>v.select({groupId:g.id})}>第 {g.groupNo} 组 · {assignments.filter(p=>p.groupId===g.id).length} 人<span>{({waiting:'待开始',running:'接收中',paused:'已暂停',completed:'已完成'})[g.status]}</span></button>)}</div>
          <div role="tabpanel" id="grouping-panel" aria-labelledby={data.viewed.groupId?'group-tab-'+data.viewed.groupId:undefined}>
          {!data.groups.length&&<div className="empty grouping-empty"><b>尚未生成分组</b><p>{data.training.imported?'选择训练模式，生成第一轮分组。':'请先在学生与训练页面导入名单。'}</p></div>}
          <GroupTable
            groups={data.groups.filter(g=>g.id===data.viewed.groupId)}
            assignments={assignments}
            readonly={!canEdit}
            selectedAssignmentId={swap}
            busy={busy}
            onViewGroup={(id) =>
              navigate("/live?trainingId=" + trainingId + "&roundId=" + round.id + "&groupId=" + id)
            }
            onSwap={(id) => {
              if (!swap) setSwap(id);
              else
                run(async () => {
                  await post("/rounds/" + round.id + "/swap", {
                    leftAssignmentId: swap,
                    rightAssignmentId: id,
                    expectedRevision: round.revision
                  });
                  setSwap(null);
                });
            }}
          />
          </div>
        </>
      ) : <div className="empty">{trainingId?'正在读取训练…':'请选择左侧训练'}</div>}
      </section>
      </div>
    </div>
  );
}
