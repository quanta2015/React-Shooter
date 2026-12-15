const { randomUUID } = require("node:crypto");
const mqtt = require("mqtt");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function planShots(snapshot) {
  const a = snapshot.actualReception,
    v = snapshot.viewed;
  if (
    !a ||
    a.state !== "running" ||
    a.groupId !== v.groupId ||
    a.roundId !== v.roundId ||
    !snapshot.mqtt.ready ||
    !v.group?.windowId
  )
    throw Error("现场没有订阅就绪且正在接收的分组，请先在系统中开始接收成绩");
  const plan = [];
  for (let shotNo = 1; shotNo <= 10; shotNo++)
    for (const p of v.assignments)
      if (!p.shots.some((s) => s.shotNo === shotNo))
        plan.push({ assignmentId: p.id, lane: p.lane, gun: p.gun, shotNo });
  return plan;
}
function makeMessage(
  shot,
  { min = 0, max = 109, random = Math.random, now = Date.now, channel = "m10" } = {}
) {
  const tenths = min + Math.floor(random() * (max - min + 1));
  const radius = (109 - tenths) * (shot.gun === "pistol" ? 0.65 : 0.25),
    angle = random() * 2 * Math.PI;
  return {
    topic: `2021/${channel}/cu/${shot.lane}/display`,
    payload: {
      lane: shot.lane,
      num: shot.shotNo,
      score: tenths / 10,
      x: Number((Math.cos(angle) * radius).toFixed(2)),
      y: Number((Math.sin(angle) * radius).toFixed(2)),
      projectInfo: { matchProjectName: shot.gun === "rifle" ? "10米气步枪" : "10米气手枪" },
      playerName: "SIMULATOR",
      deviceId: "SIMULATOR-LANE-" + shot.lane,
      shootingTime: new Date(now()).toISOString(),
      scoreId: randomUUID()
    }
  };
}
function createApi({ url, token }) {
  return async (path, body) => {
    const r = await fetch(new URL("/api" + path, url), {
      method: body ? "POST" : "GET",
      headers: {
        ...(token ? { Authorization: "Bearer " + token } : {}),
        "Content-Type": "application/json"
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000)
    });
    const d = await r.json();
    if (!r.ok) throw Error(`API ${r.status}: ${d.message || "请求失败"}`);
    return d.data;
  };
}
async function currentSnapshot(api, trainingId) {
  if (!trainingId) {
    const list = await api("/trainings");
    trainingId = list.rows[0]?.id;
    if (!trainingId) throw Error("没有训练，请先导入名单并分组");
  }
  const first = await api("/trainings/" + trainingId + "/snapshot");
  const active = first.actualReception;
  if (!active || active.state !== "running") throw Error("请先在现场成绩页面选择分组并开始接收");
  return api(
    `/trainings/${active.trainingId}/snapshot?roundId=${active.roundId}&groupId=${active.groupId}`
  );
}
async function generate({
  api,
  broker,
  username,
  password,
  trainingId,
  send = false,
  interval = 300,
  min = 0,
  max = 109,
  duplicateRate = 0,
  channel = "m10",
  log = console.log,
  signal
}) {
  const snapshot = await currentSnapshot(api, trainingId),
    plan = planShots(snapshot),
    group = snapshot.viewed.group,
    round = snapshot.viewed.roundId,
    training = snapshot.training.id;
  log(
    `训练：${snapshot.training.name}；第${snapshot.rounds.find((r) => r.id === round).roundNo}轮 / 第${group.groupNo}组；${snapshot.viewed.assignments.length}名学生；待发送${plan.length}发`
  );
  if (!send) {
    log("预览模式：未连接MQTT、未发送成绩。添加 --send 才实际发布。");
    log(
      JSON.stringify(
        {
          lanes: snapshot.viewed.assignments.map((p) => p.lane),
          sample: plan.length ? makeMessage(plan[0], { min, max, channel }) : null
        },
        null,
        2
      )
    );
    return { planned: plan.length, sent: 0 };
  }
  if (!broker) throw Error("实际发送必须指定 --broker 或 MQTT_URL，并与后端订阅的Broker一致");
  if (!plan.length) return { planned: 0, sent: 0 };
  const client = mqtt.connect(broker, {
    username: username || undefined,
    password: password || undefined,
    clientId: "shooting-simulator-" + randomUUID(),
    clean: true,
    reconnectPeriod: 0,
    connectTimeout: 10000,
    protocolVersion: 4
  });
  let failure;
  client.on("error", (e) => {
    failure = e;
  });
  let sent = 0;
  const publish = (message) =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(Error("已停止"));
      if (failure || !client.connected) return reject(Error("MQTT连接已断开"));
      client.publish(
        message.topic,
        JSON.stringify(message.payload),
        { qos: 1, retain: false },
        (e) => (e ? reject(e) : resolve())
      );
    });
  const read = () => api(`/trainings/${training}/snapshot?roundId=${round}&groupId=${group.id}`);
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("MQTT连接超时")), 11000);
      client.once("connect", () => {
        clearTimeout(timer);
        resolve();
      });
      client.once("error", () => {
        clearTimeout(timer);
        reject(Error("MQTT连接失败，请核对地址和凭据"));
      });
    });
    for (const shot of plan) {
      if (signal?.aborted) throw Error("已停止");
      const fresh = await read();
      if (
        fresh.actualReception?.groupId !== group.id ||
        fresh.actualReception.state !== "running" ||
        fresh.viewed.group.windowId !== group.windowId ||
        !fresh.mqtt.ready
      )
        throw Error("现场接收组、接收窗口或MQTT状态已改变，停止发送，不自动切组");
      const participant = fresh.viewed.assignments.find((p) => p.id === shot.assignmentId);
      if (!participant) throw Error("分组名单已改变");
      if (participant.shots.some((s) => s.shotNo === shot.shotNo)) continue;
      const message = makeMessage(shot, { min, max, channel });
      await publish(message);
      if (Math.random() < duplicateRate) await publish(message);
      let accepted = false;
      for (let i = 0; i < 50; i++) {
        if (signal?.aborted) throw Error("已停止");
        const check = await read(),
          saved = check.viewed.assignments
            .find((p) => p.id === shot.assignmentId)
            ?.shots.find((s) => s.shotNo === shot.shotNo);
        if (saved) {
          if (saved.scoreTenths !== Math.round(message.payload.score * 10))
            throw Error("该发次已有其他成绩，停止测试");
          accepted = true;
          break;
        }
        if (
          check.actualReception?.state !== "running" ||
          check.viewed.group.windowId !== group.windowId
        )
          break;
        await sleep(100);
      }
      if (!accepted) throw Error("后端未确认该发成绩，请检查异常消息和设备时钟，已停止发送");
      sent++;
      log(
        `${String(shot.lane).padStart(2, "0")}号靶 第${shot.shotNo}发 ${message.payload.score.toFixed(1)}环 ✓`
      );
      if (interval) await sleep(interval);
    }
    log(`完成：后端已确认${sent}发。本程序不切换下一组、不创建复赛。`);
    return { planned: plan.length, sent };
  } finally {
    await new Promise((resolve) => client.end(true, {}, resolve));
  }
}
function options(args, env = process.env) {
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (["--send", "--help"].includes(key)) {
      opts[key.slice(2)] = true;
      continue;
    }
    if (
      ![
        "--api",
        "--broker",
        "--training-id",
        "--interval",
        "--min",
        "--max",
        "--duplicate-rate",
        "--channel"
      ].includes(key) ||
      args[i + 1] === undefined
    )
      throw Error("未知或缺少参数：" + key);
    opts[key.slice(2)] = args[++i];
  }
  const min = Number(opts.min ?? 0),
    max = Number(opts.max ?? 10.9),
    interval = Number(opts.interval ?? 300),
    rate = Number(opts["duplicate-rate"] ?? 0);
  if (
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    min < 0 ||
    max > 10.9 ||
    min > max ||
    !/^\d+(\.\d)?$/.test(String(min)) ||
    !/^\d+(\.\d)?$/.test(String(max)) ||
    !Number.isInteger(interval) ||
    interval < 0 ||
    interval > 60000 ||
    !Number.isFinite(rate) ||
    rate < 0 ||
    rate > 1
  )
    throw Error("分数范围0–10.9（最多一位小数），interval为0–60000毫秒，duplicate-rate为0–1");
  const channel = opts.channel || "m10";
  if (!/^[\w-]+$/.test(channel)) throw Error("channel格式错误");
  return {
    ...opts,
    url: opts.api || env.TEST_API_URL || "http://127.0.0.1:3000",
    broker: opts.broker || env.MQTT_URL,
    username: env.MQTT_USERNAME,
    password: env.MQTT_PASSWORD,
    trainingId: opts["training-id"],
    interval,
    min: Math.round(min * 10),
    max: Math.round(max * 10),
    duplicateRate: rate,
    channel
  };
}
async function main() {
  require("dotenv").config();
  const opts = options(process.argv.slice(2));
  if (opts.help) {
    console.log(
      "用法：node scripts/generate-scores.js [--api http://127.0.0.1:3000] [--broker mqtt://127.0.0.1:1883] [--send] [--interval 300] [--min 0 --max 10.9] [--duplicate-rate 0.1]\n认证：TEST_API_TOKEN 或 TEST_ADMIN_USER + TEST_ADMIN_PASSWORD。默认仅预览。"
    );
    return;
  }
  let token = process.env.TEST_API_TOKEN;
  if (!token) {
    if (!process.env.TEST_ADMIN_USER || !process.env.TEST_ADMIN_PASSWORD)
      throw Error("请设置 TEST_API_TOKEN，或 TEST_ADMIN_USER 和 TEST_ADMIN_PASSWORD");
    const data = await createApi(opts)("/auth/login", {
      username: process.env.TEST_ADMIN_USER,
      password: process.env.TEST_ADMIN_PASSWORD
    });
    token = data.token;
  }
  const api = createApi({ ...opts, token }),
    me = await api("/auth/me");
  if (me.user.role !== "admin") throw Error("请使用管理员测试账号");
  const controller = new AbortController();
  process.once("SIGINT", () => controller.abort());
  await generate({ ...opts, api, signal: controller.signal });
}
if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
module.exports = { planShots, makeMessage, createApi, generate, options };
