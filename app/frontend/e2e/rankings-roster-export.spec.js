import { test, expect, login, api, createTraining, completeRound, publishMessages } from './support/app';
import { execFileSync } from 'node:child_process';

test('header filters combine fuzzy name, ID and gender and keep original ranks', async ({ page }) => {
  await login(page);
  const csv = Buffer.from('\ufeff组织,用户ID,姓名,性别,年龄,班级,年级\n学校甲,2026A001,林一鸣,男,14,1班,八年级\n学校甲,2026A002,林思远,女,14,2班,八年级\n学校乙,2026B003,陈思远,男,14,1班,九年级');
  const a = await createTraining(page, 3, 'rifle', csv);
  await completeRound(page, a.trainingId, a.roundId, p => p.student.externalId === '2026A001' ? 9 : 8);
  await page.goto('/#/rankings?trainingId=' + a.trainingId);
  await expect(page.getByRole('heading', { name: '全年级成绩对比', exact: true })).toBeVisible();
  await expect(page.getByRole('table', { name: '完整成绩排名', exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: /完整排名/ }).click();
  const table = page.getByRole('table', { name: '完整成绩排名', exact: true });
  await expect(table.locator('thead').getByLabel('姓名模糊查找')).toBeVisible();
  await table.getByLabel('姓名模糊查找').fill('林');
  await table.getByLabel('性别', { exact: true }).selectOption('女');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await expect(table.locator('tbody')).toContainText('林思远');
  await expect(table.locator('tbody tr td').first()).toHaveText('2');
  await table.getByLabel('学号模糊查找').fill('002');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await table.getByLabel('学号模糊查找').fill('003');
  await expect(table.locator('tbody tr')).toHaveCount(0);
  await page.getByRole('button', { name: '清除筛选', exact: true }).click();
  await expect(table.locator('tbody tr')).toHaveCount(3);
  const positions = await table.locator('thead .ranking-organization-filters select').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().top));
  expect(positions).toHaveLength(3);
  expect(new Set(positions).size).toBe(1);
  await expect(page.locator('.results-filters select')).toHaveCount(1);
  await page.getByRole('tab', { name: '综合分析', exact: true }).click();
  await expect(table).toHaveCount(0);
  await page.getByRole('tab', { name: /完整排名/ }).click();
  await expect(table.locator('tbody tr')).toHaveCount(3);
  const pending = await createTraining(page, 3, 'rifle', csv);
  await page.goto('/#/rankings?trainingId=' + pending.trainingId);
  await page.getByRole('tab', { name: /完整排名/ }).click();
  await page.getByLabel('姓名模糊查找').fill('林');
  await page.getByLabel('学号模糊查找').fill('002');
  await page.getByLabel('性别', { exact: true }).selectOption('女');
  await page.getByText('未完成名单 · 1人', { exact: true }).click();
  await expect(page.getByRole('table', { name: '未完成学生名单' }).locator('tbody tr')).toHaveCount(1);
  await expect(page.getByRole('table', { name: '未完成学生名单' })).toContainText('林思远');
  await loginAsViewer(page);
  await page.goto('/#/rankings?trainingId=' + a.trainingId);
  await page.getByRole('tab', { name: /完整排名/ }).click();
  await expect(page.locator('main')).not.toContainText('2026A001');
});

async function loginAsViewer(page) {
  await page.getByRole('button', { name: '退出登录', exact: true }).click();
  await login(page, 'viewer');
}

test('live lists are independent, modes use 14/8/6 slots and completion refreshes training top ten', async ({ page }) => {
  await login(page);
  for (const [mode, count] of [['mixed', 14], ['rifle', 8], ['pistol', 6]]) {
    const a = await createTraining(page, count, mode);
    await page.goto('/#/live?trainingId=' + a.trainingId);
    await expect(page.getByRole('list', { name: '本场完整排名' }).locator('li')).toHaveCount(count);
    await expect(page.getByRole('list', { name: '训练总排名前十名' }).locator('li')).toHaveCount(10);
    const widths = await page.locator('.compact-leaderboard').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().width));
    expect(widths.every(w => w >= 145 && w <= 151)).toBe(true);
  }
  const a = await createTraining(page, 2, 'rifle');
  const snap = await api(page, '/trainings/' + a.trainingId + '/snapshot');
  await api(page, '/groups/' + snap.groups[0].id + '/start', { cleared: true, expectedRevision: snap.groups[0].revision });
  await page.goto('/#/live?trainingId=' + a.trainingId);
  const leaders = page.getByRole('list', { name: '训练总排名前十名' });
  const shots = Array.from({ length: 9 }, (_, i) => ({ lane: 1, num: i + 1, score: 0, scoreId: crypto.randomUUID(), shootingTime: new Date().toISOString() }));
  await publishMessages(shots);
  await expect(page.locator('.lane-card').first()).toContainText('9/10');
  await expect(leaders).not.toContainText('学生1');
  await publishMessages([{ lane: 1, num: 10, score: 0, scoreId: crypto.randomUUID(), shootingTime: new Date().toISOString() }]);
  await expect(leaders).toContainText('学生1');
  await expect(leaders.locator('li').first()).toContainText('0.0');
  await publishMessages(Array.from({ length: 10 }, (_, i) => ({ lane: 2, num: i + 1, score: 8, scoreId: crypto.randomUUID(), shootingTime: new Date().toISOString() })));
  await expect(leaders.locator('li').first()).toContainText('学生2');
  for (const width of [1440, 768]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight)).toBe(true);
  }
  await page.screenshot({ path: 'test-results/implemented-live-rankings.png' });
});

