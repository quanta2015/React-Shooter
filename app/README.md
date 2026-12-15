# 靶场训练台

学生名单导入、现场靶位记分、独立轮次排名与前 N 名复赛的局域网应用。业务源码在本目录，项目入口和目录说明见 [项目 README](../README.md)。

## 已实现的业务

- 管理员与只读浏览账号。JWT有效期2小时；退出、改密码、停用使该账号全部旧令牌失效。不建登录会话表。
- 先新建训练，再确认一份CSV/XLSX名单；不建导入批次表。错误预览不能提交，确认导入原子执行，相同预览重试幂等。
- 步枪1–8、手枪9–14；混合40人分14/14/12。每人本轮只打一种枪，每轮10发，0环计一发。
- 真实靶号关联当前接收组学生；消息选手字段不决定归属。数据库持久去重、异常隔离、原始消息认领和审计。
- 总分排名，同分并列。前N名复赛沿用枪种，边界同分需选择足额学生并说明原因；新轮次从零计分。创建后锁定来源轮。
- “轮次与分组”提供晋级与再次分组入口；“成绩排名”提供学校综合分析与分页完整排名，含全年级、每个班级、总分分布、完成情况及逐发均分图表。
- “现场成绩”左侧并排显示训练总排名前10名与本场完整排名；本场名额随混合/步枪/手枪模式显示14/8/6个位置，当前场次按已接收成绩排序。训练总榜累加同一训练各轮成绩，同分并列；学员所有已分配轮次均完成10发后才进入总榜，未晋级学员仍保留已完成成绩，后续轮次未完成时暂不显示该学员。
- 完整排名表头提供姓名、学号模糊查找和性别筛选，组织/年级/班级同一行显示；枪种及分组筛选也在表头。名单筛选同步应用到未完成学生，保留原始整轮名次。浏览账号仅查询和显示可见的脱敏学号。
- “轮次与分组”的“导出名单 PDF”下载当前轮次全部分组，按组别、靶位连续排列；A4每页16人（4×4），一人一卡，包含轮次、组别、靶位、学号、姓名。中文按浏览器本地字体绘制为高分辨率图像后写入PDF，不依赖外网字体；PDF中的卡片文字不可选择复制。导出时切换轮次会取消旧下载；浏览账号导出保持学号脱敏。
- MySQL共6张业务表和1张共享展示状态表，完整DDL及逐表说明见 [SQL](../docs/database/shooting-statistics-mysql.sql) 和 [数据库说明](../docs/database/shooting-statistics-mysql.md)。

## Linux 发布

在项目根目录执行 `node deploy/deploy.js`（或 `npm run deploy`）。脚本构建前端并更新 `app/backend/public`。生产环境由后端直接提供网页、API 和事件流，无需启动 Vite。首次配置、复制文件与验证步骤见 [Linux 发布说明](../deploy/README.md)。

## 本机运行（受支持的入口）

需要 Node.js 24.22.1、MySQL8.4、用于备份的MySQL8.4客户端。不要连接模板原有数据库；先建立专用新空库并创建仅授权此库的应用账号。

```sh
cd app/backend
npm ci
cp .env.example .env
# 编辑.env，显式设置DB_USER/DB_PASSWORD/DB_NAME以及至少32字节随机JWT_SECRET
# 可用 node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))" 生成密钥
node scripts/init-db.js
node scripts/init-admin.js
cd ../..
node deploy/deploy.js
# 在两个终端中分别执行
npm run mqtt
npm start
```

打开后端配置的端口（示例配置为 `http://127.0.0.1:3000`，本机当前为 `http://127.0.0.1:3001`）。无默认账号、无演示数据。初始化脚本仅接受新空库。生产由 `backend/server.js` 启动，同一 Express 服务托管 `backend/public` 与 `/api`。

局域网访问时设置 `HOST=0.0.0.0`，用服务器局域网IP访问；前端API为同源相对路径，不需要配置跨域Origin或独立前端域名。配反向代理时同时转发 `/api/events`，禁用该路径的代理缓冲。浏览器JWT保存在sessionStorage；浏览器不直接连接MQTT。

开发可在 frontend 运行 `npm run dev`（Vite 当前代理本机 3001 端口），另启动 backend。前端的 `npm run build` 只更新 `frontend/dist`，要更新后端托管的页面请运行发布脚本。

## Guest 手机控制与现场成绩大屏

