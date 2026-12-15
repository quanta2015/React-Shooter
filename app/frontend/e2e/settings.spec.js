import { test, expect, login, api } from "./support/app";
test("admin creates and disables viewer account; MQTT settings do not display saved password", async ({
  page
}) => {
  await login(page);
  await page.getByRole("link", { name: "系统设置", exact: true }).click();
  await expect(page.getByRole("heading", { name: "系统设置", exact: true })).toBeVisible();
  await page.getByLabel("用户名", { exact: true }).fill("review_" + Date.now());
  await page.getByLabel("初始密码").fill("Viewer-pass-123");
  await page.getByRole("button", { name: "创建账号", exact: true }).click();
  await expect(page.getByText("账号已创建")).toBeVisible();
  await page.getByRole("button", { name: "停用", exact: true }).last().click();
  await expect(page.getByRole("button", { name: "启用", exact: true })).toBeVisible();
  await expect(page.getByLabel("MQTT密码")).toHaveValue("");
  await expect(page.getByText("只有场地空闲时可以修改 MQTT 配置。")).toBeVisible();
});

test('admin creates Guest and Guest logs in directly to the live display', async ({page}) => {
  const { createTraining } = await import('./support/app');
  await login(page);
  const created=await createTraining(page,14);
  const control=await api(page,'/guest/control');
  const authToken=await page.evaluate(()=>sessionStorage.getItem('AUTH_TOKEN'));
  const selection=await page.request.put('/api/guest/control/selection',{headers:{Authorization:'Bearer '+authToken},data:{trainingId:created.trainingId,expectedRevision:control.selection.revision}});
  expect(selection.ok()).toBeTruthy();
  await page.getByRole('link',{name:'系统设置',exact:true}).click();
  const username='guest_'+Date.now();
  await page.getByLabel('用户名',{exact:true}).fill(username);
  await page.getByLabel('初始密码').fill('Guest-pass-123');
  await page.getByLabel('角色',{exact:true}).selectOption('guest');
  await page.getByRole('button',{name:'创建账号',exact:true}).click();
  await expect(page.getByText('账号已创建')).toBeVisible();
  await expect(page.getByRole('row').filter({hasText:username})).toContainText('Guest · 现场大屏');
  await page.getByRole('button',{name:'退出登录',exact:true}).click();
  await expect(page.getByRole('heading',{name:'登录靶场训练台',exact:true})).toBeVisible();
  await page.getByLabel('用户名',{exact:true}).fill(username);
  await page.getByLabel('密码',{exact:true}).fill('Guest-pass-123');
  await page.getByRole('button',{name:'登录',exact:true}).click();
  await expect(page).toHaveURL(/#\/live$/);
  await expect(page.locator('.guest-lane')).toHaveCount(14);
  await expect(page.locator('.topbar')).toHaveCount(0);
  const token=await page.evaluate(()=>sessionStorage.getItem('AUTH_TOKEN'));
  const denied=await page.request.get('/api/trainings',{headers:{Authorization:'Bearer '+token}});
  expect(denied.status()).toBe(403);
  await page.reload();
  await expect(page.locator('.guest-lane')).toHaveCount(14);
  await page.getByRole('button',{name:'退出',exact:true}).click();
  await expect(page.getByRole('button',{name:'登录',exact:true})).toBeVisible();
});
