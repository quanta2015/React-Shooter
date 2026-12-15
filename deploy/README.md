# Linux 发布

## 构建机

在项目根目录使用 Node.js 24.22.1 和 npm 执行以下命令。

```sh
node deploy/deploy.js
```

也可以用 `npm run deploy`，或在 `deploy` 目录运行 `node deploy.js`。首次缺少 Vite 时脚本会在 `app/frontend` 执行 `npm ci --include=dev`。更新前端依赖锁文件后，先运行 `npm --prefix app/frontend ci --include=dev`。

脚本执行前端的 `npm run build`，将 `dist` 完整复制到临时目录，检查入口后再替换 `app/backend/public`。构建或复制失败时原版保留。该目录只存放前端产物，每次发布都会清理旧文件。发布脚本不会启动服务，也不会修改数据库、后端配置或 MQTT 配置。

如果构建机就是服务器，可直接使用原目录。换机器时可在项目根目录打包以下文件，复制到 Linux 服务器的独立目录再解压。

```sh
tar -czf deploy/shooter.tar.gz \
  app/backend/*.js app/backend/package*.json app/backend/.env.example \
  app/backend/domain app/backend/imports app/backend/middleware app/backend/mqtt \
  app/backend/public app/backend/routes app/backend/scripts app/backend/services \
  app/mqtt/mqttShooter.js app/mqtt/mosquitto.conf docs/database/shooting-statistics-mysql.sql
```

压缩包不带前端源码、开发机依赖、账号、数据库或本机 `.env`。已有服务器更新前，请保留原有的 `.env`、`app/data` 和自定义 Mosquitto 配置。解压覆盖不会自动删除旧的哈希资源，建议在新目录解压后切换。

## 服务器首次准备

1. 确认 Linux 环境可运行 Node.js 24.22.1、npm、Mosquitto，并能访问 MySQL。请在目标系统安装后端依赖，避免将其他系统的原生模块复制过来。使用定制 Linux 内核的鸿蒙设备需要实际验证这些条件。
2. 从解压目录执行以下命令。仅在首次安装时创建 `.env`。

```sh
cd app/backend
npm ci --omit=dev
cp -n .env.example .env
```

3. 编辑 `.env`，填写数据库连接和独立的 `JWT_SECRET`（至少 32 字节）。以下示例让局域网设备通过后端的 3001 端口访问，并连接本机的 MQTT 服务。

```dotenv
HOST=0.0.0.0
PORT=3001
MQTT_ENABLED=true
MQTT_URL=mqtt://127.0.0.1:9005
```

已有的 `app/data/mqtt-settings.json` 会优先提供连接参数，迁移时需核对地址。首次使用专用空库才在 `app/backend` 中依次执行 `node scripts/init-db.js` 和 `node scripts/init-admin.js`。已初始化的数据库跳过这一步。

## 每次启动

在项目或解压目录打开两个终端。MySQL 需已可用。

**终端一 · MQTT**

```sh
node app/mqtt/mqttShooter.js
```

**终端二 · 后端和网页**

```sh
npm --prefix app/backend start
```

如果保留了完整仓库，根目录也可分别运行 `npm run mqtt` 和 `npm start`。直接运行 `node server.js` 需要先进入 `app/backend`。同一台机器上每个服务只启动一次。无需启动前端开发服务器。

- Mosquitto 默认从 PATH 和常用 sbin 目录查找，可用 `MOSQUITTO_BIN` 指定绝对路径。配置优先取自 `MOSQUITTO_CONFIG`，未指定时使用 `app/mqtt/mosquitto.conf`。
- 仓库的 Mosquitto 配置监听所有网卡的 9005 端口并允许匿名连接，仅限可信局域网。请限制可访问设备，避免将该端口暴露到公网。
- 访问 `http://服务器IP:3001/`，检查 `http://服务器IP:3001/api/health` 中 `database` 和 `mqtt` 均为 `ready`。如修改过 `PORT`，请使用实际端口。
- 后续只修改前端时，重新发布并更新整个 `app/backend/public` 即可。刷新浏览器加载新版本。后端代码有更新时，在没有进行中的接收任务时重启后端。