管理员在“系统设置 → 浏览与大屏账号”选择 `Guest · 现场大屏` 创建账号，可沿用启用/停用管理。Guest 手机登录后进入 `/#/guest/control`，桌面登录后进入 `/#/live`；`/#/guest/display` 可固定打开大屏；访问其他页面自动回到大屏，不显示顶部菜单、其他业务模块或业务操作。管理员和浏览账号使用原有界面。

大屏沿用原现场页面：左侧共用一块宽榜单，直接切换本场排名（5秒）与训练总排名（3秒），右侧主成绩区共用整块空间，每5秒淡入淡出切换步枪4×2、手枪3×2；单一枪种时固定显示对应枪种，浅蓝/浅米色卡片与原有字体放大。仅保留训练、轮次、组别、姓名、靶位和成绩数字，去掉发数与“环”单位；零分显示0，没有成绩时留空，不使用破折号。排名依次显示数字名次、靶号（如“01靶”）、姓名和成绩，总排名使用学生最近分配轮次的靶号；卡片首行左侧为靶号、姓名，右侧为总成绩；逐发成绩保持两列五行。正常通过认证 SSE 即时更新，断线时每2秒补偿刷新。手机选择训练、轮次、组别后立即改变唯一大屏的共享展示目标；选择持久化，查看历史组不改变实际接收。首次未选择时优先显示当前接收组，否则显示最近更新组；无分组时显示等待提示。同步失败会标明旧成绩并自动重试。支持全屏和退出登录。

Guest 通过专用 `/api/guest/control`、`/api/guest/control/selection`、`/api/guest/control/actions/start|pause|resume|next` 和 `/api/guest/events` 操作现场展示与接收。普通名单、分析、事件流和管理接口仍禁止访问，专用响应不包含学号或身份资料。

已有数据库先执行一次加法迁移，再重启后端；新空库的DDL已包含角色：

```sh
cd app/backend
node scripts/migrations/guest-role.js
node scripts/migrations/display-control.js
```

## MQTT接入与现场顺序

本机 Mosquitto Broker 的启动脚本位于 `app/mqtt/mqttShooter.js`。从仓库根目录运行：

```sh
node app/mqtt/mqttShooter.js
```

脚本优先读取 `MOSQUITTO_CONFIG`，未指定时使用同目录的 `mosquitto.conf`，当前监听 MQTT 9005 端口。非标准安装可用 `MOSQUITTO_BIN` 指定可执行文件。业务后端仍由 `app/backend` 中的 `npm start` 启动。

默认MQTT关闭。显式配置 `MQTT_ENABLED=true`、`MQTT_URL`、`MQTT_USERNAME`、`MQTT_PASSWORD`，或管理员在系统设置中保存连接。密码保存在权限600的 `DATA_DIR/mqtt-settings.json`，读接口只返回是否已设置。设置已保存与订阅已就绪是两个状态；接收中或暂停时不能修改Broker。

主题 `2021/+/cu/+/display`，第4段为真实靶号，与载荷lane一致。载荷字段可通过 backend/scripts/mqtt-score.js 查看：lane、num、score、x、y、projectInfo.matchProjectName、shootingTime、deviceId、scoreId。消息中相同选手字段不影响靶位归属。

1. 新建训练，上传并确认名单；在分组页面选择模式，核对学生靶位。
2. 管理员在硬件靶机清零，发次从1开始；在现场页点击开始接收并确认清零。
3. 全组每人10发后才可下一组。在靶机再次清零，点击下一组；系统只切到待开始状态，再点击开始接收。
4. 暂停/恢复保留已接收发次，恢复时不要清零。重启将接收中的组转为暂停，需管理员检查后恢复。
5. 所有组结束后，在“轮次与分组”选择来源轮，点击“选出下一轮参赛学生”，输入前N名并解决边界同分，核对分组靶位后确认生成复赛。复赛仍需按组清零、开始。

学校管理者在“成绩排名”的“综合分析”查看年级/班级对比和前十名，通过“完整排名”翻页查看所有学生。组织、年级、班级、枪种筛选联动；班级图每页6个班级，完整排名每页20人，分组筛选仅影响明细。图表可点击或键盘聚焦查看数值，并可展开数据表。步枪、手枪分别比较均分，未完成10发不计入均分；复赛单独统计，不与第一轮累加。导入名单不代表学校学籍总人数，页面不推算全校参与率或未经设定的及格率。

