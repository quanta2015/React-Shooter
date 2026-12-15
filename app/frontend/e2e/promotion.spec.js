import { test, expect, login, createTraining, completeRound } from "./support/app";
test("promotion preview uses entire round and exact tie selection; second round has zero shots", async ({
  page
}) => {
  await login(page);
  const r = await createTraining(page, 21);
  await completeRound(page, r.trainingId);
  await page.goto("/#/training?trainingId=" + r.trainingId);
  await expect(page.getByRole("heading", { name: "轮次与分组", exact: true })).toBeVisible();
  await page.getByRole("button", {name:"选出下一轮参赛学生",exact:true}).click();
  await page.getByLabel("晋级人数").fill("20");
  await expect(page.getByText("同分边界：需从 21 人中选择 20 人")).toBeVisible();
  await page.getByLabel("晋级人数").fill("10");
  await expect(page.getByText("同分边界：需从 21 人中选择 10 人")).toBeVisible();
  await expect(page.getByRole("button", { name: "确认生成第2轮分组", exact: true })).toBeDisabled();
  for (let i = 0; i < 10; i++) await page.getByRole("checkbox", { name: /晋级/ }).nth(i).check();
  await expect(
    page.locator(".promotion-panel").getByRole("cell", { name: "学生1", exact: true })
  ).toBeVisible();
  await page.getByLabel("同分选择原因").fill("现场管理员确认晋级学生");
  await page.getByRole("button", { name: "确认生成第2轮分组", exact: true }).click();
  await expect(page.getByRole("heading", { name: "轮次与分组", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /02 第2轮/ })).toBeVisible();
  await expect(page.locator(".student-source").first()).toBeVisible();
  await page.getByRole("link", { name: "现场成绩", exact: true }).click();
  await expect(page.getByText("0/10 发", { exact: true })).toHaveCount(10);
  await page.getByLabel("查看轮次").selectOption(r.roundId);
  await expect(page.getByText("10/10 发", { exact: true })).toHaveCount(14);
});
