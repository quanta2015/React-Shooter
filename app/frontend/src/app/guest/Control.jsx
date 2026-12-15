import { useEffect, useRef, useState } from "react";
import {
  DesktopOutlined, DownOutlined, LogoutOutlined, PauseOutlined, CaretRightFilled,
  StepForwardFilled, SwapOutlined, CheckOutlined, CloseOutlined
} from "@ant-design/icons";
import { useGuestChannel } from "@/hooks/useGuestChannel";
import { put, post } from "@/api/client";
import { useAuth } from "@/hooks/useAuth";
import "./control.less";

const states = { waiting: "待开始", running: "接收中", paused: "已暂停", completed: "已完成" };
const actions = { start: "开始接收成绩", pause: "暂停接收", resume: "恢复接收" };
const pageSize = 50;

function MobilePicker({ label, items, value, disabled, onSelect, children, className }) {
  const sheet = useRef(null);
  function close() { sheet.current.close(); }
  return (
    <>
      <button className={className} aria-label={label} aria-haspopup="dialog"
        disabled={disabled || !items.length} onClick={() => {
          sheet.current.showModal();
          sheet.current.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
        }}>{children}</button>
      <dialog ref={sheet} className="control-dialog control-choice-sheet" aria-label={label}
        onClick={event => {
          if (event.target === event.currentTarget) {
            const r = event.currentTarget.getBoundingClientRect();
            if (event.clientY < r.top || event.clientY > r.bottom || event.clientX < r.left || event.clientX > r.right) close();
          }
        }}>
        <header><h2>{label}</h2><button aria-label="关闭选择" onClick={close}><CloseOutlined /></button></header>
        <div className="control-choice-list">
          {items.map(item => <button key={item.id} aria-pressed={item.id === value}
            disabled={disabled} onClick={() => {
              close();
              if (item.id !== value) onSelect(item.id);
            }}>
            <span>{item.label}</span>{item.id === value && <CheckOutlined aria-hidden="true" />}
          </button>)}
        </div>
      </dialog>
    </>
  );
}

function NumberPicker({ label, unit, items, value, disabled, onSelect }) {
  const current = items.find(item => item.id === value);
  return (
    <MobilePicker className="control-picker" label={label} value={value} disabled={disabled}
      onSelect={onSelect} items={items.map(item => ({ ...item, label: `第 ${item.number} ${unit}` }))}>
      <span aria-hidden="true">{label}<DownOutlined aria-hidden="true" /></span>
      <b aria-hidden="true">{current ? String(current.number).padStart(2, "0") : "未选"}</b>
    </MobilePicker>
  );
}

function CompletionDial({ completed, participants }) {
  const ratio = participants ? completed / participants : 0;
  return (
    <div className="control-dial" role="progressbar" aria-label="完成人数"
      aria-valuenow={completed} aria-valuemin={0} aria-valuemax={participants || 1}
      aria-valuetext={completed + " / " + participants}>
      <svg viewBox="0 0 240 240" fill="none" aria-hidden="true">
        <circle cx="120" cy="120" r="101" stroke="#e2e3d8" strokeWidth="8" />
        <circle cx="120" cy="120" r="101" pathLength="100" stroke="currentColor" strokeWidth="8"
          strokeLinecap="round" strokeDasharray="100" strokeDashoffset={100 * (1 - ratio)}
          transform="rotate(-90 120 120)" />
        <circle cx="120" cy="120" r="85" pathLength="360" stroke="#b5bbae" strokeWidth="5"
          strokeDasharray="1 5" transform="rotate(-90 120 120)" />
        <circle cx="120" cy="19" r="4" fill="currentColor" />
      </svg>
      <div aria-hidden="true">
        <div className="dial-count"><b>{completed}</b><span>/</span>{participants}</div>
        完成人数
      </div>
    </div>
  );
}

