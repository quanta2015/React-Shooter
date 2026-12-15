# Guest 手机控制与大屏联动 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Guest 在手机选择训练、轮次、组别并操作接收，单块大屏即时跟随，确认弹窗只在手机显示。

**Architecture:** MySQL 单行状态保存场地共享展示选择；Guest 专用接口限定选择和接收权限。展示选择与接收命令在同一场地锁下校验版本，提交后通过专用 SSE 通知两个客户端。React 控制页与原有 Guest 大屏分别渲染，沿用现有计分、排名与接收规则。

**Tech Stack:** 现有 React 18、Vite 5、Express 5、mysql2、JWT、MQTT；Node 24.22.1，目标数据库 MySQL 8.4；不新增依赖。

**Spec:** `docs/superpowers/specs/2026-12-14-guest-mobile-control-design.md`（用户已批准继续）。

## Global Constraints

- 手机与大屏均为 Guest，单块大屏共用服务端选择；设备尺寸只用于默认入口，不作为授权条件。
- 选择只改变展示；开始、暂停、恢复、下一组才改变接收。下一组只进入待开始，不自动接收。
- 开始和下一组必须在手机确认现场清零；恢复保留成绩，不要求清零。大屏绝不出现操作弹窗。
- Guest 不获得名单、账号、MQTT、晋级等权限；admin/viewer 现有入口、权限和业务行为不变。
- 大屏左侧本场 5 秒、总榜 3 秒直接切换；右侧枪种各 5 秒淡入淡出。零分为 0，空成绩留白，保留现有卡片首行布局。
- 现有退出使同账号所有 JWT 失效的规则不改；两端可使用不同 Guest 账号，不做配对或新认证。
- 测试使用隔离数据库和本地测试 Broker。当前目录无 Git，不初始化仓库或执行虚假的提交步骤。

## Review Focus

1. 两部手机、确认弹窗过期或快速连续选择：旧版本不能覆盖新选择，旧确认不能操作新组（任务 1、2、4）。
2. 无分组、无后续轮次、跨训练传入组 ID：不虚构选项，不默默显示其他训练（任务 1、3）。
3. 查看历史组时另一组仍在接收：展示目标和实际接收目标分别准确，记分归属不变（任务 2、5）。
4. SSE 断线、迟到响应、重连和手机关闭：恢复最后提交的目标，不用旧范围覆盖新画面，不离线重发命令（任务 3、5）。
5. Guest 停用、手机横屏和同账号退出：鉴权持续有效，尺寸变化不授予权限或自动退出控制页（任务 3、4）。

---

## 文件与接口边界

- `app/backend/services/displayControl.js`：共享选择、选择校验、控制快照及命令事务。
- `app/backend/services/reception.js`：提取接收事务内部流程，保留原 admin 包装入口。
- `app/backend/routes/guest.js`：专用控制、展示和事件接口；不复用普通业务事件流。
- `app/backend/scripts/migrations/display-control.js`、数据库 DDL：独立幂等迁移。
- `app/backend/services/queries.js`：按已提交选择生成大屏快照，继续最小字段投影。
- `app/frontend/src/hooks/useGuestChannel.js`：认证 SSE、刷新调度、重连/轮询补偿和迟到响应保护。
- `app/frontend/src/app/guest/Control.jsx`、`control.less`：手机选择、实际接收状态和本地确认弹窗。
- `app/frontend/src/App.jsx`：Guest 默认入口及显式控制/展示入口。
- `app/frontend/src/app/live/GuestLive.jsx`：消费实时展示快照；不引入控制弹窗。
- 后端 `__tests__/display-control.test.js`，前端 `e2e/guest-control.spec.js`：贯穿共享状态、权限、真实双会话联动。

### Task 1: 持久共享选择与控制快照

**Files:** 创建 `services/displayControl.js`、`scripts/migrations/display-control.js`、`__tests__/display-control.test.js`；修改 `services/index.js`、数据库 SQL。

**Interfaces:** `createDisplayControlService({db, clock, events, services})` 返回 `get(actor, options?)`、`select(actor, input)`、后续任务实现的 `execute(actor, action, input)`。选择结构为 `{trainingId,roundId,groupId,revision}`，ID 用字符串，无分组时 `groupId:null`。控制快照含 `selection`、`trainings` 分页结果、`rounds`、`groups`、`selectedGroup`、`actualReception`、`mqtt`。选项投影不含学生档案。

