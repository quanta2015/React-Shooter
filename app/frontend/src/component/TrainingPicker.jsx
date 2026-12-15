export default function TrainingPicker({ view, compact = false, showStudentCount = true }) {
  return (
    <div className={compact ? "training-strip training-picker-compact" : "training-strip"}>
      <label>
        当前训练
        <select
          aria-label="选择训练"
          value={view.trainingId || ""}
          onChange={(e) =>
            view.select({ trainingId: e.target.value, roundId: null, groupId: null })
          }
        >
          {!view.trainings.length && <option>暂无训练</option>}
          {view.trainings.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}{showStudentCount ? ` · ${t.studentCount}人` : ''}
            </option>
          ))}
        </select>
      </label>
      {!compact && <span className="muted">先导入名单，再核对靶位并开始接收。</span>}
    </div>
  );
}
