# 随机射击成绩生成器

脚本：`app/backend/scripts/generate-scores.js`。需要Node.js24.22.1及已安装的backend依赖。不直接写数据库；通过系统HTTP接口读取现场接收组，通过MQTT QoS1发送与app/backend/scripts/mqtt-score.js相同字段的消息，再查询HTTP快照确认入库。

## 准备

在系统中建立测试训练、导入名单并分组。管理员在现场成绩页点击“开始接收成绩”，并确认测试场景清零。后端必须显示MQTT订阅就绪。生成器不会替你开始接收、恢复、切组或创建复赛。

在 `app/backend` 下配置测试账号和MQTT地址，可通过环境变量或该目录的 `.env` 提供：

```dotenv
TEST_API_URL=http://127.0.0.1:3000
TEST_ADMIN_USER=你的管理员用户名
TEST_ADMIN_PASSWORD=你的管理员密码
MQTT_URL=mqtt://127.0.0.1:1883
MQTT_USERNAME=
MQTT_PASSWORD=
```

也可以只设置 `TEST_API_TOKEN` 为有效管理员Bearer令牌（仅令牌本身，不带Bearer前缀），替代用户名和密码。生成器不会打印密码、令牌或学生证件号。

MQTT_URL必须与系统实际订阅的Broker相同；如果系统设置页保存过连接配置，手动填写对应地址和凭据。请使用专门的测试训练：发送的成绩会作为该训练的正式测试成绩入库。

## 先预览，再发送

```sh
cd app/backend
node scripts/generate-scores.js
node scripts/generate-scores.js --send
```

默认只预览实际接收组的靶位、剩余发数和一条样例，不连接Broker。`--send` 才发布；一次只处理启动时的接收组。每条消息的设备ID以SIMULATOR开头，选手字段固定SIMULATOR，不读取学生身份信息。

常用配置：

```sh
# 每发间隔500毫秒，随机7.0至10.9环
node scripts/generate-scores.js --send --interval 500 --min 7 --max 10.9

# 20%的消息按相同ScoreID和内容再次投递，测试持久去重
node scripts/generate-scores.js --send --duplicate-rate 0.2

# 指定API与Broker；使用环境变量中的凭据
node scripts/generate-scores.js --api http://127.0.0.1:3000 --broker mqtt://127.0.0.1:1883 --send
```

参数：`--interval` 默认300毫秒，范围0–60000；`--min/--max` 默认0/10.9，最多一位小数；`--duplicate-rate` 默认0，范围0–1；`--channel` 默认m10，产生主题2021/m10/cu/真实靶号/display；`--training-id` 可指定初始查询训练，实际发送仍严格使用全场接收组。

## 行为

- 只给当前组已分配靶位生成成绩；步枪1–8，手枪9–14，各按原枪种生成项目名。
- 按真实发次1–10补齐尚未接收的发次，不覆盖已有成绩。0环计入有效发数。
- 环数为0–109整数十分之一环后转换一位小数；坐标围绕中心随机分布，便于观察弹着点，不代表真实靶机标定。
- 每条生成UUID ScoreID、SIMULATOR靶机ID及当前ISO时间；retain=false，不发送清零或设备控制命令。
- 每发发送前重新核对实际组和窗口；暂停、切组、恢复产生新窗口或MQTT掉线即停止。不跟随新组继续发送。
- 等待后端最多约5秒确认该发次入库，再发送下一发；遇到异常停止并提示检查异常消息列表。MQTT发布成功本身不等于已入库。
- Ctrl+C停止。已经入库的成绩保留；再次运行会从剩余发次继续。

一组完成后，管理员在系统切换下一组并点击开始接收，再运行本命令。复赛同样适用，不累加上一轮分数。

若生成器与后端不在同一机器，需同步时钟，否则设备时间可能被窗口规则隔离。避免真实靶机与生成器同时为同一组发送成绩。
