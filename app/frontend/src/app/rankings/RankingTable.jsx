import { rings } from './format';
function Pager({
  total,
  page,
  onPage,
  label
}) {
  const pages = Math.max(1, Math.ceil(total / 20)),
    current = Math.min(page, pages - 1);
  return <div className="result-pagination"><span>共 {total}人 · 第 {current + 1} / {pages}页 · 每页20人</span><div><button aria-label={label + '上一页'} disabled={!current} onClick={() => onPage(current - 1)}>上一页</button><button aria-label={label + '下一页'} disabled={current >= pages - 1} onClick={() => onPage(current + 1)}>下一页</button></div></div>;
}
export default function RankingTable({
  rows,
  incomplete,
  groups,
  groupId,
  onGroupChange,
  page,
  onPage,
  incompletePage,
  onIncompletePage,
  isAdmin,
  filters,
  options,
  onFilterChange,
  onResetFilters,
  updating
}) {
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / 20) - 1)),
    pending = Math.min(incompletePage, Math.max(0, Math.ceil(incomplete.length / 20) - 1));
  return <section className="result-ranking-panel"><div className="result-ranking-heading"><div><h2>完整成绩排名</h2><p>名次为整轮总分名次，筛选后保留原名次，同分并列。</p></div><button className="result-text-button" onClick={onResetFilters}>清除筛选</button></div>
 <div className="results-table-scroll"><table aria-label="完整成绩排名"><thead><tr>
 <th scope="col">整轮名次</th>
 <th scope="col"><span>学生姓名</span><input aria-label="姓名模糊查找" placeholder="输入部分姓名" value={filters.name || ''} onChange={e => onFilterChange('name', e.target.value)} /></th>
 <th scope="col"><span>{isAdmin ? '学号 / ID' : '标识（脱敏）'}</span><input aria-label="学号模糊查找" placeholder={isAdmin ? '输入部分学号' : '查找可见学号'} value={filters.externalId || ''} onChange={e => onFilterChange('externalId', e.target.value)} /></th>
 <th scope="col"><span>性别</span><select aria-label="性别" value={filters.gender || ''} onChange={e => onFilterChange('gender', e.target.value)}><option value="">全部性别</option><option>男</option><option>女</option><option value="unknown">未填写</option></select></th>
 <th scope="col"><span>组织 / 年级 / 班级</span><div className="ranking-organization-filters">
 <select aria-label="组织" value={filters.organizationKey || ''} onChange={e => onFilterChange('organizationKey', e.target.value)}><option value="">全部组织</option>{options.organizations.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}</select>
 <select aria-label="年级" value={filters.gradeKey || ''} onChange={e => onFilterChange('gradeKey', e.target.value)}><option value="">全部年级</option>{options.grades.filter(o => !filters.organizationKey || o.organizationKey === filters.organizationKey).map(o => <option key={o.key} value={o.key}>{o.label}</option>)}</select>
 <select aria-label="班级" value={filters.classKey || ''} onChange={e => onFilterChange('classKey', e.target.value)}><option value="">全部班级</option>{options.classes.filter(o => (!filters.organizationKey || o.organizationKey === filters.organizationKey) && (!filters.gradeKey || o.gradeKey === filters.gradeKey)).map(o => <option key={o.key} value={o.key}>{o.label}</option>)}</select>
 </div></th>
 <th scope="col"><span>分组 / 靶位</span><select aria-label="成绩明细分组" value={groupId} onChange={e => onGroupChange(e.target.value)}><option value="">全部分组</option>{groups.map(g => <option key={g.id} value={g.id}>第{g.groupNo}组</option>)}</select></th>
 <th scope="col"><span>枪种</span><select aria-label="枪种" value={filters.gun || ''} onChange={e => onFilterChange('gun', e.target.value)}><option value="">全部枪种</option><option value="rifle">步枪</option><option value="pistol">手枪</option></select></th>
 <th scope="col">总环数</th></tr></thead><tbody>{rows.slice(current * 20, current * 20 + 20).map(r => <tr key={r.id}><td className="result-rank-number">{r.rank}</td><td>{r.student.name}</td><td className="result-identifier">{isAdmin ? r.student.externalId : r.student.externalIdMasked || '—'}</td><td>{r.student.gender || '—'}</td><td>{[r.student.organization, r.student.grade, r.student.className].filter(Boolean).join(' / ') || '未填写'}</td><td>{r.groupNo} / {String(r.lane).padStart(2, '0')}号靶</td><td>{r.gun === 'rifle' ? '步枪' : '手枪'}</td><td className="result-score">{rings(r.totalTenths)}<small>环</small></td></tr>)}</tbody></table></div>
 {!rows.length && <div className="chart-empty">{updating ? '排名更新中…' : '当前范围暂无完成10发的学生'}</div>}<Pager total={rows.length} page={current} onPage={onPage} label="排名" />
 {incomplete.length > 0 && <details className="result-incomplete"><summary>未完成名单 · {incomplete.length}人</summary><div className="results-table-scroll"><table aria-label="未完成学生名单"><thead><tr><th>姓名</th><th>年级 / 班级</th><th>组 / 靶位</th><th>进度</th><th>当前累计</th></tr></thead><tbody>{incomplete.slice(pending * 20, pending * 20 + 20).map(r => <tr key={r.id}><td>{r.student.name}</td><td>{[r.student.grade, r.student.className].filter(Boolean).join(' / ') || '未填写'}</td><td>{r.groupNo} / {r.lane}号靶</td><td>{r.shotCount} / 10发</td><td>{rings(r.totalTenths)}环</td></tr>)}</tbody></table></div><Pager total={incomplete.length} page={pending} onPage={onIncompletePage} label="未完成名单" /></details>}
 </section>;
}
