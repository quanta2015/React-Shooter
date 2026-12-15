import { test, expect, login, api, createTraining, publishMessages } from "./support/app";
test("start dialog cannot follow browser history to a different training", async ({ page }) => {
  await login(page);
  const a = await createTraining(page, 1),
    b = await createTraining(page, 1);
  await page.goto("/#/live?trainingId=" + a.trainingId);
  await page.getByRole("button", { name: "开始接收成绩", exact: true }).click();
  await page.getByLabel("已在靶机完成清零，并核对学生与靶位").check();
  await page.evaluate((id) => {
    window.location.hash = "/live?trainingId=" + id;
  }, b.trainingId);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await api(page, "/trainings/" + b.trainingId + "/snapshot")).actualReception).toBe(null);
});
test("older exceptions and collision payload remain accessible; claim selection clears on scope change", async ({
  page
}) => {
  await login(page);
  const a = await createTraining(page, 1),
    b = await createTraining(page, 1),
    messages = Array.from({ length: 51 }, (_, i) => ({
      lane: 1,
      num: 1,
      score: 7.6,
      shootingTime: new Date().toISOString(),
      deviceId: "REVIEW-SYNTHETIC",
      scoreId: "review-" + crypto.randomUUID(),
      playerName: i === 0 ? "ORIGINAL_PLAYER" : "synthetic"
    }));
  await publishMessages([...messages, { ...messages[0], playerName: "CHANGED_PLAYER" }]);
  await expect
    .poll(async () => (await api(page, "/exceptions?page=2")).rows.length)
    .toBeGreaterThan(0);
  await page.goto("/#/settings?trainingId=" + a.trainingId);
  await page.getByRole("button", { name: "下一页异常", exact: true }).click();
  await page.getByRole("button", { name: "查看并核对", exact: true }).last().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/CHANGED_PLAYER/)).toBeVisible();
  const snap = await api(page, "/trainings/" + a.trainingId + "/snapshot");
  await dialog.getByLabel("目标学生").selectOption(snap.viewed.assignments[0].id);
  await dialog.getByLabel("认领原因").fill("管理员核对");
  await dialog.getByLabel("选择训练").selectOption(b.trainingId);
  await expect(dialog.getByLabel("目标学生")).toHaveValue("");
  await expect(
    dialog.getByRole("button", { name: "确认认领原始成绩", exact: true })
  ).toBeDisabled();
});
