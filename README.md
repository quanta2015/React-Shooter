# 靶场训练成绩系统

面向局域网射击训练的名单管理、成绩接收、排名分析和现场大屏系统。管理员通过网页管理训练，Guest 手机控制现场展示与接收，Guest 大屏实时显示成绩。

前端使用 React、Vite 和 Less，后端使用 Node.js、Express 和 MySQL。靶机通过 Mosquitto MQTT Broker 上传成绩，由后端校验并入库，再通过 SSE 通知页面刷新。生产环境中，后端同一个端口提供网页和 API。

## 目录结构

```text
shooter/
├── README.md
├── package.json                # 根目录统一命令，无运行依赖
├── app/
│   ├── frontend/               # React 前端源码、Vite 配置、浏览器测试
│   │   └── dist/               # 前端构建结果
│   ├── backend/                # Express 业务后端
│   │   ├── server.js           # 后端启动入口
│   │   ├── public/             # 发布后的前端页面
│   │   ├── scripts/            # 初始化、迁移、备份与调试脚本
│   │   │   └── mqtt-score.js   # 可选的 MQTT 成绩监听工具
│   │   ├── mqtt/               # 成绩接收客户端及消息解析
│   │   ├── services/           # 业务逻辑
│   │   └── .env.example        # 后端环境变量示例
│   ├── mqtt/
│   │   ├── mqttShooter.js      # Mosquitto 启动入口
│   │   └── mosquitto.conf      # Broker 配置
│   ├── data/                   # MQTT 设置等本机运行数据
│   ├── README.md               # 详细业务规则、备份与 Docker 说明
│   └── docker-compose.yml
├── deploy/
│   ├── deploy.js               # 构建前端并发布到 backend/public
│   └── README.md               # Linux 部署与打包步骤
└── docs/
    ├── database/               # MySQL DDL 和表结构说明
    ├── score-generator.md      # 随机成绩生成器使用说明
    └── superpowers/            # 历史设计与实现方案
```

`app/backend/mqtt` 是业务后端的 MQTT 客户端，`app/mqtt` 用于启动 Broker。它们分别负责接收处理和消息转发。

## 主要功能与账号

| 角色 | 使用方式 |
| --- | --- |
| 管理员 admin | 创建训练、导入学生、分组、接收成绩、晋级、分析、管理账号与系统设置 |
| 浏览账号 viewer | 查看获准访问的业务信息，学号按浏览权限脱敏 |
| 现场账号 guest | 手机进入控制页，桌面进入现场成绩大屏 |

系统不提供默认管理员或固定的 Guest 密码。首次通过初始化脚本创建管理员，再登录系统设置创建浏览和 Guest 账号。

- 名单支持 CSV/XLSX 导入预览，确认后入库。
- 支持步枪、手枪和混合训练，步枪靶号 1–8，手枪靶号 9–14，每人每轮 10 发。
- 总分排名支持同分并列、前 N 名晋级及边界同分处理。
- 提供完整成绩、学校与班级分析，以及分组名单 PDF 导出。
- MQTT 成绩按真实靶号、当前接收组和时间窗口校验，重复消息去重，异常消息单独处理。

## 环境准备

运行环境使用 Node.js **24.22.1**、npm、MySQL **8.4** 和 Mosquitto。备份恢复另需 MySQL 客户端。Linux 为当前发布目标，开发机也可使用 macOS。定制 Linux 或鸿蒙设备上的 Node.js、原生依赖和 Mosquitto 需要在目标设备验证。

根目录不需要安装依赖。前后端分别使用自己的 `package.json` 和锁文件。

```sh
npm --prefix app/backend ci
npm --prefix app/frontend ci
```

MySQL 需提前创建专用数据库和应用账号，并授予该库所需权限。

## 首次配置

在项目根目录复制后端配置。已有配置时直接编辑，保留原值。

```sh
cp -n app/backend/.env.example app/backend/.env
```

