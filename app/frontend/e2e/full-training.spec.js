import { test, expect, login, createTraining, completeRound, api } from "./support/app";
test("40 students complete two independent rounds over real MQTT and manual switching", async ({
  page
}) => {
  await login(page);
  const r = await createTraining(page, 40);
  await completeRound(
    page,
    r.trainingId,
    r.roundId,
    (p) => 10 - (Number(p.student.externalId) % 40) / 10
  );
  const first = await api(page, "/rounds/" + r.roundId + "/rankings");
  expect(first.rows).toHaveLength(40);
  expect(first.official).toBe(true);
  await page.goto("/#/training?trainingId=" + r.trainingId);
  await page.getByRole("button", {name:"选出下一轮参赛学生",exact:true}).click();
  await expect(page.getByRole("button", { name: "确认生成第2轮分组", exact: true })).toBeEnabled();
  await page.screenshot({ path: "test-results/first-round-ranking.png", fullPage: true });
  await page.getByRole("button", { name: "确认生成第2轮分组", exact: true }).click();
  await expect(page.getByRole("heading", { name: "轮次与分组", exact: true })).toBeVisible();
  await page.screenshot({ path: "test-results/second-round-groups.png", fullPage: true });
  const snap = await api(page, "/trainings/" + r.trainingId + "/snapshot");
  const second = snap.rounds.find((x) => x.roundNo === 2);
  expect((await api(page, "/rounds/" + second.id + "/rankings")).incomplete).toHaveLength(10);
  await completeRound(page, r.trainingId, second.id, 8.8);
  expect((await api(page, "/rounds/" + r.roundId + "/rankings")).rows).toEqual(first.rows);
  const final = await api(page, "/rounds/" + second.id + "/rankings");
  expect(final.rows.every((x) => x.totalTenths === 880)).toBe(true);
  await page.goto("/#/live?trainingId=" + r.trainingId + "&roundId=" + second.id);
  await expect(page.getByText("10/10 发", { exact: true })).toHaveCount(10);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: "test-results/live-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 768, height: 1000 });
  await page.screenshot({ path: "test-results/live-tablet.png", fullPage: true });
});
