import { test, expect, login, roster } from "./support/app";
test("creates training, previews roster then groups mixed40 as14/14/12 with real pistol lanes", async ({
  page
}) => {
  await login(page);
  await page.getByRole("button", { name: "新建训练", exact: true }).click();
  await page.getByLabel("训练名称").fill("浏览器40人训练");
  await page.getByRole("button", { name: "创建训练", exact: true }).click();
  await page
    .getByLabel("上传学生名单")
    .setInputFiles({ name: "students.csv", mimeType: "text/csv", buffer: roster(40) });
  await expect(page.getByText("预览通过 · 40 名学生")).toBeVisible();
  await expect(
    page.locator(".preview").getByRole("cell", { name: "学生1", exact: true })
  ).toBeVisible();
  await page.getByRole("button", { name: "确认导入", exact: true }).click();
  await page.getByRole("link", { name: "轮次与分组", exact: true }).click();
  await page.getByRole("button", { name: "生成第一轮分组", exact: true }).click();
  await expect(page.getByRole('tab',{name:/第 1 组 · 14 人/})).toBeVisible();
  await page.getByRole('tab',{name:/第 2 组 · 14 人/}).click();
  await expect(page.locator('.student-tag')).toHaveCount(14);
  await expect(page.locator('.group-gun.pistol .student-lane').filter({hasText:/^14$/})).toHaveCount(1);
  await page.getByRole('tab',{name:/第 3 组 · 12 人/}).click();
  await expect(page.locator('.student-tag')).toHaveCount(12);
});
