import { useTrainingView } from '@/hooks/useTrainingView';
import { useTrainingRanking } from '@/hooks/useTrainingRanking';

function RankingCard({ entry, overall }) {
  return <li className={entry ? '' : 'ranking-slot-empty'}>
    <span className="compact-rank">{entry?.rank ? <>第<b>{entry.rank}</b>名</> : '—'}</span>
    <b className="compact-name" title={entry?.student.name}>{entry?.student.name || '—'}</b>
    <small className="compact-detail" title={overall ? entry?.student.externalId || entry?.student.externalIdMasked : undefined}>
      {entry ? overall ? entry.student.externalId || entry.student.externalIdMasked || '—' : `${String(entry.lane).padStart(2, '0')}靶 · ${entry.shots.length}发` : '—'}
    </small>
    <strong className="compact-score">{entry && (overall || entry.shots.length) ? (entry.totalTenths / 10).toFixed(1) : '—'}<small>环</small></strong>
  </li>;
}
export default function Sidebar() {
  const v = useTrainingView();
  const data = v.data?.training.id === v.trainingId && v.data?.viewed.roundId === v.roundId ? v.data : null;
  const training = useTrainingRanking({ trainingId: v.trainingId, rounds: data?.rounds });
  const round = data?.rounds.find(r => r.id === data.viewed.roundId);
  const slots = round?.mode === 'rifle' ? 8 : round?.mode === 'pistol' ? 6 : 14;
  const leaders = (data?.viewed.assignments || []).map(p => ({
    ...p, totalTenths: p.shots.reduce((sum, shot) => sum + shot.scoreTenths, 0)
  })).sort((a, b) => b.totalTenths - a.totalTenths || b.shots.length - a.shots.length || a.lane - b.lane);
  let previous, rank = 0;
  leaders.forEach((entry, i) => {
    if (entry.shots.length && entry.totalTenths !== previous) rank = i + 1;
    entry.rank = entry.shots.length ? rank : null;
    if (entry.shots.length) previous = entry.totalTenths;
  });
  return <aside className="sidebar dual-ranking-sidebar" aria-label="现场排名">
    <section className="compact-leaderboard" aria-label="训练总排名">
      <header><h2>训练总排名</h2><span className={'ranking-live-state ' + (v.connection === 'online' ? '' : 'offline')}><i />实时</span></header>
      {training.error && <p className="ranking-error" role="alert">排名暂不可用<button onClick={training.retry}>重试</button></p>}
      <ol className="compact-ranking-list training-ranking-list" aria-label="训练总排名前十名" style={{ '--ranking-slots': 10 }}>
        {Array.from({ length: 10 }, (_, i) => <RankingCard key={training.rows[i]?.studentId || 'empty-' + i} entry={training.rows[i]} overall />)}
      </ol>
    </section>
    <section className="compact-leaderboard" aria-label="本场排名">
      <header><h2>本场排名</h2></header>
      <ol className="compact-ranking-list current-ranking-list" aria-label="本场完整排名" style={{ '--ranking-slots': slots }}>
        {Array.from({ length: slots }, (_, i) => <RankingCard key={leaders[i]?.id || 'empty-' + i} entry={leaders[i]} />)}
      </ol>
    </section>
  </aside>;
}
