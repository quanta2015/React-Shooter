import {test,expect,login,createTraining,completeRound} from './support/app';
test('professional palette is consistent across all modules',async({page})=>{
 await page.setViewportSize({width:1440,height:1000});await page.goto('/#/login');await expect(page.locator('.login-art')).toHaveCSS('background-color','rgb(33, 52, 68)');await page.screenshot({path:'test-results/theme-login.png'});
 await login(page);const r=await createTraining(page,14);await completeRound(page,r.trainingId,r.roundId,8.8);
 for(const [path,title] of [['students','学生与训练'],['training','轮次与分组'],['rankings','成绩排名'],['settings','系统设置'],['live','现场成绩']]){
 await page.goto('/#/'+path+'?trainingId='+r.trainingId);await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();await expect(page.locator('.topbar')).toHaveCSS('background-color','rgb(33, 52, 68)');await expect(page.locator('.main')).toHaveCSS('background-color','rgb(247, 246, 239)');if(path==='live')await expect(page.locator('.lane-shot.recorded')).toHaveCount(140);if(path==='training')await expect(page.locator('.student-tag')).toHaveCount(14);await page.screenshot({path:'test-results/theme-'+path+'.png',fullPage:true});
 }
});
