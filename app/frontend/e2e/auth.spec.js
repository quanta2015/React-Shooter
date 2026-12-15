import { test, expect, login } from "./support/app";
test("JWT restores after reload and forged local role never elevates viewer", async ({ page }) => {
  await login(page);
  await page.reload();
  await expect(page.getByRole("heading", { name: "学生与训练", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "退出登录" }).click();
  await login(page, "viewer");
  await page.evaluate(() => localStorage.setItem("APP_USER", JSON.stringify({ role: "admin" })));
  await page.reload();
  await expect(page.getByRole("button", { name: "新建训练", exact: true })).toHaveCount(0);
  await page.goto("/#/settings");
  await expect(page.getByRole("heading", { name: "学生与训练", exact: true })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("AUTH_TOKEN", "tampered"));
  await page.reload();
  await expect(page.getByRole("button", { name: "登录", exact: true })).toBeVisible();
});
