import {test,expect,login,api,createTraining} from './support/app';
test('phone Guest controls another Guest display without sharing a dialog or reception scope',async({page,browser})=>{
 await login(page);const training=await createTraining(page,15);await createTraining(page,1);
 await api(page,'/viewers',{username:'phone_guest',password:'Phone-pass-123',role:'guest'});
 await api(page,'/viewers',{username:'display_guest',password:'Phone-pass-123',role:'guest'});
 const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const desktop=await browser.newContext({viewport:{width:1920,height:1080}});
 const phone=await mobile.newPage(),screen=await desktop.newPage();
 async function signIn(p,username){await p.goto('http://127.0.0.1:3167/#/login');await p.getByLabel('用户名',{exact:true}).fill(username);await p.getByLabel('密码',{exact:true}).fill('Phone-pass-123');await p.getByRole('button',{name:'登录',exact:true}).click();}
 try{
 await signIn(phone,'phone_guest');await expect(phone).toHaveURL(/guest\/control$/);
 await signIn(screen,'display_guest');await expect(screen).toHaveURL(/#\/live$/);
 const expectedName=(await api(page,'/trainings')).rows.find(t=>t.id===training.trainingId).name;
 await phone.getByRole('button',{name:'选择训练',exact:true}).click();
 await phone.getByRole('dialog',{name:'选择训练',exact:true}).getByRole('button',{name:expectedName,exact:true}).click();
 await expect(phone.locator('.control-summary strong')).toHaveText(expectedName);
 await expect(screen.locator('.guest-heading h1')).toHaveText(expectedName,{timeout:1500});
 await expect(screen.locator('.guest-context')).toContainText('第 1 组');
 await phone.getByRole('button',{name:'开始接收成绩',exact:true}).click();
 await expect(phone.getByRole('dialog')).toBeVisible();await expect(screen.getByRole('dialog')).toHaveCount(0);
 await expect(phone.getByRole('button',{name:'确认开始',exact:true})).toBeDisabled();
 await phone.getByRole('checkbox').check();await phone.getByRole('button',{name:'确认开始',exact:true}).click();
 await expect(phone.getByRole('button',{name:'暂停接收',exact:true})).toBeVisible();
 await expect(phone.getByRole('button',{name:'开始接收成绩',exact:true})).toHaveCount(0);
 await phone.getByRole('button',{name:'暂停接收',exact:true}).click();
 await expect(phone.getByRole('status')).toHaveText('已暂停');
 await phone.getByRole('button',{name:'恢复接收',exact:true}).click();
 await expect(phone.getByRole('button',{name:'暂停接收',exact:true})).toBeVisible();
 await phone.getByRole('button',{name:'组别',exact:true}).click();
 await phone.getByRole('dialog',{name:'组别',exact:true}).getByRole('button',{name:'第 2 组',exact:true}).click();
 await expect(screen.locator('.guest-context')).toContainText('第 2 组',{timeout:1500});
 await expect(phone.locator('.reception-controls')).toContainText('第1组');
 await expect(phone.getByRole('button',{name:'开始接收成绩',exact:true})).toBeDisabled();
 await screen.reload();await expect(screen.locator('.guest-context')).toContainText('第 2 组');
 await mobile.close();await expect(screen.locator('.guest-context')).toContainText('第 2 组');
 }finally{await mobile.close();await desktop.close();}
});

test("Guest phone fits small screens and confirms the next group in a sheet", async ({ page }) => {
  const training = { id: "10", name: "校园射击训练" };
  const group = { id: "31", groupNo: 1, status: "completed", revision: 2 };
  const data = {
    selection: { trainingId: "10", roundId: "12", groupId: "31", revision: 3 },
    selectedTraining: training, trainings: { rows: [training], total: 1 },
    rounds: [{ id: "10", roundNo: 1 }, { id: "12", roundNo: 2 }],
    selectedGroup: group, groups: [group, { id: "32", groupNo: 2, status: "waiting" }],
    mqtt: { ready: true }, completed: 14, participants: 14
  };
  await page.route("**/api/auth/me", route => route.fulfill({ json: { data: { user: { role: "guest" } } } }));
  await page.route("**/api/guest/events", route => route.fulfill({ status: 503 }));
  await page.route("**/api/guest/control?*", route => route.fulfill({ json: { data } }));
  await page.goto("/#/guest/control");
  await expect(page.getByRole("progressbar", { name: "完成人数" })).toHaveAttribute("aria-valuenow", "14");
  for (const [width, height] of [[390, 844], [375, 750], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole("button", { name: "下一组" })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.getByRole("button", { name: "轮次", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "轮次", exact: true });
  await expect(picker.getByRole("button", { name: "第 2 轮", exact: true })).toHaveAttribute("aria-pressed", "true");
  await picker.getByRole("button", { name: "关闭选择" }).click();
  await expect(picker).not.toBeVisible();
  await page.getByRole("button", { name: "组别", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("恢复接收", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "下一组" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("第2轮 · 第2组");
  await expect(sheet.getByRole("button", { name: "确认切换" })).toBeDisabled();
  await sheet.getByRole("checkbox").check();
  await expect(sheet.getByRole("button", { name: "确认切换" })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await page.getByRole("button", { name: "下一组" }).click();
  await expect(sheet.getByRole("checkbox")).not.toBeChecked();
  await sheet.getByRole("button", { name: "返回检查" }).click();
  await expect(sheet).toHaveCount(0);
});
