import { useEffect, useState } from 'react';
import { useGuestChannel } from '@/hooks/useGuestChannel';
import { useAuth } from '@/hooks/useAuth';
import LaneCard from '@/component/LaneCard';
import './guest-live.less';
const score = value => value === 0 ? "0" : (value / 10).toFixed(1);
function Leaderboard({title, rows, slots, active}) {
  return <section className="guest-leaderboard" aria-label={title} aria-hidden={!active}><h2>{title}</h2><ol style={{'--slots':slots}}>
    {Array.from({length:slots},(_,i)=>{const row=rows[i]; return <li key={i}>
      <span className="guest-ranking-position">{row ? i+1 : ""}</span>
      <span className="guest-ranking-lane">{row?.lane ? String(row.lane).padStart(2,'0')+'靶' : ''}</span>
      <b>{row?.name || ''}</b><strong>{row && row.totalTenths !== null ? score(row.totalTenths) : ''}</strong>
    </li>;})}
  </ol></section>;
}
function RotatingRankings({trainingRows, currentRows, slots}) {
  const [current, setCurrent] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setCurrent(value => !value), current ? 5000 : 3000);
    return () => clearTimeout(timer);
  }, [current]);
  return <aside className="guest-rankings" aria-label="现场排名">
    <Leaderboard title={current ? "本场排名" : "训练总排名"} rows={current ? currentRows : trainingRows} slots={current ? slots : 10} active />
  </aside>;
}
export default function GuestLive() {
  const { logout } = useAuth();
  const [page, setPage] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setPage(value => 1-value), 5000);
    return () => clearInterval(timer);
  }, []);
  const {data,error} = useGuestChannel('/guest/live');
  const [displayError,setDisplayError]=useState('');
  const fullscreen = async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
    catch { setDisplayError('无法进入全屏，请使用浏览器全屏功能'); }
  };
  const assignments = data?.assignments || [];
  const leaders = assignments.map(p => ({...p, totalTenths: p.shots.length ? p.shots.reduce((sum,s)=>sum+s.scoreTenths,0) : null}))
    .sort((a,b)=>(b.totalTenths ?? -1)-(a.totalTenths ?? -1) || b.shots.length-a.shots.length || a.lane-b.lane);
  const zones = [['步枪区',1,8],['手枪区',9,14]].filter(([,start,end]) => assignments.some(p => p.lane >= start && p.lane <= end));
  const zonePage = zones.length > 1 ? page : 0;
  const slots = data?.mode === 'rifle' ? 8 : data?.mode === 'pistol' ? 6 : 14;
  return <main className="guest-display">
    <header className="guest-heading"><div><h1>{data?.trainingName || '靶场训练'}</h1></div>
      <div className="guest-context">{data && <><strong>第 {data.roundNo} 轮 · 第 {data.groupNo} 组</strong></>}</div>
      <div className="guest-tools"><button onClick={fullscreen}>全屏</button><button onClick={logout}>退出</button></div>
    </header>
    {(error||displayError) && <p className="guest-error" role="alert">{error||displayError} · 正在重试{data ? '，当前显示上次同步成绩' : ''}</p>}
    {!data ? <div className="guest-empty">暂无现场分组，等待训练开始</div> :
      <div className="guest-body">
        <RotatingRankings trainingRows={data.trainingLeaders || []} currentRows={leaders} slots={slots} />
        <div className="guest-zones"><div className="guest-zone-track" >{zones.map(([title,start,end],index) =>
          <section className={'guest-zone ' + (start === 1 ? 'rifle-zone' : 'pistol-zone')} key={title} aria-label={title + '成绩'} aria-hidden={zonePage!==index}>
            <h2>{title}</h2><div className="guest-lanes">{Array.from({length:end-start+1},(_,i)=>start+i).map(lane => {
              const p=assignments.find(a=>a.lane===lane);
              return <div className="guest-lane" key={lane}><LaneCard lane={lane} assignment={p ? {student:{name:p.name}} : null} shots={p?.shots} scoreOnly /></div>;
            })}</div>
          </section>)}</div></div>
      </div>}
  </main>;
}
