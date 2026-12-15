import { test, expect, login, createTraining, completeRound } from './support/app';
test('promotion belongs to grouping, resets context and returns keyboard focus', async ({
  page
}) => {
  await login(page);
  const a = await createTraining(page, 2),
    b = await createTraining(page, 1);
  await page.goto('/#/rankings?trainingId=' + a.trainingId);
  await expect(page.getByRole('heading', {
    name: '成绩排名',
    exact: true
  })).toBeVisible();
  await expect(page.getByRole('heading', {
    name: '选出下一轮参赛学生',
    exact: true
  })).toHaveCount(0);
  await page.goto('/#/training?trainingId=' + a.trainingId);
  const trigger = page.getByRole('button', {
    name: '选出下一轮参赛学生',
    exact: true
  });
  await trigger.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('button', {
    name: '确认生成第2轮分组',
    exact: true
  })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.goto('/#/training?trainingId=' + b.trainingId);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await completeRound(page, b.trainingId);
  await page.goto('/#/training?trainingId=' + b.trainingId);
  await expect(page.getByRole('button', { name: /01 第1轮 · 全体学生 已完成/ })).toBeVisible();
  await trigger.click();
  await expect(page.getByLabel('晋级人数', {
    exact: true
  })).toHaveValue('1');
  await expect(page.getByRole('button', {
    name: '确认生成第2轮分组',
    exact: true
  })).toBeEnabled();
  await page.getByRole('button', {
    name: '确认生成第2轮分组',
    exact: true
  }).click();
  await expect(page.getByRole('button', {
    name: /02 第2轮/
  })).toBeVisible();
  await page.getByRole('button', {
    name: /01 第1轮/
  }).click();
  await page.getByRole('button', {
    name: '查看第2轮',
    exact: true
  }).click();
  await expect(page.getByRole('button', {
    name: /02 第2轮/
  })).toHaveClass(/active|selected/);
});
test('viewer cannot create promotion', async ({
  page
}) => {
  await login(page);
  const a = await createTraining(page, 1);
  await page.getByRole('button', {
    name: '退出登录',
    exact: true
  }).click();
  await login(page, 'viewer');
  await page.goto('/#/training?trainingId=' + a.trainingId);
  await expect(page.getByRole('heading', {
    name: '轮次与分组',
    exact: true
  })).toBeVisible();
  await expect(page.getByRole('button', {
    name: '选出下一轮参赛学生',
    exact: true
  })).toHaveCount(0);
});
