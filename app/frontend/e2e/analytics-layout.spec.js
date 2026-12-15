import { test, expect, login, createTraining, completeRound, api } from './support/app';
import { analyticsTraining } from './support/analytics';
test('analytics charts, long labels and full ranking remain contained across screen sizes', async ({
  page
}) => {
  await login(page);
  const a = await analyticsTraining(page);
  for (const [width, height] of [[1920, 1080], [1366, 768], [768, 900], [390, 844]]) {
    await page.setViewportSize({
      width,
      height
    });
    await page.goto('/#/rankings?trainingId=' + a.trainingId);
    await expect(page.getByRole('region', {
      name: '全年级成绩对比',
      exact: true
    })).toBeVisible();
    await expect(page.locator('.result-leader-row')).toHaveCount(10);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    const bounds = await page.locator('.result-chart,.result-metric,.result-leaders').evaluateAll(nodes => nodes.map(n => {
      const r = n.getBoundingClientRect();
      return {
        left: r.left,
        right: r.right,
        width: innerWidth
      };
    }));
    for (const b of bounds) {
      expect(b.left).toBeGreaterThanOrEqual(0);
      expect(b.right).toBeLessThanOrEqual(b.width + 1);
    }
    await page.screenshot({
      path: `../../docs/screenshots/school-results-${width}.png`,
      fullPage: true
    });
  }
  const grade = page.getByRole('region', {
    name: '全年级成绩对比',
    exact: true
  });
  await grade.locator('.chart-mark').first().focus();
  await expect(grade.locator('output')).toContainText('学校');
  await page.keyboard.press('Enter');
  await page.getByRole('tab', { name: /完整排名/ }).click();
  await expect(page.getByLabel('年级', {
    exact: true
  })).not.toHaveValue('');
  await page.getByRole('button', {
    name: '清除筛选',
    exact: true
  }).click();
  await page.getByRole('tab', { name: '综合分析', exact: true }).click();
  await page.getByText('辅助分析 · 1–10发平均成绩走势', {
    exact: true
  }).click();
  await expect(page.getByRole('region', {
    name: '逐发平均成绩走势',
    exact: true
  })).toBeVisible();
  const csv = Buffer.from('\ufeff组织,用户ID,姓名,性别,年龄,班级,年级\n' + `非常长的示例学校组织名称用于布局核对,X00001,长名称学生,女,14,非常长的班级名称用于文字换行核对,非常长的年级名称用于图表核对`);
  const b = await createTraining(page, 1, 'rifle', csv);
  await completeRound(page, b.trainingId, b.roundId, 10.9);
  await page.goto('/#/rankings?trainingId=' + b.trainingId);
  await expect(page.locator('[data-metric="mean"]')).toContainText('109.0');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.getByRole('tab', {
    name: /完整排名/
  }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({
    path: '../../docs/screenshots/school-results-ranking-mobile.png',
    fullPage: true
  });
});
test('ungrouped imports show roster size; promoted rounds show only the advancing cohort', async ({
  page
}) => {
  await login(page);
  const ungrouped = await createTraining(page, 1, 'rifle', undefined, false);
  await page.goto('/#/rankings?trainingId=' + ungrouped.trainingId);
  await expect(page.locator('[data-metric="participants"]')).toContainText('已导入学生');
  await expect(page.locator('[data-metric="participants"]')).toContainText('1');
  await expect(page.locator('[data-metric="completed"] .result-big-number')).toHaveText('0人');
  const a = await createTraining(page, 2, 'rifle');
  await completeRound(page, a.trainingId, a.roundId, p => p.student.externalId === '001' ? 10 : 8);
  const ranking = await api(page, '/rounds/' + a.roundId + '/rankings');
  const next = await api(page, '/rounds/' + a.roundId + '/promotions', {
    n: 1,
    tieSelection: [],
    sourceRevision: ranking.revision
  });
  await page.goto('/#/rankings?trainingId=' + a.trainingId + '&roundId=' + next.roundId);
  await expect(page.locator('.round-tabs .selected')).toContainText('晋级复赛');
  await expect(page.locator('[data-metric="participants"]')).toContainText('1');
  await expect(page.locator('[data-metric="completed"] .result-big-number')).toHaveText('0人');
});