编辑 `app/backend/.env`。以下配置适用于本机 Broker 和局域网访问，数据库密码和 JWT 密钥自行设置。

```dotenv
HOST=0.0.0.0
PORT=3001
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=shooting_stats
DB_USER=shooting_app
DB_PASSWORD=填写数据库密码
JWT_SECRET=填写至少32字节的随机密钥
DATA_DIR=../data
SITE_TIMEZONE=Asia/Shanghai
MQTT_ENABLED=true
MQTT_URL=mqtt://127.0.0.1:9005
MQTT_TOPIC=2021/+/cu/+/display
MQTT_USERNAME=
MQTT_PASSWORD=
```

可用以下命令生成密钥，再将输出写入配置。

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

仅首次使用空库时，在后端目录执行初始化。

```sh
cd app/backend
node scripts/init-db.js
node scripts/init-admin.js
cd ../..
```

初始化脚本拒绝非空库。已有旧库升级 Guest 功能时，可在后端目录执行 `node scripts/migrations/guest-role.js` 和 `node scripts/migrations/display-control.js`。完整表结构见 [数据库说明](docs/database/shooting-statistics-mysql.md)。

## 构建和启动

在根目录构建发布。

```sh
npm run deploy
```

脚本执行前端构建，再替换 `app/backend/public`。构建或复制失败时保留现有页面。此命令也可写为 `node deploy/deploy.js`，详情见 [Linux 部署说明](deploy/README.md)。

然后在两个终端分别运行以下命令。MySQL 需保持可用。

```sh
# 终端一
npm run mqtt
```

```sh
# 终端二
npm start
```

| 根目录命令 | 用途 |
| --- | --- |
| `npm run deploy` | 构建前端并更新后端 public |
| `npm run mqtt` | 启动本机 Mosquitto |
| `npm start` | 启动后端和网页 |
| `npm run mqtt:monitor` | 可选，订阅并输出 MQTT 成绩 |
| `npm test` | 发布脚本、Broker 启动脚本和后端测试，需配置隔离测试库 |

