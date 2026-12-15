export default function ShotDetails({ assignment, shots = [] }) {
  if (!assignment) return <div className="empty panel">选择已分配的靶位，查看逐发成绩。</div>;
  return (
    <section className="shot-details">
      <div>
        <h2>
          {String(assignment.lane).padStart(2, "0")} 号靶 · {assignment.student.name}
        </h2>
        <p className="muted">
          {assignment.gun === "rifle" ? "步枪" : "手枪"} / {shots.length} 发已记录
        </p>
        <svg viewBox="-80 -80 160 160" role="img" aria-label="弹着点分布">
          <g fill="none" stroke="#d7e1ce">
            {[15, 30, 45, 60, 75].map((r) => (
              <circle key={r} r={r} />
            ))}
            <path d="M-80 0H80M0-80V80" />
          </g>
          {shots.map((s) =>
            s.x !== null && s.y !== null ? (
              <g key={s.id}>
                <circle cx={s.x} cy={-s.y} r="3" fill="#306343" />
                <text x={s.x + 4} y={-s.y - 4} fontSize="7" fill="#23452e">
                  {s.shotNo}
                </text>
              </g>
            ) : null
          )}
        </svg>
      </div>
      <div className="shot-list">
        {Array.from({ length: 10 }, (_, i) => {
          const s = shots.find((s) => s.shotNo === i + 1);
          return (
            <div key={i} className="shot-cell">
              <span>第 {i + 1} 发</span>
              <b className={s ? "shot-score" : "pending-score"}>{s ? (s.scoreTenths / 10).toFixed(1) : "—"}</b>
              {s ? (
                <>
                  <small>
                    X {s.x ?? "—"} / Y {s.y ?? "—"}
                  </small>
                  <small>{s.projectName || "射击成绩"}</small>
                  <time>{s.shootingAt} UTC</time>
                </>
              ) : (
                <small>等待成绩</small>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
