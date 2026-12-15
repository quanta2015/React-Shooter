const {Router}=require('express');
const {createAuth}=require('../middleware/auth');
const {operator}=require('../services/displayControl');
function createRouter(deps){const r=Router(),auth=createAuth(deps),c=deps.services.displayControl;
 r.use(auth.requireAuth,(req,res,next)=>{try{operator(req.actor);next();}catch(e){next(e);}});
 r.get('/control',async(req,res)=>res.json({code:200,data:await c.get(req.actor,req.query)}));
 r.put('/control/selection',async(req,res)=>res.json({code:200,data:await c.select(req.actor,req.body)}));
 r.post('/control/actions/:action',async(req,res)=>res.json({code:200,data:await c.execute(req.actor,req.params.action,req.body)}));
 r.get('/events',(req,res)=>{
  res.set({'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});res.flushHeaders();
  let closed=false,pending,heartbeat;
  const notify=()=>{if(!closed)res.write('event: snapshot-required\ndata: {}\n\n');};
  const unsubscribe=deps.events.subscribe(event=>{if(event.type==='auth.revoked'){if(String(event.userId)===req.actor.id)close();return;}if(!pending)pending=setTimeout(()=>{pending=null;notify();},100);});
  function close(){if(closed)return;closed=true;clearTimeout(pending);clearInterval(heartbeat);unsubscribe();res.end();}
  heartbeat=setInterval(async()=>{try{await auth.verify(req.token);if(!closed)res.write(': heartbeat\n\n');}catch{close();}},15000);
  req.on('close',close);notify();
 });return r;
}
module.exports={createRouter};
