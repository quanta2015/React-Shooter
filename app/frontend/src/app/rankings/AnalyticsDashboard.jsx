import { useState } from 'react';
import { ClassChart, GradeChart, DistributionChart, CompletionChart, ShotTrendChart } from './ResultCharts';
import { rings } from './format';
function SplitMetric({
  label,
  metric,
  guns
}) {
  return <div className="result-metric" data-metric={metric === 'meanTotalTenths' ? 'mean' : 'max'}><span>{label}</span><div className="result-split-number">{['rifle', 'pistol'].map(g => <div key={g}><small>{g === 'rifle' ? '步枪' : '手枪'}{metric === 'meanTotalTenths' ? ` · ${guns[g].completedCount}人` : ''}</small><b>{rings(guns[g][metric])}<i>环</i></b></div>)}</div></div>;
}
export default function AnalyticsDashboard({
  analytics,
  leaders,
  onSelectGrade,
  onSelectClass,
  onShowRanking
}) {
  const [classPage, setClassPage] = useState(0),
    a = analytics;
  return <>
 <div className="result-overview"><div className="result-charts">
 <GradeChart rows={a.grades} onSelect={onSelectGrade} /><ClassChart rows={a.classes} page={classPage} onPage={setClassPage} onSelect={onSelectClass} />
 <DistributionChart rows={a.distribution} /><CompletionChart rows={a.grades} />
 <details className="result-trend-details"><summary>辅助分析 · 1–10发平均成绩走势</summary><ShotTrendChart rows={a.series} /></details>
 </div><aside className="result-leaders" aria-label="当前范围总分排名"><div className="result-leaders-heading"><h2>{Object.keys(a.filters).length ? '当前范围总分排名' : '全校总分排名'}</h2><p>{a.scope.cohort === 'promoted' ? '复赛参赛学生' : '本轮参赛学生'} · 前10名</p></div>
 {leaders === null ? <div className="chart-empty">排名更新中…</div> : leaders.length ? leaders.slice(0, 10).map(r => <div className="result-leader-row" key={r.id}><span className="result-leader-position">{r.rank}</span><div><strong title={r.student.name}>{r.student.name}</strong><small title={[r.student.organization, r.student.grade, r.student.className].filter(Boolean).join(' / ')}>{[r.student.grade, r.student.className].filter(Boolean).join(' / ') || '未填写年级班级'} · {r.gun === 'rifle' ? '步枪' : '手枪'}</small></div><b>{rings(r.totalTenths)}</b></div>) : <div className="chart-empty">暂无完成10发的学生</div>}
 <div className="result-leaders-footer"><span>整轮名次 · 同分并列</span><button onClick={onShowRanking}>查看完整排名 →</button></div></aside></div>
 </>;
}
export function ResultMetrics({
  analytics
}) {
  const a = analytics,
    s = a.summary;
  return <div className="result-metrics">
 <div className="result-metric" data-metric="participants"><span>{a.scope.grouped ? '参赛人数' : '已导入学生'}</span><b className="result-big-number">{a.scope.grouped ? s.participantCount : s.importedCount ?? 0}<i>人</i></b><small>{a.scope.grouped ? `步枪 ${a.guns.rifle.participantCount}人 · 手枪 ${a.guns.pistol.participantCount}人` : '尚未生成分组'}</small></div>
 <div className="result-metric" data-metric="completed"><span>已完成</span><b className="result-big-number">{s.completedCount}<i>人</i></b><small>完成率 {s.completionRate === null ? '—' : s.completionRate.toFixed(1) + '%'}</small></div>
 <SplitMetric label="平均总环数" metric="meanTotalTenths" guns={a.guns} /><SplitMetric label="最高总环数" metric="maxTotalTenths" guns={a.guns} />
 </div>;
}
