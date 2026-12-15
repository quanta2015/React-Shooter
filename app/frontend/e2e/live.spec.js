import { test, expect, login, api, createTraining, completeRound } from "./support/app";
test("live partitions actual lanes; incomplete group cannot advance; viewing another group preserves actual reception", async ({
  page
}) => {
  await login(page);
  const r = await createTraining(page);
  await page.goto("/#/live?trainingId=" + r.trainingId);
  await expect(page.getByRole("heading", { name: "现场成绩", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "步枪区" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "手枪区" })).toBeVisible();
  await expect(page.getByRole("button", { name: "下一组", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "开始接收成绩", exact: true }).click();
  await page.getByLabel("已在靶机完成清零，并核对学生与靶位").check();
  await page.getByRole("button", { name: "确认开始", exact: true }).click();
  await expect(page.getByText("实际接收：第1轮 / 第1组 · 接收中")).toBeVisible();
  await page.getByRole("button", { name: /第 2 组/ }).click();
  await expect(page.getByText("实际接收：第1轮 / 第1组 · 接收中")).toBeVisible();
  await expect(page.getByRole("button", { name: "开始接收成绩", exact: true })).toBeDisabled();
  await page.reload();
  await expect(page.getByText("实际接收：第1轮 / 第1组 · 接收中")).toBeVisible();
  const s = await api(page, "/trainings/" + r.trainingId + "/snapshot");
  await api(page, "/groups/" + s.actualReception.groupId + "/pause", {
    expectedRevision: s.actualReception.revision
  });
  await completeRound(page, r.trainingId);
});
