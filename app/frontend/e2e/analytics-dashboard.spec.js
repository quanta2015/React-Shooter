import { test, expect, login, api, createTraining, publishMessages } from './support/app';
import { analyticsTraining } from './support/analytics';
test('all classes and students remain accessible, ranking retains ties and zero score', async ({
  page
}) => {
  await login(page);
  const a = await analyticsTraining(page);
  await page.goto('/#/rankings?trainingId=' + a.trainingId);
  await expect(page.locator('[data-metric="participants"]')).toContainText('28');
  const classes = page.getByRole('region', {
    name: '每个班级的表现',
    exact: true
  });
  await expect(classes).toContainText('14 个班级');
  await classes.getByRole('button', {
    name: '下一页',
    exact: true
  }).click();
  await expect(classes).toContainText('第 2 / 3 页');
  await classes.getByRole('button', {
    name: '下一页',
    exact: true
  }).click();
  await expect(classes).toContainText('学校乙 / 八年级 / 7班');
  await page.getByRole('tab', {
    name: /完整排名/
  }).click();
  const table = page.getByRole('table', {
    name: '完整成绩排名',
    exact: true
  });
  await expect(table.locator('tbody tr')).toHaveCount(20);
  await page.getByRole('button', {
    name: '排名下一页',
    exact: true
  }).click();
  await expect(table.locator('tbody tr')).toHaveCount(8);
  await expect(table).toContainText('分析学生1');
  const zero = table.getByRole('row').filter({
    hasText: 'A0001'
  });
  await expect(zero).toContainText('28');
  await expect(zero).toContainText('0.0');
  await page.getByLabel('组织', {
    exact: true
  }).selectOption('["学校甲"]');
  await expect(table.locator('tbody tr')).toHaveCount(14);
  await expect(table).toContainText('28');
  await page.getByRole('tab', {
    name: '综合分析',
    exact: true
  }).click();
  const grade = page.getByRole('region', {
    name: '全年级成绩对比',
    exact: true
  });
  await grade.getByText('查看数据表', {
    exact: true
  }).click();
  await expect(grade.getByRole('table')).toContainText('学校甲 / 八年级');
  await page.getByRole('button', {
    name: '退出登录',
    exact: true
  }).click();
  await login(page, 'viewer');
  await page.goto('/#/rankings?trainingId=' + a.trainingId);
  await page.getByRole('tab', {
    name: /完整排名/
  }).click();
  await expect(page.locator('main')).not.toContainText('A0001');
});
test('nine shots affect progress but not averages; zero tenth shot completes a valid zero score', async ({
  page
}) => {
  await login(page);
  const a = await createTraining(page, 1, 'rifle');
  const snap = await api(page, '/trainings/' + a.trainingId + '/snapshot');
  const g = snap.groups[0];
  await api(page, '/groups/' + g.id + '/start', {
    cleared: true,
    expectedRevision: 0
  });
  const msgs = Array.from({
    length: 9
  }, (_, i) => ({
    lane: 1,
    num: i + 1,
    score: 0,
    scoreId: crypto.randomUUID(),
    shootingTime: new Date().toISOString()
  }));
  await publishMessages(msgs);
  await page.goto('/#/rankings?trainingId=' + a.trainingId);
  await expect(page.locator('[data-metric="completed"] .result-big-number')).toHaveText('0人');
  await expect(page.locator('[data-metric="mean"]')).toContainText('—');
  await publishMessages([{
    lane: 1,
    num: 10,
    score: 0,
    scoreId: crypto.randomUUID(),
    shootingTime: new Date().toISOString()
  }]);
  await expect(page.locator('[data-metric="completed"] .result-big-number')).toHaveText('1人');
  await expect(page.locator('[data-metric="mean"]')).toContainText('0.0');
  await expect(page.locator('[data-metric="mean"]')).toContainText('—');
});