使用上面的示例端口，访问 [本机页面](http://localhost:3001) 或 `http://服务器局域网IP:3001`。健康接口 `/api/health` 的 `database`、`mqtt` 均应为 `ready`。以实际 `PORT` 为准，原始环境变量示例默认值为 3000。

生产运行无需启动前端开发服务器。每个服务只启动一个实例。后端可在根目录通过 npm 命令启动，也可进入 `app/backend` 后执行 `node server.js`。

## Guest 手机与大屏

手机登录 Guest 后默认进入 `/#/guest/control`。训练、轮次和组别通过底部选择面板切换，选择后立即更新同一场地的大屏。开始接收、暂停、恢复和下一组按当前状态启用，清零确认窗口显示在手机上。

桌面登录 Guest 默认进入 `/#/live`，也可用 `/#/guest/display` 固定大屏入口。大屏隐藏顶部菜单，本场排名显示 5 秒、总排名显示 3 秒，步枪与手枪成绩每 5 秒淡入淡出切换。零分显示 0，无成绩留空。

展示选择与实际接收组分别保存，查看历史组不会改变实际接收。手机与大屏可以使用不同 Guest 账号。同一账号主动退出会使该账号全部旧令牌失效，关闭页面不会停止接收。

现场操作顺序为导入并分组、核对靶位、靶机清零、开始接收、全组完成、清零并切换下一组、再次开始。暂停后恢复应保留原成绩。后端重启时，接收中的组会转为暂停。

## MQTT 配置与调试

Broker 配置统一放在 [app/mqtt/mosquitto.conf](app/mqtt/mosquitto.conf)，当前监听所有网卡的 9005 端口，允许匿名连接，适用于可信局域网。请通过网络和防火墙控制可访问设备。

启动器从 PATH 和常用 sbin 目录查找 Mosquitto。非标准安装可指定程序或配置。

```sh
MOSQUITTO_BIN=/usr/sbin/mosquitto npm run mqtt
MOSQUITTO_CONFIG=/绝对路径/mosquitto.conf npm run mqtt
```

后端连接参数来自 `.env` 或系统设置保存的 `app/data/mqtt-settings.json`。已保存设置优先提供连接参数，移动服务器时需核对地址。配置保存成功与订阅就绪是两个状态，实际接收以订阅就绪为前提。

成绩主题为 `2021/+/cu/+/display`。消息包含 `lane`、`num`、`score`、`x`、`y`、`projectInfo.matchProjectName`、`shootingTime`、`deviceId`、`scoreId` 等字段。

可选的 [mqtt-score.js](app/backend/scripts/mqtt-score.js) 用于订阅和输出消息，独立于业务入库。它读取后端 `.env` 的 MQTT 参数，未设置地址时连接本机 9005，不读取页面保存的 MQTT 配置。

```sh
npm run mqtt:monitor
```

随机成绩发送使用 [成绩生成器说明](docs/score-generator.md)。检查靶机与服务器时差可在后端目录执行 `node scripts/check-clock.js`。

## 开发和验证

开发时在不同终端启动后端、MQTT 和 Vite。

```sh
npm start
npm run mqtt
npm --prefix app/frontend run dev
```

Vite 当前将 `/api` 代理至本机 3001。更改后端端口时同步修改 `app/frontend/vite.config.js`。开发构建的 `frontend/dist` 与后端的 `public` 分开，运行 `npm run deploy` 才更新后端网页。

测试使用 `shooter_test_*` 临时库，测试账号需要对应临时库的建库与删库权限。通过 `TEST_DB_HOST`、`TEST_DB_PORT`、`TEST_DB_USER`、`TEST_DB_PASSWORD` 或 `TEST_MYSQL_SOCKET` 指定隔离数据库。

```sh
node --test deploy/deploy.test.js app/mqtt/mqttShooter.test.js
npm --prefix app/backend test
npm --prefix app/frontend run lint
npm --prefix app/frontend run build
cd app/frontend
npx playwright install chromium
npm run test:e2e
```

本机已安装 Chrome 时可设置 `PLAYWRIGHT_CHANNEL=chrome`。CI 配置保留于 `app/.github/workflows/ci.yml`，用于 GitHub Actions 时需放到根目录 `.github/workflows`。

## 备份与迁移

在后端目录执行备份，文件名需为未存在的绝对路径。

```sh
cd app/backend
node scripts/backup.js /绝对路径/shooting-backup.sql
```

另行保存 `.env` 和 `app/data` 中的运行设置。恢复前停止后端，准备新的空目标库，再执行以下命令。

```sh
node scripts/restore.js /绝对路径/shooting-backup.sql shooting_restored --stopped
```

恢复完成后核对 MQTT 配置、更新数据库名称再启动。详细规则见 [应用说明](app/README.md#备份与恢复)。复制到另一台 Linux 服务器的打包、依赖安装和启动步骤见 [发布文档](deploy/README.md)。

## 常见问题

| 现象 | 处理 |
| --- | --- |
| 根目录执行 `node server.js` 提示找不到文件 | 使用根目录 `npm start` 或进入 `app/backend` 后运行 |
| MQTT 提示 `Address already in use` | 检查 9005 是否已有 Broker，已有正常服务时无需重复启动 |
| 页面或接口访问不到 | 检查后端实际端口、HOST、防火墙，以及是否已生成 `backend/public` |
| 登录返回 401 | 检查账号、密码和启用状态，并确认请求到达本项目的后端端口 |
| 健康接口 MQTT 为 offline | 核对 Broker、连接设置、启用状态和订阅授权 |
| 前端修改后页面没有更新 | 重新运行 `npm run deploy`，再刷新浏览器 |
| Node.js 版本不符 | 使用 24.22.1，后端要求 24.x |
| 接收失败或成绩进入异常列表 | 核对靶号、时间、轮次、组别和清零状态，检查异常详情 |