function Confirmation({ action, training, round, group, busy, error, onClose, onConfirm }) {
  const ref = useRef(null);
  const [cleared, setCleared] = useState(false);
  const start = action === "start";
  useEffect(() => {
    const sheet = ref.current;
    sheet.showModal();
    return () => sheet.close();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby="control-dialog-title" className="control-dialog"
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
      <h2 id="control-dialog-title">{start ? actions.start : "切换到下一组"}</h2>
      <div className="control-target">
        <strong>{training?.name}</strong>
        第{round?.roundNo}轮 · 第{group?.groupNo}组
      </div>
      <label className="control-check">
        <input type="checkbox" disabled={busy} checked={cleared}
          onChange={event => setCleared(event.target.checked)} />
        已完成清零，并核对学生与靶位
      </label>
      {error && <p className="control-error" role="alert">{error}</p>}
      <footer>
        <button disabled={busy} onClick={onClose}>返回检查</button>
        <button className="control-primary" disabled={!cleared || busy || Boolean(error)}
          onClick={onConfirm}>确认{start ? "开始" : "切换"}</button>
      </footer>
    </dialog>
  );
}

export default function Control() {
  const [page, setPage] = useState(1);
  const { data, error, refresh } = useGuestChannel(`/guest/control?page=${page}&pageSize=${pageSize}`);
  const { logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [dialog, setDialog] = useState(null);
  const selection = data?.selection;
  const group = data?.selectedGroup;

  useEffect(() => {
    if (dialog && (dialog.selectionRevision !== selection?.revision || dialog.expectedRevision !== group?.revision)) {
      setDialog(null);
      setMessage("目标或成绩状态已更新，请重新核对");
    }
  }, [dialog, selection?.revision, group?.revision]);

  async function run(fn) {
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setMessage(e.message);
    } finally {
      await refresh();
      setBusy(false);
    }
  }

  function select(values) {
    const { trainingId, roundId, groupId, revision } = selection;
    return run(() => put("/guest/control/selection", {
      trainingId, roundId, groupId, expectedRevision: revision, ...values
    }));
  }

  function command(action) {
    const input = {
      groupId: selection.groupId, selectionRevision: selection.revision, expectedRevision: group.revision
    };
    if (action === "start" || action === "next") {
      setMessage("");
      setDialog({ ...input, action });
    } else {
      run(() => post("/guest/control/actions/" + action, input));
    }
  }

  function confirm() {
    run(async () => {
      await post("/guest/control/actions/" + dialog.action, { ...dialog, cleared: true });
      setDialog(null);
    });
  }

  const header = (
    <header className="control-header">
      <h1><DesktopOutlined aria-hidden="true" />大屏控制</h1>
      <button onClick={logout} aria-label="退出"><LogoutOutlined aria-hidden="true" />退出</button>
    </header>
  );
  if (!data) return <main className="guest-control">{header}<p role="status">{error || "正在加载…"}</p></main>;

  const { trainings, rounds, groups, actualReception: actual, locked, mqtt } = data;
  const training = data.selectedTraining || trainings.rows.find(t => t.id === selection.trainingId);
  const round = rounds.find(r => r.id === selection.roundId);
  const same = actual && actual.groupId === selection.groupId;
  const unavailable = busy || Boolean(error);
  const next = groups.find(item => item.groupNo === group?.groupNo + 1);
  const earlierPending = groups.some(item => item.groupNo < group?.groupNo && item.status !== "completed");
  const action = same && group?.status === "running" ? "pause"
    : same && group?.status === "paused" ? "resume" : "start";
  const canAct = {
    start: mqtt.ready && group?.status === "waiting" && !actual && data.participants > 0 && !earlierPending,
    pause: true,
    resume: mqtt.ready
  };
  const canAdvance = mqtt.ready && !actual && group?.status === "completed" && next;
  const warning = error || message || (data.invalidSelection && "组别已更新，请重新选择")
    || (!mqtt.ready && "MQTT 未就绪") || (locked && "轮次已锁定")
    || (!actual && earlierPending && group?.status === "waiting" && "前面的组尚未完成");

  return (
    <main className="guest-control" lang="zh-CN">
      {header}
      <section className="control-summary" aria-label="大屏展示">
        <MobilePicker className="control-training" label="选择训练" value={training?.id}
          disabled={unavailable || !trainings.total}
          items={[
            ...(training && !trainings.rows.some(t => t.id === training.id) ? [training] : []),
            ...trainings.rows
          ].map(t => ({ id: t.id, label: t.name }))}
          onSelect={trainingId => select({ trainingId, roundId: null, groupId: null })}>
          <strong>{training?.name || (trainings.rows.length ? "选择训练" : "暂无训练")}</strong>
          <DownOutlined aria-hidden="true" />
        </MobilePicker>
        {trainings.total > pageSize && (
          <div className="control-pages">
            <button disabled={page === 1 || busy} onClick={() => setPage(p => p - 1)}>上一页训练</button>
            <button disabled={page * pageSize >= trainings.total || busy} onClick={() => setPage(p => p + 1)}>下一页训练</button>
          </div>
        )}
        <div className="control-pickers">
          <NumberPicker label="轮次" unit="轮" value={selection.roundId} disabled={unavailable}
            items={rounds.map(r => ({ id: r.id, number: r.roundNo }))}
            onSelect={roundId => select({ roundId, groupId: null })} />
          <NumberPicker label="组别" unit="组" value={selection.groupId} disabled={unavailable}
            items={groups.map(g => ({ id: g.id, number: g.groupNo }))}
            onSelect={groupId => select({ groupId })} />
        </div>
      </section>

      <section className="reception-controls" aria-label="成绩接收">
        <div className="control-heading">
          <h2>成绩接收</h2>
          <span role="status" className="control-state" data-state={group?.status}>
            {states[group?.status] || "尚未分组"}
          </span>
        </div>
        <CompletionDial completed={data.completed} participants={data.participants} />
        {actual && !same && (
          <div className="control-actual" role="status">
            <SwapOutlined aria-hidden="true" />
            <div>实际接收 · {states[actual.state]}<br />{actual.trainingName} · 第{actual.roundNo}轮 · 第{actual.groupNo}组</div>
          </div>
        )}
        {warning && !dialog && <p className="control-error" role="alert">{warning}</p>}
        <div className="control-actions">
          <button className="control-primary" disabled={unavailable || locked || !canAct[action]}
            onClick={() => command(action)}>
            {action === "pause" ? <PauseOutlined aria-hidden="true" /> : <CaretRightFilled aria-hidden="true" />}{actions[action]}
          </button>
          <button className={canAdvance ? "control-primary" : undefined}
            disabled={unavailable || locked || !canAdvance} onClick={() => command("next")}>
            <StepForwardFilled aria-hidden="true" />下一组
          </button>
        </div>
      </section>
      {dialog && <Confirmation action={dialog.action} training={training} round={round}
        group={dialog.action === "next" ? next : group} busy={busy} error={error || message}
        onClose={() => setDialog(null)} onConfirm={confirm} />}
    </main>
  );
}