- [ ] 写隔离数据库测试：选择训练 A 的第一轮第一组，再选择 B，`get().selection.trainingId === B`；重新创建服务后仍为 B。
- [ ] 增加测试：`select` 使用过期 revision 返回 409；跨训练 groupId 返回 422 且旧选择未变；无分组允许 groupId 为 null；选项只含真实轮次。
- [ ] 运行 `node --test app/backend/__tests__/display-control.test.js`，先确认因接口缺失而失败。
- [ ] 实现 `live_display_control` 单行表：singleton id、可空 training/round/group ID、revision、updated_by、updated_at；新库 DDL 与幂等迁移同时覆盖。迁移不得清空已有数据。
- [ ] 在场地锁事务内校验父子关系和版本，原子选择父子目标；切换父级时默认其首个真实轮次/组。写入成功后 `afterCommit` 发布 `display.changed`。
- [ ] `get` 返回数据库真实选项和接收状态，训练列表支持 page/pageSize/search；首次无共享选择时使用现有默认目标，有保存选择后不被其他接收状态覆盖。
- [ ] 重跑上述测试并补充迁移运行两次不改变选择的断言。

### Task 2: 原子接收控制与权限边界

**Files:** 修改 `services/reception.js`、`services/displayControl.js`；扩展 `__tests__/display-control.test.js`，回归 `reception.test.js`。

**Interfaces:** 接收服务新增内部 `mutateInTransaction(tx, actor, input, action)`，允许 admin/guest，仅供经过角色验证的服务调用；现有 `start/pause/resume/next` 外层继续要求 admin 并获取场地锁。`displayControl.execute(actor, action, {selectionRevision,groupId,expectedRevision,cleared})` 一次获取场地锁、校验选择并调用内部流程。

- [ ] 写测试：Guest 开始未带 cleared 被拒绝；确认开始后实际接收组正确；恢复保留已有成绩；轮次锁定和 MQTT 未就绪继续拒绝相应操作。
- [ ] 写测试：选择 A 后弹出确认，另一请求选 B，旧 A 命令返回 409，B 未开始；viewer 调用 execute 返回 403。
- [ ] 写测试：全员 10 发后 next 同事务更新选择为下一组，该组仍 waiting；未满 10 发拒绝 next；另有运行/暂停组时不能操作其他组。
- [ ] 先运行失败测试，再提取原 mutate 的事务内部实现；不能嵌套申请场地锁，不能伪造 admin actor。
- [ ] 在 `execute` 同一事务内验证所选组、选择 revision、组 revision，执行动作，next 更新共享选择；记录真实 Guest actor ID，并在提交后通知两端。
- [ ] 运行 `node --test app/backend/__tests__/display-control.test.js app/backend/__tests__/reception.test.js app/backend/__tests__/auth.test.js`；原管理员接收、审计与幂等测试必须继续通过。

### Task 3: 专用路由、事件与选中目标快照

**Files:** 创建 `routes/guest.js`；修改 `app.js`、`middleware/auth.js`、`services/queries.js`；扩展后端测试。

**Interfaces:** GET `/api/guest/control`、PUT `/api/guest/control/selection`、POST `/api/guest/control/actions/:action`、GET `/api/guest/events`；新增接口仅 admin/guest。既有 GET `/api/guest/live` 认证边界保持，响应追加 selectionRevision 与范围标识，用于防止旧范围覆盖新画面。

- [ ] 写 API 测试：无令牌为 401，viewer 对专用控制读写为 403，Guest 对原 `/api/groups/...` 和其他业务仍为 403；白名单不接受任意 action/path。
- [ ] 写测试：实际接收 A、手机选择历史组 B，live 返回 B 的完整成绩范围，实际接收仍为 A；选择失效不能静默回退其他训练。
- [ ] 写 SSE 测试：选择提交后收到刷新事件；事件不含名单或原始消息；停用账号后连接被复验关闭；断开能释放订阅与计时器。
- [ ] 挂载专用路由，使用 JWT 认证和有限角色检查；在精确 method/path 白名单中加入新 Guest 接口，不能开放普通 `/api/events`。
- [ ] SSE 仅发送 snapshot-required 等刷新通知；参考已有事件路由的心跳、令牌复验和清理，选择与接收事件只在提交后通知。
- [ ] live 查询读取一致的共享选择/成绩快照，返回最小投影及范围版本；保留现有训练总榜算法。
- [ ] 运行新增后端测试及 `guest.test.js`、`queries.test.js`、`training-ranking.test.js`；将旧 Guest “仅只读”断言收窄为新批准的专用控制范围。

