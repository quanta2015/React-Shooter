export { test, expect } from "@playwright/test";
export async function login(page, role = "admin") {
  await page.goto("/#/login");
  await page.getByLabel("用户名", { exact: true }).fill("browser_" + role);
  await page.getByLabel("密码", { exact: true }).fill("Browser-pass-123");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await page.getByRole("heading", { name: "学生与训练", exact: true }).waitFor();
}
export function roster(count) {
  return Buffer.from(
    "\ufeff组织,用户ID,姓名,性别,年龄,班级,年级\n" +
      Array.from(
        { length: count },
        (_, i) => `示例学校,00${i + 1},学生${i + 1},男,14,一班,八年级`
      ).join("\n")
  );
}
export async function api(page, path, body) {
  const result = await page.request[body === undefined ? "get" : "post"]("/api" + path, {
    headers: {
      Authorization: "Bearer " + (await page.evaluate(() => sessionStorage.getItem("AUTH_TOKEN")))
    },
    ...(body === undefined ? {} : { data: body })
  });
  if (!result.ok()) throw Error(await result.text());
  return (await result.json()).data;
}
export async function createTraining(page, count = 15, mode = "mixed", rosterBuffer = roster(count), grouped = true) {
  const r = await api(page, "/trainings", { name: "浏览器训练" + Date.now(), mode });
  const auth = {
    Authorization: "Bearer " + (await page.evaluate(() => sessionStorage.getItem("AUTH_TOKEN")))
  };
  const preview = await page.request.post("/api/trainings/" + r.trainingId + "/imports/preview", {
    headers: auth,
    multipart: { file: { name: "students.csv", mimeType: "text/csv", buffer: rosterBuffer } }
  });
  const p = (await preview.json()).data;
  await api(page, "/trainings/" + r.trainingId + "/imports/" + p.id + "/commit", {});
  if (grouped) await api(page, "/rounds/" + r.roundId + "/regroup", { mode, expectedRevision: 1 });
  return r;
}
export async function completeRound(page, trainingId, roundId = trainingId, score = 10) {
  const { createRequire } = await import("node:module"),
    require = createRequire(import.meta.url),
    mqtt = require("../../../backend/node_modules/mqtt"),
    { readFile } = await import("node:fs/promises");
  const { url } = JSON.parse(await readFile("/tmp/shooter-browser-broker.json", "utf8"));
  const client = mqtt.connect(url, { reconnectPeriod: 0 });
  await new Promise((r, j) => {
    client.once("connect", r);
    client.once("error", j);
  });
  try {
    let initial = await api(page, "/trainings/" + trainingId + "/snapshot?roundId=" + roundId);
    for (const g of initial.groups) {
      if (g.groupNo > 1) {
        const previous = initial.groups.find((x) => x.groupNo === g.groupNo - 1);
        const prevSnapshot = await api(
          page,
          "/trainings/" + trainingId + "/snapshot?roundId=" + roundId + "&groupId=" + previous.id
        );
        await api(page, "/groups/" + previous.id + "/next", {
          cleared: true,
          expectedRevision: prevSnapshot.viewed.group.revision
        });
      }
      let s = await api(
        page,
        "/trainings/" + trainingId + "/snapshot?roundId=" + roundId + "&groupId=" + g.id
      );
      if (s.viewed.group.status === "completed") continue;
      await api(
        page,
        "/groups/" + g.id + "/" + (s.viewed.group.status === "paused" ? "resume" : "start"),
        { cleared: true, expectedRevision: s.viewed.group.revision }
      );
      for (const p of s.viewed.assignments)
        for (let num = 1; num <= 10; num++) {
          if (p.shots.some((x) => x.shotNo === num)) continue;
          const payload = {
            lane: p.lane,
            num,
            score: typeof score === "function" ? score(p, num) : score,
            x: 2,
            y: 3,
            projectInfo: {
              matchProjectName: p.gun === "rifle" ? "男子10米气步枪" : "男子10米气手枪"
            },
            deviceId: "BROWSER-SYNTHETIC-" + p.lane,
            shootingTime: new Date().toISOString(),
            scoreId: crypto.randomUUID()
          };
          await new Promise((r, j) =>
            client.publish(
              "2021/m10/cu/" + p.lane + "/display",
              JSON.stringify(payload),
              { qos: 1 },
              (e) => (e ? j(e) : r())
            )
          );
        }
      for (let i = 0; i < 200; i++) {
        s = await api(
          page,
          "/trainings/" + trainingId + "/snapshot?roundId=" + roundId + "&groupId=" + g.id
        );
        if (s.viewed.group.status === "completed") break;
        await new Promise((r) => setTimeout(r, 20));
      }
      if (s.viewed.group.status !== "completed") throw Error("broker scoring not completed");
    }
  } finally {
    await new Promise((r) => client.end(true, {}, r));
  }
}
export async function publishMessages(messages) {
  const { createRequire } = await import("node:module"),
    require = createRequire(import.meta.url),
    mqtt = require("../../../backend/node_modules/mqtt"),
    { readFile } = await import("node:fs/promises");
  const { url } = JSON.parse(await readFile("/tmp/shooter-browser-broker.json", "utf8"));
  const client = mqtt.connect(url, { reconnectPeriod: 0 });
  await new Promise((r, j) => {
    client.once("connect", r);
    client.once("error", j);
  });
  try {
    for (const payload of messages)
      await new Promise((r, j) =>
        client.publish(
          "2021/m10/cu/" + payload.lane + "/display",
          JSON.stringify(payload),
          { qos: 1 },
          (e) => (e ? j(e) : r())
        )
      );
  } finally {
    await new Promise((r) => client.end(true, {}, r));
  }
}
