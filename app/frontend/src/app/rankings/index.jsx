import { useEffect, useState } from 'react';
import { useTrainingView } from '@/hooks/useTrainingView';
import { useRoundRanking } from '@/hooks/useRoundRanking';
import { useAuth } from '@/hooks/useAuth';
import TrainingPicker from '@/component/TrainingPicker';
import RoundTabs from '@/component/RoundTabs';
import useAnalytics from './useAnalytics';
import AnalyticsDashboard, { ResultMetrics } from './AnalyticsDashboard';
import RankingTable from './RankingTable';
const emptyOptions = {
  organizations: [],
  grades: [],
  classes: []
};
function matches(row, filters) {
  const parts = [row.student.organization, row.student.grade, row.student.className].map(v => typeof v === 'string' && v.trim() ? v.trim() : null);
  return (!filters.gun || row.gun === filters.gun) && ['organizationKey', 'gradeKey', 'classKey'].every((k, i) => !filters[k] || filters[k] === JSON.stringify(parts.slice(0, i + 1)));
}
function matchesDetails(row, filters, isAdmin) {
  const contains = (value, query) => !query?.trim() || String(value || '').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  return contains(row.student.name, filters.name) && contains(isAdmin ? row.student.externalId : row.student.externalIdMasked, filters.externalId) && (!filters.gender || (filters.gender === 'unknown' ? !row.student.gender : row.student.gender === filters.gender));
}
export default function Rankings() {
  const v = useTrainingView(),
    {
      isAdmin
    } = useAuth(),
    trainingId = v.trainingId,
    roundId = v.roundId,
    scope = trainingId + '/' + roundId;
  const data = v.data?.training.id === trainingId && v.data?.viewed.roundId === roundId ? v.data : null;
  const round = data?.rounds.find(r => r.id === roundId),
    revision = round?.revision;
  const [filterState, setFilterState] = useState({}),
    [optionState, setOptionState] = useState({}),
    [tab, setTab] = useState('analysis'),
    [groupId, setGroupId] = useState(''),
    [page, setPage] = useState(0),
    [incompletePage, setIncompletePage] = useState(0);
  const filters = filterState.scope === scope ? filterState.values : {},
    filterKey = JSON.stringify(filters);
  const analysis = useAnalytics({
      trainingId,
      roundId,
      revision,
      filters: Object.fromEntries(Object.entries(filters).filter(([key]) => ['organizationKey', 'gradeKey', 'classKey', 'gun'].includes(key)))
    }),
    a = analysis.analytics;
  const results = useRoundRanking({
      trainingId,
      roundId,
      revision
    }),
    r = results.ranking;
  const options = a?.options || (optionState.scope === scope ? optionState.options : emptyOptions);
  useEffect(() => {
    if (a) setOptionState({
      scope,
      options: a.options
    });
  }, [a, scope]);
  useEffect(() => {
    setGroupId('');
  }, [scope]);
  useEffect(() => {
    setPage(0);
    setIncompletePage(0);
  }, [scope, filterKey]);
  const sameRevision = Boolean(a && r && a.scope.revision === r.revision && !results.error);
  const retryRanking = results.retry,
    retryAnalytics = analysis.retry;
  useEffect(() => {
    if (!a || !r || sameRevision) return;
    const timer = setTimeout(() => {
      if (r.revision < a.scope.revision) retryRanking();else retryAnalytics();
    }, 350);
    return () => clearTimeout(timer);
  }, [a, r, sameRevision, retryRanking, retryAnalytics]);
  const rows = r?.rows.filter(row => matches(row, filters)) || [],
    incomplete = r?.incomplete.filter(row => matches(row, filters)) || [];
  function updateFilters(next) {
    setFilterState({
      scope,
      values: next
    });
  }
  function changeFilter(key, value) {
    const next = {
      ...filters
    };
    if (value) next[key] = value;else delete next[key];
    if (key === 'organizationKey') {
      delete next.gradeKey;
      delete next.classKey;
    }
    if (key === 'gradeKey') {
      delete next.classKey;
      if (value) next.organizationKey = JSON.stringify(JSON.parse(value).slice(0, 1));
    }
    if (key === 'classKey' && value) {
      const parts = JSON.parse(value);
      next.organizationKey = JSON.stringify(parts.slice(0, 1));
      next.gradeKey = JSON.stringify(parts.slice(0, 2));
    }
    updateFilters(next);
  }
  const detailRows = rows.filter(row => (!groupId || row.groupId === groupId) && matchesDetails(row, filters, isAdmin)),
    detailIncomplete = incomplete.filter(row => (!groupId || row.groupId === groupId) && matchesDetails(row, filters, isAdmin));
  return <div className="results-analytics">
 <div className="page-heading results-heading"><h1>成绩排名</h1><div className="results-filters"><TrainingPicker view={v} compact showStudentCount={false} /></div></div>
 {v.error && <p role="alert" className="error">{v.error}</p>}
 {analysis.error && <p className="error" role="alert">{a ? '更新失败：' : ''}{analysis.error} <button onClick={analysis.retry}>重试</button></p>}
 {results.error && <p className="error" role="alert">排名更新失败：{results.error} <button onClick={results.retry}>重试排名</button></p>}
 {a ? <><div className="results-round-summary">
 <div className="results-round-picker">{data && <RoundTabs rounds={data.rounds} selectedRoundId={roundId} showIndex={false} onSelect={id => v.select({ roundId: id, groupId: null })} />}</div>
 <ResultMetrics analytics={a} />
 </div><div className="results-tabs" role="tablist" aria-label="成绩查看方式"><button role="tab" id="results-tab-analysis" aria-controls="results-panel" aria-selected={tab === 'analysis'} onClick={() => setTab('analysis')}>综合分析</button><button role="tab" id="results-tab-ranking" aria-controls="results-panel" aria-selected={tab === 'ranking'} onClick={() => setTab('ranking')}>完整排名</button></div>
 <div role="tabpanel" id="results-panel" aria-labelledby={'results-tab-' + tab}>
 {tab === 'analysis' ? <AnalyticsDashboard key={scope + filterKey} analytics={a} leaders={sameRevision ? rows : null} onSelectGrade={d => updateFilters({
          ...filters,
          organizationKey: d.organizationKey,
          gradeKey: d.key,
          classKey: undefined
        })} onSelectClass={d => updateFilters({
          ...filters,
          organizationKey: d.organizationKey,
          gradeKey: d.gradeKey,
          classKey: d.key
        })} onShowRanking={() => setTab('ranking')} /> :
        <RankingTable rows={sameRevision ? detailRows : []} incomplete={sameRevision ? detailIncomplete : []} updating={!sameRevision} filters={filters} options={options} onFilterChange={changeFilter} onResetFilters={() => { updateFilters({}); setGroupId(''); }} groups={data?.groups || []} groupId={groupId} onGroupChange={id => {
            setGroupId(id);
            setPage(0);
            setIncompletePage(0);
          }} page={page} onPage={setPage} incompletePage={incompletePage} onIncompletePage={setIncompletePage} isAdmin={isAdmin} />}
 </div></> : <div className="empty">{analysis.error ? '统计数据未加载' : trainingId ? '正在加载统计数据…' : '请先创建训练并导入学生名单'}</div>}
 </div>;
}
