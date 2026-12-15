export default function LaneCard({ lane, assignment, shots = [], scoreOnly = false }) {
  const format = value => scoreOnly && value === 0 ? "0" : (value / 10).toFixed(1);
  const total = shots.reduce((sum, shot) => sum + shot.scoreTenths, 0);
  const done = shots.length === 10;
  return (
    <section className={'lane-card ' + (assignment ? '' : 'vacant ') + (done ? 'complete' : '')}
      aria-label={lane + '号靶 ' + (assignment ? assignment.student.name + ' ' + shots.length + '/10发' : '空靶')}>
      <div className="lane-head">
        <div className="lane-identity"><span className="lane-number">{String(lane).padStart(2, '0')}</span><p className="lane-name">{assignment?.student.name || (scoreOnly ? '' : '未分配')}</p></div>
        <div className="lane-result">{!scoreOnly && <span className="lane-progress">{assignment ? `${shots.length}/10 发` : '空靶'}</span>}<strong className="lane-total">{assignment ? scoreOnly && !shots.length ? '' : format(total) : scoreOnly ? '' : '—'}{!scoreOnly && <small>{assignment ? '环' : ''}</small>}</strong></div>
      </div>
      {assignment ? <div className="lane-shots" aria-label="10发环数">
        {Array.from({ length: 10 }, (_, index) => {
          const shot = shots.find(s => s.shotNo === index + 1);
          return <div className={'lane-shot ' + (shot ? 'recorded' : 'pending')} key={index} aria-label={`第${index + 1}发 ${shot ? format(shot.scoreTenths) + '环' : '待射击'}`}>
            <span>{index + 1}</span><b className={shot ? 'shot-score' : 'pending-score'}>{shot ? format(shot.scoreTenths) : scoreOnly ? '' : '—'}</b>
          </div>;
        })}
      </div> : scoreOnly ? null : <div className="lane-vacant-note">本组空靶</div>}

    </section>
  );
}
