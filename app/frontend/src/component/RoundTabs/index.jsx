export default function RoundTabs({ rounds, selectedRoundId, onSelect, showIndex = true }) {
  return (
    <div className="round-tabs" aria-label="比赛轮次">
      {rounds.map((r) => (
        <button
          className={r.id === selectedRoundId ? "selected" : ""}
          key={r.id}
          onClick={() => onSelect(r.id)}
        >
          {showIndex && <span className="round-index">{String(r.roundNo).padStart(2, "0")}</span>}
          <div>
            <b>
              第{r.roundNo}轮 · {r.roundNo === 1 ? "全体学生" : "晋级复赛"}
            </b>
            <small>
              {r.status === "completed" ? "已完成" : r.status === "active" ? "进行中" : "待开始"}
              {r.lockedAt ? " · 来源成绩已锁定" : ""}
            </small>
          </div>
        </button>
      ))}
    </div>
  );
}
