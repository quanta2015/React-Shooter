import { test, expect, login, createTraining } from './support/app';
import { analyticsTraining } from './support/analytics';
test('analysis filters keep school grade class identity and reset on training change', async ({
  page
}) => {
  await login(page);
  const a = await analyticsTraining(page),
    b = await createTraining(page, 1);
  await page.goto('/#/rankings?trainingId=' + a.trainingId);
  await expect(page.getByRole('heading', {
    name: '全年级成绩对比',
    exact: true
  })).toBeVisible();
  await page.getByRole('tab', { name: /完整排名/ }).click();
  await page.getByLabel('组织', {
    exact: true
  }).selectOption('["学校乙"]');
  await page.getByLabel('年级', {
    exact: true
  }).selectOption('["学校乙","八年级"]');
  await page.getByLabel('班级', {
    exact: true
  }).selectOption('["学校乙","八年级","1班"]');
  await expect(page.locator('[data-metric="participants"]')).toContainText('2');
  await page.getByLabel('组织', {
    exact: true
  }).selectOption('["学校甲"]');
  await expect(page.getByLabel('年级', {
    exact: true
  })).toHaveValue('');
  await expect(page.getByLabel('班级', {
    exact: true
  })).toHaveValue('');
  await page.goto('/#/rankings?trainingId=' + b.trainingId);
  await expect(page.locator('[data-metric="participants"]')).toContainText('1');
  await page.getByRole('tab', { name: /完整排名/ }).click();
  await expect(page.getByLabel('组织', {
    exact: true
  })).toHaveValue('');
});
test('slow previous analysis and failed fetch never become another training or invented zero result', async ({
  page
}) => {
  await login(page);
  const a = await createTraining(page, 2),
    b = await createTraining(page, 1);
  let release;
  const held = new Promise(r => release = r);
  let started;
  const intercepted = new Promise(r => started = r);
  await page.route('**/api/rounds/' + a.roundId + '/analytics*', async route => {
    const response = await route.fetch();
    started();
    await held;
    await route.fulfill({
      response
    });
  });
  await page.goto('/#/rankings?trainingId=' + a.trainingId);
  await intercepted;
  await page.goto('/#/rankings?trainingId=' + b.trainingId);
  await expect(page.locator('[data-metric="participants"]')).toContainText('1');
  release();
  await expect(page.locator('[data-metric="participants"]')).toContainText('1');
  await page.route('**/api/rounds/' + b.roundId + '/analytics*', route => route.fulfill({
    status: 500,
    contentType: 'application/json',
    body: JSON.stringify({
      message: '统计服务暂不可用'
    })
  }));
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('统计服务暂不可用');
  await expect(page.locator('[data-metric="participants"]')).toHaveCount(0);
});
