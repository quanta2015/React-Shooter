const {AppError}=require('../middleware/errorHandler');
const {requireRevision}=require('../domain/common');
function operator(actor){if(!['admin','guest'].includes(actor?.role))throw new AppError('FORBIDDEN','需要现场控制权限',403);}
const projection=r=>({trainingId:r.training_id?String(r.training_id):null,roundId:r.round_id?String(r.round_id):null,groupId:r.group_id?String(r.group_id):null,revision:Number(r.revision)});
function createDisplayControlService({db,events,services,transport}){
 async function selection(tx=db){const [r]=await tx.query('SELECT * FROM live_display_control WHERE id=1');return projection(r);}
 async function save(tx,actor,target){await tx.query('UPDATE live_display_control SET training_id=?,round_id=?,group_id=?,revision=revision+1,updated_by=? WHERE id=1',[target.trainingId,target.roundId,target.groupId,actor.id]);tx.afterCommit(()=>events?.publish({type:'display.changed'}));return selection(tx);}
 return {
  selection,
  async initializeDefault(){return db.withVenueLock(async tx=>{const selected=await selection(tx);if(selected.trainingId)return;
   let [target]=await tx.query(`SELECT g.id group_id,g.round_id,COALESCE(r.root_round_id,r.id) training_id FROM shooting_groups g JOIN shooting_rounds r ON r.id=g.round_id ORDER BY CASE WHEN g.status IN ('running','paused') THEN 0 ELSE 1 END,g.updated_at DESC,g.id DESC LIMIT 1`);
   if(!target){const [r]=await tx.query('SELECT id FROM shooting_rounds WHERE round_no=1 ORDER BY id DESC LIMIT 1');if(r)target={training_id:r.id,round_id:r.id,group_id:null};}
   if(target)await tx.query('UPDATE live_display_control SET training_id=?,round_id=?,group_id=? WHERE id=1',[target.training_id,target.round_id,target.group_id]);
  });},
  async get(actor,options={}){operator(actor);await services.displayControl.initializeDefault();const selected=await selection();const list=await services.queries.listTrainings(actor,options);
   let snapshot=null,invalidSelection=false,rounds=[],groups=[];
   if(selected.trainingId){
    try{snapshot=await services.queries.snapshot(actor,{trainingId:selected.trainingId,roundId:selected.roundId,groupId:selected.groupId});}
    catch(e){if(!['INVALID_GROUP','INVALID_ROUND','NOT_FOUND'].includes(e.errorKey||e.code)){
      if(![404,422].includes(e.statusCode))throw e;
    }invalidSelection=true;}
    rounds=(await db.query('SELECT id,round_no FROM shooting_rounds WHERE id=? OR root_round_id=? ORDER BY round_no',[selected.trainingId,selected.trainingId])).map(r=>({id:String(r.id),roundNo:r.round_no}));
    groups=(await db.query('SELECT id,group_no,status,revision FROM shooting_groups WHERE round_id=? ORDER BY group_no',[selected.roundId])).map(g=>({id:String(g.id),groupNo:g.group_no,status:g.status,revision:Number(g.revision)}));
   }
   const [actual]=await db.query("SELECT g.id group_id,g.round_id,g.group_no,g.status,g.revision,r.training_name, r.round_no,COALESCE(r.root_round_id,r.id) training_id FROM shooting_groups g JOIN shooting_rounds r ON r.id=g.round_id WHERE g.status IN ('running','paused') LIMIT 1");
   return {selection:selected,invalidSelection,selectedTraining:snapshot?.training||null,trainings:list,rounds:snapshot?.rounds||rounds,groups:snapshot?.groups||groups,selectedGroup:snapshot?.viewed.group||null,
    completed:snapshot?.viewed.assignments.filter(p=>p.shots.length===10).length||0,participants:snapshot?.viewed.assignments.length||0,
    locked:Boolean(snapshot?.rounds.find(r=>r.id===selected.roundId)?.lockedAt),mqtt:{ready:transport.isReady()},
    actualReception:actual?{groupId:String(actual.group_id),roundId:String(actual.round_id),trainingId:String(actual.training_id),trainingName:actual.training_name,roundNo:actual.round_no,groupNo:actual.group_no,state:actual.status,revision:Number(actual.revision)}:null};
  },
  async select(actor,input){operator(actor);return db.withVenueLock(async tx=>{const old=await selection(tx);requireRevision(old,input.expectedRevision);
   const [training]=await tx.query('SELECT id FROM shooting_rounds WHERE id=? AND round_no=1',[input.trainingId]);if(!training)throw new AppError('INVALID_TARGET','训练不存在',422);
   const [round]=await tx.query('SELECT id FROM shooting_rounds WHERE (id=? OR root_round_id=?) AND id=?',[training.id,training.id,input.roundId||training.id]);if(!round)throw new AppError('INVALID_TARGET','轮次不属于此训练',422);
   const groups=await tx.query('SELECT id FROM shooting_groups WHERE round_id=? ORDER BY group_no',[round.id]);const group=input.groupId?groups.find(g=>String(g.id)===String(input.groupId)):groups[0];if(input.groupId&&!group)throw new AppError('INVALID_TARGET','组别不属于此轮次',422);
   return save(tx,actor,{trainingId:String(training.id),roundId:String(round.id),groupId:group?String(group.id):null});});},
  async execute(actor,action,input){operator(actor);if(!['start','pause','resume','next'].includes(action))throw new AppError('INVALID_ACTION','操作不存在',422);
   return db.withVenueLock(async tx=>{const selected=await selection(tx);requireRevision(selected,input.selectionRevision);if(!selected.groupId||selected.groupId!==String(input.groupId))throw new AppError('STALE_SELECTION','展示组已改变，请重新确认',409);
    if(action==='next'){const [active]=await tx.query("SELECT id FROM shooting_groups WHERE status IN ('running','paused') LIMIT 1");if(active)throw new AppError('VENUE_BUSY','场地仍在接收或暂停',409);}
    const result=await services.reception.mutateInTransaction(tx,actor,input,action);
    if(action==='next')await save(tx,actor,{...selected,groupId:result.groupId});return result;
   });}
 };
}
module.exports={createDisplayControlService,operator};