test('training leaders refresh when another round changes while the viewed round stays locked', async ({ page }) => {
  await login(page);
  const a = await createTraining(page, 2, 'rifle');
  await completeRound(page, a.trainingId, a.roundId, p => p.student.externalId === '001' ? 10 : 8);
  const ranking = await api(page, '/rounds/' + a.roundId + '/rankings');
  const next = await api(page, '/rounds/' + a.roundId + '/promotions', { n: 1, sourceRevision: ranking.revision });
  await page.goto('/#/live?trainingId=' + a.trainingId + '&roundId=' + a.roundId);
  const list = page.getByRole('list', { name: '训练总排名前十名' });
  await expect(list.locator('li').first()).toContainText('学生2');
  const before = await api(page, '/trainings/' + a.trainingId + '/snapshot?roundId=' + a.roundId);
  await completeRound(page, a.trainingId, next.roundId, 9);
  await expect(list.locator('li').first()).toContainText('学生1');
  await expect(list.locator('li').first()).toContainText('190.0');
  const after = await api(page, '/trainings/' + a.trainingId + '/snapshot?roundId=' + a.roundId);
  expect(after.revision).toBe(before.revision);
});

test('PDF exports all selected-round students as 16 cards per A4 page', async ({ page }) => {
  await login(page);
  const csv = Buffer.from('\ufeff组织,用户ID,姓名,性别,年龄,班级,年级\n' + Array.from({ length: 32 }, (_, i) => `示例学校,${i ? 'S' + String(i).padStart(6, '0') : 'S'.repeat(63) + '1'},${i ? '学生' + (i + 1) : '长姓名'.repeat(20) + '同学'},男,14,一班,八年级`).join('\n'));
  const a = await createTraining(page, 32, 'mixed', csv);
  await page.goto('/#/training?trainingId=' + a.trainingId);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出名单 PDF', exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toContain('第1轮');
  const target = 'test-results/roster-32-students.pdf';
  await file.saveAs(target);
  const info = execFileSync('pdfinfo', [target], { encoding: 'utf8' });
  expect(info).toMatch(/Pages:\s+2/);
  expect(info).toContain('A4');
  const b = await createTraining(page, 2, 'rifle');
  await completeRound(page, b.trainingId, b.roundId, p => p.student.externalId === '001' ? 10 : 8);
  const ranking = await api(page, '/rounds/' + b.roundId + '/rankings');
  const next = await api(page, '/rounds/' + b.roundId + '/promotions', { n: 1, sourceRevision: ranking.revision });
  await page.goto('/#/training?trainingId=' + b.trainingId + '&roundId=' + next.roundId);
  const second = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出名单 PDF', exact: true }).click();
  const secondFile = await second;
  expect(secondFile.suggestedFilename()).toContain('第2轮');
  await secondFile.saveAs('test-results/roster-promoted-round.pdf');
  expect(execFileSync('pdfinfo', ['test-results/roster-promoted-round.pdf'], { encoding: 'utf8' })).toMatch(/Pages:\s+1/);
});

test('switching rounds while a roster read is pending cancels the old PDF download', async ({ page }) => {
  await login(page);
  const a = await createTraining(page, 2, 'rifle');
  await completeRound(page, a.trainingId, a.roundId, p => p.student.externalId === '001' ? 10 : 8);
  const ranking = await api(page, '/rounds/' + a.roundId + '/rankings');
  const next = await api(page, '/rounds/' + a.roundId + '/promotions', { n: 1, sourceRevision: ranking.revision });
  await page.goto('/#/training?trainingId=' + a.trainingId);
  await expect(page.getByRole('button', { name: '导出名单 PDF', exact: true })).toBeEnabled();
  let release, intercepted;
  const held = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { intercepted = resolve; });
  await page.route('**/api/rounds/' + a.roundId + '/rankings', async route => {
    const response = await route.fetch(); intercepted(); await held; await route.fulfill({ response });
  });
  const downloads = [];
  page.on('download', file => downloads.push(file));
  await page.getByRole('button', { name: '导出名单 PDF', exact: true }).click();
  await started;
  await page.getByRole('button', { name: /第2轮/ }).first().click();
  await expect(page).toHaveURL(new RegExp('roundId=' + next.roundId));
  release();
  await expect(page.getByRole('button', { name: '导出名单 PDF', exact: true })).toBeEnabled();
  expect(downloads).toHaveLength(0);
});
