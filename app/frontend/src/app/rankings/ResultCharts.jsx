import { useState } from 'react';
import { rings } from './format';
const guns = ['rifle', 'pistol'],
  names = {
    rifle: '步枪',
    pistol: '手枪'
  };
const rate = value => value === null ? '—' : value.toFixed(1) + '%';
function Legend() {
  return <div className="result-legend"><span>步枪</span><span>手枪</span></div>;
}
function DataTable({
  label,
  headers,
  rows
}) {
  return <details className="chart-data"><summary>查看数据表</summary><div className="results-table-scroll"><table aria-label={label}><thead><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{v}</td>)}</tr>)}</tbody></table></div></details>;
}
function Card({
  title,
  subtitle,
  children,
  table,
  legend = true
}) {
  return <section className="result-chart" role="region" aria-label={title}><header className="result-chart-heading"><div><h2>{title}</h2><p>{subtitle}</p></div>{legend && <Legend />}</header>{children}{table}</section>;
}
function Empty() {
  return <div className="chart-empty">暂无已完成10发的成绩</div>;
}
function Bars({
  rows,
  max,
  value,
  format,
  onSelect,
  unit
}) {
  const [active, setActive] = useState(null),
    width = Math.max(440, rows.length * 78),
    left = 36,
    height = 220,
    plotHeight = 160,
    step = (width - left - 12) / Math.max(rows.length, 1);
  return <><div className="result-plot-scroll"><svg viewBox={`0 0 ${width} ${height}`} style={{
        minWidth: Math.min(width, Math.max(440, rows.length * 60))
      }} role="img" aria-label={unit === '人' ? '成绩区间人数分布' : '年级平均成绩图'}>
 {[0, 1, 2, 3, 4].map(i => {
          const n = max * i / 4,
            y = 20 + plotHeight - i * plotHeight / 4;
          return <g key={i}><line x1={left} x2={width - 12} y1={y} y2={y} className="chart-grid" /><text x={left - 8} y={y + 4} textAnchor="end">{Number(n.toFixed(1))}</text></g>;
        })}
 {rows.map((r, i) => {
          const x = left + step * (i + .5),
            label = r.label;
          return <g key={r.key}>
 {guns.map((g, j) => {
              const v = value(r, g);
              if (v === null) return null;
              const w = Math.min(21, step * .24),
                h = v / max * plotHeight,
                text = `${label} · ${names[g]}：${format(v)}${unit}${r.guns ? '，完成' + r.guns[g].completedCount + '人' : r[g].percent === null ? '' : '，占' + r[g].percent.toFixed(1) + '%'}`;
              const select = () => {
                setActive(text);
                onSelect?.(r);
              };
              return <g key={g} tabIndex={0} role="button" aria-label={text} onFocus={() => setActive(text)} onMouseEnter={() => setActive(text)} onClick={select} onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  select();
                }
              }} className={'chart-mark ' + g}>
 <title>{text}</title><rect x={x + (j ? 3 : -w - 3)} y={20 + plotHeight - h} width={w} height={Math.max(h, .6)} rx="2" /><rect className="chart-hit" x={x + (j ? 1 : -w - 5)} y="16" width={w + 4} height={plotHeight + 9} /></g>;
            })}
 <text x={x} y={height - 15} textAnchor="middle"><title>{label}</title>{label.length > 13 ? label.slice(0, 12) + '…' : label}</text></g>;
        })}
 </svg></div><output className="chart-value-hint" aria-live="polite">{active || '点击或聚焦图形查看数值'}</output></>;
}
export function GradeChart({
  rows,
  onSelect
}) {
  const has = rows.some(r => guns.some(g => r.guns[g].completedCount));
  return <Card title="全年级成绩对比" subtitle="完成10发学生的平均总环数 · 点击年级筛选" table={<DataTable label="年级成绩数据" headers={['年级', '步枪均分 / 人数', '手枪均分 / 人数']} rows={rows.map(r => [r.label, ...guns.map(g => `${rings(r.guns[g].meanTotalTenths)} / ${r.guns[g].completedCount}人`)])} />}>{has ? <Bars rows={rows} max={109} value={(r, g) => r.guns[g].meanTotalTenths === null ? null : r.guns[g].meanTotalTenths / 10} format={n => n.toFixed(1)} unit="环" onSelect={onSelect} /> : <Empty />}</Card>;
}
export function ClassChart({
  rows,
  page,
  onPage,
  onSelect
}) {
  const pages = Math.max(1, Math.ceil(rows.length / 6)),
    current = Math.min(page, pages - 1),
    visible = rows.slice(current * 6, current * 6 + 6);
  return <Card title="每个班级的表现" subtitle="每页6个班级 · 点击班级查看该班情况" table={<DataTable label="本页班级成绩数据" headers={['班级', '步枪均分 / 人数', '手枪均分 / 人数']} rows={visible.map(r => [r.label, ...guns.map(g => `${rings(r.guns[g].meanTotalTenths)} / ${r.guns[g].completedCount}人`)])} />}>
 <div className="class-comparison">{visible.map(r => <button className="class-comparison-row" key={r.key} onClick={() => onSelect(r)} aria-label={`查看${r.label}`}>
 <span className="class-comparison-name" title={r.label}>{r.label}<small>完成 {r.completedCount} / {r.participantCount}人</small></span>
 <span className="class-comparison-bars">{guns.map(g => <span className="class-bar-track" key={g}><span className={g} style={{
              width: (r.guns[g].meanTotalTenths ?? 0) / 1090 * 100 + '%'
            }} /></span>)}</span>
 <span className="class-comparison-values">{guns.map(g => <span key={g} className={g}>{rings(r.guns[g].meanTotalTenths)}</span>)}</span></button>)}</div>
 {!rows.length && <div className="chart-empty">当前范围暂无班级</div>}
 <div className="result-pagination"><span>共 {rows.length} 个班级 · 第 {current + 1} / {pages} 页</span><div><button disabled={!current} onClick={() => onPage(current - 1)}>上一页</button><button disabled={current >= pages - 1} onClick={() => onPage(current + 1)}>下一页</button></div></div>
 </Card>;
}
export function DistributionChart({
  rows
}) {
  const has = rows.some(r => r.rifle.count + r.pistol.count),
    max = Math.max(4, Math.ceil(Math.max(...rows.flatMap(r => guns.map(g => r[g].count))) / 4) * 4);
  return <Card title="总成绩分布" subtitle="10发总环数区间 · 不作为及格或优秀标准" table={<DataTable label="成绩分布数据" headers={['区间（环）', '步枪人数 / 占比', '手枪人数 / 占比']} rows={rows.map(r => [r.label, ...guns.map(g => `${r[g].count}人 / ${rate(r[g].percent)}`)])} />}>{has ? <Bars rows={rows} max={max} value={(r, g) => r[g].percent === null ? null : r[g].count} format={n => String(n)} unit="人" /> : <Empty />}</Card>;
}
export function CompletionChart({
  rows
}) {
  return <Card title="各年级完成情况" subtitle="本轮参赛学生 · 已完成 / 进行中 / 未开始" legend={false} table={<DataTable label="年级完成情况数据" headers={['年级', '已完成', '进行中', '未开始', '完成率']} rows={rows.map(r => [r.label, r.completedCount, r.startedCount, r.waitingCount, rate(r.completionRate)])} />}>
 <div className="completion-legend"><span>已完成</span><span>进行中</span><span>未开始</span></div>
 <div className="completion-rows">{rows.map(r => <div className="completion-row" key={r.key}><span title={r.label}>{r.label}</span><div className="completion-stack" tabIndex={0} aria-label={`${r.label}：已完成${r.completedCount}人，进行中${r.startedCount}人，未开始${r.waitingCount}人，完成率${rate(r.completionRate)}`} title={`已完成${r.completedCount} / 进行中${r.startedCount} / 未开始${r.waitingCount}`}>
 {['completedCount', 'startedCount', 'waitingCount'].map(k => <span key={k} className={k} style={{
            width: r.participantCount ? r[k] / r.participantCount * 100 + '%' : 0
          }} />)}</div><small>{r.completedCount}/{r.participantCount}<b>{rate(r.completionRate)}</b></small></div>)}</div>
 {!rows.length && <div className="chart-empty">当前范围暂无参赛学生</div>}</Card>;
}
export function ShotTrendChart({
  rows
}) {
  const [active, setActive] = useState(null),
    has = rows.some(r => r.rifle.count + r.pistol.count),
    height = 190,
    top = 15,
    plotHeight = 135,
    left = 35,
    step = 66;
  return <Card title="逐发平均成绩走势" subtitle="只统计完成全部10发的固定样本" table={<DataTable label="逐发平均成绩数据" headers={['发次', '步枪均分 / 样本', '手枪均分 / 样本']} rows={rows.map(r => ['第' + r.shotNo + '发', ...guns.map(g => `${rings(r[g].meanTenths)} / ${r[g].count}人`)])} />}>
 {has ? <><div className="result-plot-scroll"><svg viewBox="0 0 680 190" role="img" aria-label="逐发均分折线图">{[0, 5, 10.9].map(n => <g key={n}><line className="chart-grid" x1={left} x2="655" y1={top + plotHeight - n / 10.9 * plotHeight} y2={top + plotHeight - n / 10.9 * plotHeight} /><text x="25" y={top + plotHeight - n / 10.9 * plotHeight + 4} textAnchor="end">{n}</text></g>)}
 {guns.map(g => {
            const sample = rows.filter(r => r[g].meanTenths !== null);
            return <g key={g} className={g}><polyline className="trend-line" points={sample.map(r => `${left + (r.shotNo - 1) * step},${top + plotHeight - r[g].meanTenths / 109 * plotHeight}`).join(' ')} />{sample.map(r => {
                const text = `第${r.shotNo}发 · ${names[g]} ${rings(r[g].meanTenths)}环 · ${r[g].count}人`;
                return <circle key={r.shotNo} cx={left + (r.shotNo - 1) * step} cy={top + plotHeight - r[g].meanTenths / 109 * plotHeight} r="5" tabIndex={0} role="button" aria-label={text} onFocus={() => setActive(text)} onMouseEnter={() => setActive(text)} onClick={() => setActive(text)} onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') setActive(text);
                }}><title>{text}</title></circle>;
              })}</g>;
          })}
 {rows.map(r => <text key={r.shotNo} x={left + (r.shotNo - 1) * step} y={height - 15} textAnchor="middle">{r.shotNo}发</text>)}</svg></div><output className="chart-value-hint" aria-live="polite">{active || '点击或聚焦圆点查看均分与样本数'}</output></> : <Empty />}
 </Card>;
}
