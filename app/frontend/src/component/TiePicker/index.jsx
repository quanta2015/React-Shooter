export default function TiePicker({ candidates, required, value, onChange }) {
  return (
    <div className="tie-picker">
      <p className="notice">
        同分边界：需从 {candidates.length} 人中选择 {required} 人
      </p>
      <span className="muted">
        已选择 {value.length} / {required} 人
      </span>
      <div className="tie-list">
        {candidates.map((c) => (
          <label className="tie-row" key={c.id}>
            <input
              type="checkbox"
              aria-label={"晋级 " + c.student.name}
              checked={value.includes(c.id)}
              disabled={!value.includes(c.id) && value.length >= required}
              onChange={(e) =>
                onChange(e.target.checked ? [...value, c.id] : value.filter((id) => id !== c.id))
              }
            />
            <span>
              {c.student.name}
              <small>
                {c.gun === "rifle" ? "步枪" : "手枪"} · {(c.totalTenths / 10).toFixed(1)}环
              </small>
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