### Task 4: 手机入口、控制界面和仅手机弹窗

**Files:** 创建 `app/frontend/src/app/guest/Control.jsx`、`control.less`；修改 `App.jsx`；创建 `e2e/guest-control.spec.js`。

**Interfaces:** `/#/guest/control` 固定控制页；`/#/guest/display` 固定大屏；Guest 登录与旧 /live 根据初始媒体条件默认分流。控制请求严格使用任务 3 的字段，不调用管理员业务路由。

- [ ] 写浏览器测试：390×844 Guest 登录进入控制页，桌面仍进入大屏；显式入口优先，控制页横屏后不跳走。
- [ ] 写测试：点击开始后 role=dialog 只在手机页面出现，包含当前训练/轮次/组别；未勾选不能确认，取消不写入；窗口打开期间选择或版本变化使旧确认失效。
- [ ] 实现真实训练/轮次/组别下拉框，选择成功后采用服务端确认值；失败显示未生效，不把本地暂选当成已发布。
- [ ] 单独展示实际接收组、MQTT 可用情况和禁用原因。按钮按真实状态启用：start、pause、resume、next；start/next 手机确认清零，resume 不清零。
- [ ] 网络或命令异常后获取真实状态，不自动重试写操作；提交中禁止双击。退出沿用既有认证逻辑。
- [ ] 回归现有 `settings.spec.js`、Guest 桌面与 admin/viewer 路由；确认手机样式仅作用于新控制页。

### Task 5: 实时联动和独立双会话验收

**Files:** 创建 `hooks/useGuestChannel.js`；修改 `GuestLive.jsx`、`Control.jsx`；扩展 `e2e/guest-control.spec.js`、README 与数据库说明。

**Interfaces:** `useGuestChannel(path)` 返回 `{data,connected,error,refresh}`；path 为 `/guest/live` 或 `/guest/control`。使用认证 fetch SSE `/guest/events`，150ms 合并刷新，断流时 2 秒轮询补偿，重连后立即完整同步。通过请求序号/AbortController 丢弃旧响应，并核对快照范围/版本。

- [ ] 写真实双浏览器上下文测试：不同 Guest 账号分别登录手机和大屏；手机选择另一训练/轮次/组，大屏不 reload 在约 1 秒内出现同一目标标题和学生；不是 mock 同页共享变量。
- [ ] 写测试：手机弹窗存在时大屏无 dialog/checkbox/遮罩，仍可收到分数；关闭手机不停止接收、不改变展示。
- [ ] 写测试：控制页查看 B、A 收到成绩，数据库记分仍属于 A；next 后两端选择下一组但没有自动 start。
- [ ] 写测试：阻断 SSE 后恢复、刷新大屏、旧范围响应迟到时保持最新选择；离线时写命令禁用且重连不重发；同账号退出行为仍与原认证规则一致。
- [ ] 实现实时 hook 并替换大屏原独立轮询；保留榜单 5/3 秒直接切换、枪种 5 秒淡入淡出，不能因每次分数刷新重置播放器计时。
- [ ] 更新迁移/启动/手机访问说明与 Guest 权限文档；运行幂等迁移前记录目标库名，业务数据不得被测试脚本改写。
- [ ] 验证：`npm --prefix app/frontend run lint`、`npm --prefix app/frontend run build`；隔离实例运行后端相关测试；`PLAYWRIGHT_CHANNEL=chrome npm --prefix app/frontend run test:e2e -- guest.spec.js guest-control.spec.js settings.spec.js`。所有新联动用例与原账号流程通过后再报告完成。
- [ ] 完成一次整体验证与代码审阅；不向真实靶机发布控制命令。当前目录无 Git，保留修改与验证记录，不执行 git add/commit。

## 计划自检

已检查设计中的入口、共享选择、手机弹窗、操作规则、权限、持久化、并发、实时恢复、原大屏视觉和账号生命周期，分别落在任务 1–5。Review Focus 的五类情况均有对应测试；内部事务函数、命令字段和快照版本的名称在各任务一致。

建议采用 Native：这五项依赖同一组共享选择/事务/快照接口，由同一执行者连续实现更便于保持一致，完成后再做独立整体审阅。


## 实施记录

2026-12-14 已按 Native 实施任务1–5。验证与独立审阅记录见 `.superpowers/sdd/2026-12-14-guest-mobile-control/progress.md`。业务库已执行加法迁移，须重启后端加载新功能；没有向真实靶机发送清零或接收命令。
