import {test,expect,login,createTraining,api} from './support/app';
test('training table selects roster and group tabs show individual groups',async({page})=>{
 await page.setViewportSize({width:1440,height:1000});await login(page);const r=await createTraining(page,40),other=await createTraining(page,1);const otherSnapshot=await api(page,'/trainings/'+other.trainingId+'/snapshot');await page.goto('/#/training?trainingId='+r.trainingId);
 await expect(page.getByRole('table',{name:'训练列表',exact:true})).toBeVisible();await expect(page.getByRole('tab',{name:/第 1 组 · 14 人/})).toHaveAttribute('aria-selected','true');await expect(page.locator('.student-tag')).toHaveCount(14);await expect(page.locator('.student-number').first()).toHaveText('001');
 await page.getByRole('button',{name:/选择交换 学生1 学号001 /}).click();await expect(page.locator('.student-tag.swap-selected')).toHaveCount(1);
 await page.getByRole('tab',{name:/第 2 组 · 14 人/}).click();await expect(page.locator('.student-tag')).toHaveCount(14);await expect(page.locator('.student-number').first()).toHaveText('0015');
 await page.getByRole('tab',{name:/第 3 组 · 12 人/}).click();await expect(page.locator('.student-tag')).toHaveCount(12);await expect(page.locator('.student-number').first()).toHaveText('0029');
 await page.screenshot({path:'test-results/training-group-tabs.png',fullPage:true});
 await page.getByRole('table',{name:'训练列表',exact:true}).getByRole('button',{name:otherSnapshot.training.name,exact:true}).click();await expect(page.locator('.student-tag')).toHaveCount(1);await expect(page.locator('.student-tag.swap-selected')).toHaveCount(0);await expect(page.getByRole('tab')).toHaveCount(1);
});
