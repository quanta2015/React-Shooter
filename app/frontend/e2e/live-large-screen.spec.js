import {test,expect,login,createTraining,completeRound} from './support/app';
test('broadcast names and scores have clear spacing with all fourteen lanes visible',async({page})=>{
 await login(page);const r=await createTraining(page,14);await completeRound(page,r.trainingId,r.roundId,10.9);await page.goto('/#/live?trainingId='+r.trainingId);await expect(page.locator('.lane-shot.recorded')).toHaveCount(140);await page.locator('.lane-name').evaluateAll(nodes=>nodes.forEach(n=>{n.textContent='测试学生01';}));
 for(const size of [{width:1920,height:1080},{width:1440,height:900},{width:768,height:900}]){
 await page.setViewportSize(size);
 const d=await page.evaluate(()=>({scroll:document.documentElement.scrollHeight,name:parseFloat(getComputedStyle(document.querySelector('.lane-name')).fontSize),total:parseFloat(getComputedStyle(document.querySelector('.lane-total')).fontSize),shot:parseFloat(getComputedStyle(document.querySelector('.shot-score')).fontSize),boxes:[...document.querySelectorAll('.lane-card,.lane-shots,.bottom-bar')].map(n=>{const r=n.getBoundingClientRect();return{top:r.top,bottom:r.bottom,height:r.height};})}));
 expect(d.scroll).toBeLessThanOrEqual(size.height);expect(d.boxes.every(b=>b.top>=0&&b.bottom<=size.height&&b.height>0)).toBe(true);
 if(size.width===1920){expect(d.name).toBeGreaterThanOrEqual(22);expect(d.total).toBeGreaterThanOrEqual(32);expect(d.shot).toBeGreaterThanOrEqual(20);}
 const collisions=await page.locator('.lane-card:not(.vacant)').evaluateAll(cards=>cards.flatMap(card=>{const box=card.getBoundingClientRect(),head=card.querySelector('.lane-head').getBoundingClientRect(),shots=card.querySelector('.lane-shots').getBoundingClientRect();const errors=[];if(head.top<box.top+6||shots.bottom>box.bottom-6||shots.top-head.bottom<5)errors.push('card padding');for(const cell of card.querySelectorAll('.lane-shot')){const c=cell.getBoundingClientRect(),score=cell.querySelector('b').getBoundingClientRect(),index=cell.querySelector('span').getBoundingClientRect();if(score.left<c.left-1||score.right>c.right+1||(index.right>score.left-1&&index.left<score.right+1&&index.bottom>score.top+1&&index.top<score.bottom-1))errors.push('shot collision');}return errors;}));expect(collisions).toEqual([]);
 await page.screenshot({path:'test-results/live-large-'+size.width+'.png'});
 }
});