无时区时间按Asia/Shanghai解析；只接受当前窗口开始及以后、且不超过服务器收到时间未来5分钟的成绩，容差由`FUTURE_TOLERANCE_MS`配置（默认300000ms，范围0–3600000；设为0恢复严格模式）。窗口左闭右开；暂停期、旧组迟到、retained消息不会自动记分。该容差用于容纳现场靶机与服务器之间已核对的时钟偏差；偏差仍应先同步时钟，异常时间戳由管理员在原始消息核对中处理，不建议无限放宽。

```sh
cd app/backend
node scripts/check-clock.js
```

该命令只订阅并输出时差和靶号，不发布清零或设备控制指令，不打印选手身份证。

## 备份与恢复

备份使用 `mysqldump --single-transaction --hex-blob --no-tablespaces`，运行时不要执行DDL或修改本机配置。成绩写入可以继续；同一事务快照保证一致性。默认拒绝覆盖文件。

```sh
cd app/backend
node scripts/backup.js /绝对路径/shooting-backup.sql
# 停止后端，先由数据库管理员创建一个新的空库，再恢复：
node scripts/restore.js /绝对路径/shooting-backup.sql shooting_restored --stopped
```

密码通过权限600的临时客户端选项文件传入，未出现在进程命令行。可用 `MYSQLDUMP_BIN` / `MYSQL_BIN` 指定客户端绝对路径。备份会同时复制DATA_DIR中的MQTT配置旁文件（若存在）；恢复后人工核对并复制回DATA_DIR，再更新DB_NAME启动。部署 `.env` 需单独妥善备份。恢复拒绝非空库，失败时保留目标供检查，不会自动删除数据。运行中的组即便出现在备份中，启动恢复逻辑也会先转为暂停。

## Docker（准备完成，当前环境未实测）

仓库根目录为镜像构建上下文；Compose只包含MySQL8.4和一个托管前端的后端服务。显式设置MYSQL_ROOT_PASSWORD、DB_PASSWORD、JWT_SECRET；应用使用专用DB_USER。默认只绑定127.0.0.1，局域网部署另设BIND_IP。

```sh
docker compose -f app/docker-compose.yml config
docker compose -f app/docker-compose.yml up -d db
docker compose -f app/docker-compose.yml build backend
docker compose -f app/docker-compose.yml run --rm backend node scripts/init-db.js
docker compose -f app/docker-compose.yml run --rm -it backend node scripts/init-admin.js
docker compose -f app/docker-compose.yml up -d backend
```

精简后端镜像不包含MySQL客户端，脚本备份在装有客户端的本机执行，或通过db容器中的mysqldump备份并另外保存app_data配置。不要删除生产数据卷。

## 验证

测试只创建 `shooter_test_*` 临时库，测试账号需要这些临时库的建库/删库权限；不要使用生产账号。MQTT测试Broker只绑定loopback随机端口，浏览器测试没有生产注入接口。

```sh
npm --prefix app/backend test
npm --prefix app/frontend run lint
npm --prefix app/frontend run build
cd app/frontend
npx playwright install chromium
npm run test:e2e
```

设置 TEST_DB_HOST/TEST_DB_PORT/TEST_DB_USER/TEST_DB_PASSWORD（或TEST_MYSQL_SOCKET）指定隔离测试实例。Mac本次使用私有Unix socket，Linux CI使用隔离MySQL8.4服务。浏览器配置可用PLAYWRIGHT_CHANNEL=chrome复用本机Chrome；默认使用下载的Chromium。CI样例位于app/.github/workflows/ci.yml，托管Git仓库时将其放入仓库根.github/workflows目录。

真实靶机、现场Broker及场地时钟仍需联调验收；测试Broker通过不代表现场硬件已经验收。

## 随机成绩测试

使用 [随机射击成绩生成器](../docs/score-generator.md)，按当前实际接收组生成消息，默认预览，`--send` 才发布到指定MQTT Broker。支持补齐剩余发次、设置环数范围、发送间隔及重复投递；暂停或切组后自动停止。

手机开始、下一组的清零确认只显示在手机，大屏不弹窗；下一组仍需手动开始接收。手机与大屏可使用不同 Guest 账号。共用同一账号时，主动退出仍使该账号所有旧令牌失效；手机锁屏或关闭页面不会退出，也不会停止接收。原六张业务表之外增加 `live_display_control` 单行表保存展示选择；旧六表备份恢复时会补建该表。
