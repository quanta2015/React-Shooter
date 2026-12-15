import {useEffect,useState} from 'react';
import {get} from '@/api/client';
export default function TrainingList({view}){
 const[page,setPage]=useState(1),[list,setList]=useState({rows:[],total:0});
 const{trainings,trainingId,setError}=view;
 useEffect(()=>{let alive=true;get('/trainings',{page,pageSize:10}).then(d=>{if(alive)setList(d);}).catch(e=>{if(alive)setError(e.message);});return()=>{alive=false;};},[page,trainings,setError]);
 return <section className="panel training-list-panel"><div className="section-heading"><h2>训练列表 <span className="count">{list.total}</span></h2></div><div className="table-scroll"><table aria-label="训练列表"><thead><tr><th>训练名称</th><th>人数</th><th>状态</th></tr></thead><tbody>{list.rows.map(t=><tr key={t.id} className={trainingId===t.id?'training-row-selected':''}><td><button className="training-row-button" aria-pressed={trainingId===t.id} onClick={()=>view.select({trainingId:t.id,roundId:null,groupId:null})}>{t.name}</button></td><td className="numeric">{t.studentCount}</td><td><span className="training-list-state">{t.status==='completed'?'已完成':t.status==='active'?'进行中':'待开始'}</span></td></tr>)}</tbody></table></div>{!list.total&&<p className="empty">暂无训练，请先新建训练。</p>}<div className="pagination"><button disabled={page===1} onClick={()=>setPage(page-1)}>上一页训练</button><span>{page} / {Math.max(1,Math.ceil(list.total/10))}</span><button disabled={page*10>=list.total} onClick={()=>setPage(page+1)}>下一页训练</button></div></section>;
}
