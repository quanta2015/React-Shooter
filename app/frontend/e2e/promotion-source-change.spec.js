import {test,expect,login,createTraining,completeRound,api} from './support/app';
test('receiving new source scores closes an open promotion panel',async({page})=>{
 await login(page);const a=await createTraining(page,1,'rifle');await page.goto('/#/training?trainingId='+a.trainingId);
 await page.getByRole('button',{name:'选出下一轮参赛学生',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();
 await completeRound(page,a.trainingId,a.roundId,8);await expect(page.getByRole('dialog')).toHaveCount(0);
});
test('external promotion discards a pending old preview and exposes the new round',async({page})=>{
 await login(page);const a=await createTraining(page,1,'rifle');await completeRound(page,a.trainingId,a.roundId,8);
 let release;const held=new Promise(r=>release=r);let started;const requested=new Promise(r=>started=r);
 await page.route('**/api/rounds/'+a.roundId+'/promotion-preview',async route=>{const response=await route.fetch();started();await held;await route.fulfill({response});});
 await page.goto('/#/training?trainingId='+a.trainingId);await page.getByRole('button',{name:'选出下一轮参赛学生',exact:true}).click();await requested;
 try{
  const r=await api(page,'/rounds/'+a.roundId+'/rankings');await api(page,'/rounds/'+a.roundId+'/promotions',{n:1,tieSelection:[],sourceRevision:r.revision});
  await expect(page.getByRole('dialog')).toHaveCount(0);release();
  await expect(page.getByRole('button',{name:'查看第2轮',exact:true})).toBeVisible();await expect(page.getByRole('dialog')).toHaveCount(0);
 }finally{release();}
});
