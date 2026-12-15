# 打靶数据统计系统 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在现有管理系统模板上交付训练学生名单导入、真实靶位记分、第一轮排名和前 N 名复赛的局域网应用。

**Architecture:** 复用 `app/` 中 React、Express 和页面组织，沿用模板的 MySQL 连接池，保留JWT登录并取消会话持久化，采用6表精简结构。后端统一消费 MQTT，以事务维护唯一的现场接收上下文，前端通过 SSE 事件触发权威快照刷新；查询轮次与实际接收轮次始终分开。

**Tech Stack:** Node.js 24.22.1、CommonJS 后端、现有 Express 5、MySQL 8.4、现有 mysql2/promise、MQTT.js 5.15.2、ExcelJS、csv-parse、Luxon；沿用 React 18、Vite 5、Ant Design 5、Less、Jotai、Axios；后端 node:test，前端与端到端使用 Playwright。

**Spec:** `docs/superpowers/specs/2026-11-29-shooting-statistics-design.md`，用户于 2026-11-30 确认业务设计，随后指定MySQL并精简表。数据库以 `docs/database/shooting-statistics-mysql.sql` 与同目录说明为准，执行前同时阅读。

## Global Constraints

- “1–8 号为步枪；9–14 号为手枪，保留现场真实编号”。
- “每位学生每轮 10 发”；“每人本轮只打一种枪，不轮换”；0 环计为有效一发。
- 第一轮按导入顺序分组，40 人混合为 14、14、12，末组 8 人步枪、4 人手枪。
- 下一轮沿用原枪种，组数为 `max(ceil(R/8), ceil(P/6))`，重新打 10 发并独立排名。
- “任意时刻整个场地仅允许一个训练、一个轮次、一个组处于实际接收状态”。暂停仍占用当前场地上下文。
- 只有当前接收窗口可自动计分；真实靶位映射优先，消息中的选手信息不能决定学生归属。
- 分数保存为整数十分之一环；合法范围 `0..109`；发次必须为 `1..10`，不按消息数量推算发次。
- 默认主题 `2021/+/cu/+/display`，5 段中的第 4 段是真实靶号；`m10` 不判定枪种。
- 无时区设备时间以 `Asia/Shanghai` 解析；开始下限零容差，未来时间容差默认 `5000 ms`。
- “下一轮独立排名，上一轮成绩不累加、不覆盖”；来源轮未全部完成不能生成复赛。
- 同分并列；晋级边界由管理员选足 N 人；一轮最多一个直接后续轮次。
- 浏览账号不能写业务数据，读接口不能返回完整证件号或 MQTT 凭据。
- 保留根目录 `mqtt-score.js`、`server.js`、`mosquitto.conf`；不连接或迁移模板可能指向的 MySQL 数据，不复用其默认密码或公开测试建用户入口。
- `.superpowers/` 仅为草图；不直接搬用模拟业务逻辑。所有图片、样式、脚本在局域网内可用，不依赖 CDN。

## Review Focus

1. CSV 的 BOM、带逗号/换行的引号字段和 Excel 公式/长数值 ID：定位原文件行号并保留字符串，见 Task 3。
2. 两个管理员交叉操作及暂停后的新窗口：旧页面不能启动其他组或把暂停期消息算入恢复后的组，见 Task 5、7。
3. 相同 `scoreId` 携带不同内容、先到第 3 发及最后一发重复：保留冲突证据，完成状态只转换一次，见 Task 6、7。
4. 晋级预览后来源成绩被异常认领更新：旧预览必须失效，不能按过期名单创建下一轮，见 Task 8、9。
5. SSE 断线、令牌失效和快速切换查询组：重新取快照，丢弃旧请求，既不倒退进度也不改变接收上下文，见 Task 10、12。

---

## 当前基础与执行约定

- 规划时已发现新增 `app/` 模板，业务源代码落在该目录，不在根目录重新搭建第二套 Web 应用。
- 模板已有 `backend/package-lock.json`、`frontend/package-lock.json`。继续使用各自 npm 锁文件；不改根目录 yarn 工具链。
- 当前 shell 的 Node 为 18.17.1，但本机已有 `/Users/quanta/.nvm/versions/node/v24.22.1/bin/node`；沿用现有MySQL驱动。实施命令执行前，将这个目录加入当前终端 PATH，并确认 `node --version` 为 `v24.22.1`，不更改全局默认 Node。
- 当前终端的准备命令为 `export PATH="/Users/quanta/.nvm/versions/node/v24.22.1/bin:$PATH"`，随后运行 `node --version`。其他部署机器按 `app/.nvmrc` 准备同版本。
- 以下命令从项目根目录执行。尚未实施时，测试片段只是计划内的断言要求，不代表测试已存在或已经通过。
- 当前根目录与 `app/` 均不是 Git 工作树。各任务验证通过后保存检查点；若用户另行提供了有效工作树，每个任务只提交自己的 Files。不要为满足提交步骤擅自初始化 Git，也不要把 Git 缺失当成功能阻塞。
- 默认业务配置：`PORT=3000`、`HOST=127.0.0.1`、`DATA_DIR=app/data`、`SITE_TIMEZONE=Asia/Shanghai`、`MQTT_ENABLED=false`；开启 MQTT 必须显式配置地址。生产环境不创建演示成绩或默认账户。
- MySQL配置使用DB_HOST、DB_PORT=3306、DB_NAME=shooting_stats、DB_USER、DB_PASSWORD；账号密码必须显式设置，不继承模板root默认值。DATA_DIR只存导入预览、配置和备份，不保存数据库文件。
- `JWT_SECRET` 由部署者生成，至少32字节随机值；配置缺失即拒绝启动，不保留模板中的开发密钥兜底。测试仅用隔离的合成密钥。
- 新依赖在对应任务安装并用 `--save-exact` 锁定；保留与任务无关的现有依赖版本。后端新增 `mqtt@5.15.2`、`multer`、`exceljs`、`csv-parse`、`luxon`，沿用已有jsonwebtoken，不安装会话组件；测试新增 `supertest`、`aedes`。前端新增开发依赖 `@playwright/test`，不为测试升级 Vite。
- 每个任务先准备其测试工具，再写失败用例；失败必须来自所测业务缺失，不能把缺少测试运行器算作有效的红灯。Task 1 配置后端 `test` 为 `node --test __tests__/*.test.js`；Task 11 配置前端 `test:e2e` 为 `playwright test` 并准备 Chromium。依赖安装和浏览器准备仅在实施阶段执行。

## 文件职责图

| 路径（相对项目根） | 职责 |
| --- | --- |
| `app/backend/app.js`、`server.js`、`config.js` | 创建可注入应用、启动/退出、配置校验；import 不监听或连外网 |
| `app/backend/db.js`、`scripts/init-db.js`、`docs/database/shooting-statistics-mysql.sql` | MySQL异步连接池、单连接事务及六表初始化SQL |
| `app/backend/domain/types.js`、`events.js`、`grouping.js`、`ranking.js` | JSDoc 公共数据契约、提交后事件、纯分组和排名算法 |
| `app/backend/services/{accounts,imports,training,reception,scoring,promotion,exceptions,queries,mqttSettings}.js` | 对应业务用例；每个文件只承担其命名的职责 |
| `app/backend/mqtt/{normalize,time,client}.js` | 解码与时间、订阅生命周期；不向靶机发布控制消息 |
| `app/backend/middleware/{auth,errorHandler}.js` | JWT验证、角色、令牌版本与统一失败响应 |
| `app/backend/routes/{auth,viewers,imports,training,reception,rankings,exceptions,events,settings,health}.js` | 参数校验、权限与用例调用，不在路由重复业务规则 |
| `app/backend/controllers/authController.js`、`utils/{response,logger}.js` | 调整原认证控制器，沿用响应/日志约定并去除凭据输出 |
| `app/backend/scripts/{init-admin,backup,restore,check-clock}.js` | 本机初始化、一致性备份、停服恢复和只读时间核对 |
| `app/backend/__tests__/*.test.js`、`__tests__/support/{harness,fixtures,broker}.js` | 隔离MySQL测试库、可控时钟、合成名单和隔离 MQTT Broker |
| `app/frontend/src/app/{students,training,live,rankings,settings}/index.jsx` 及各自 `index.module.less` | 五个正式业务页面 |
| `app/frontend/src/component/{RoundTabs,GroupTable,LaneCard,ShotDetails,PromotionPanel,TiePicker}/index.jsx` 及样式 | 页面共享的展示和选择组件 |
| `app/frontend/src/hooks/{useAuth,useTrainingSnapshot}.js`、`api/{client,auth,training}.js` | JWT、请求和 SSE；查询选择存入路由参数 |
| `app/frontend/src/App.jsx`、`app/store/auth.js`、`component/{Nav,Sidebar}`、`constant/{menu.jsx,urls.js}` | 改造既有布局、路由和菜单 |
| `app/frontend/e2e/*.spec.js`、`playwright.config.js`、`e2e/support/app.js` | 真实浏览器测试与本地服务装配 |
| `app/backend/docs/api.md`、`app/README.md`、`app/docker-compose.yml`、`app/backend/Dockerfile`、`app/.github/workflows/ci.yml` | 接口、运行、单服务部署及与现有目录一致的验证 |

## 跨任务接口与数据约定

后端继续 CommonJS；前端继续 ESM。公共类型以 `domain/types.js` 的 JSDoc 为准，不额外引入 TypeScript 构建。

- `Actor = {id:string, role:'admin'|'viewer', username:string}`；角色来自数据库。模板的 `user` 在正式业务中统一为 `viewer`，不接受客户端自报角色。
- `Student = {id,trainingId,externalId,name,organization,gender,age,className,grade,importOrder}`；数据库业务主键为BIGINT UNSIGNED，API统一为十进制字符串；窗口和导入预览令牌仍用UUID，外部证件号/学号只用 `externalId:string`。
- `StudentInput` 为 Student 除去 `id,trainingId`，增加 `rowNumber:number`；性别为 `'男'|'女'|'未知'|null`，年龄为 `number|null`。viewer 投影删除 `externalId`，改为 `externalIdMasked`。
- `Placement = {studentId,groupNo:number,lane:number,gun:'rifle'|'pistol'}`；`Assignment` 另外包含自身 `id`、`roundId`、`groupId`、学生快照和可空的 `sourceAssignmentId/sourceRank/sourceTotalTenths`。
- `Advancer = {student:Student,sourceAssignmentId:string,sourceRank:number,sourceTotalTenths:number,gun:'rifle'|'pistol'}`，按来源正式排名排序。同分显示顺序稳定，但边界资格必须来自管理员明确选择。
- `Clock = {now():number}` 返回 UTC 毫秒；`Transport = {isReady():boolean}` 只有 MQTT 订阅确认成功才为 true。
- `DomainEvent = {type,trainingId?,roundId?,groupId?,revision:number}`；不放证件号、原始消息、凭据。`createEventBus()` 返回 `publish(event)` 和 `subscribe(listener):unsubscribe`；所有发布在事务提交之后。
- `Db = {query(sql,params?):Promise<Row[]>, transaction(fn:(tx)=>Promise<T>):Promise<T>, close():Promise<void>}`；tx提供相同query，事务固定使用一条池连接，beginTransaction后await回调，成功commit、出错rollback，finally释放。数据库ID保持字符串，连接使用UTC。
- `withVenueLock(fn:(connection)=>Promise<T>):Promise<T>` 用同一连接获取带数据库前缀的GET_LOCK，超时失败；finally先显式RELEASE_LOCK，再release连接。所有场地控制及配置更新共用此锁。
- 所有访问数据库或文件的服务方法均为Promise，调用者必须await；只有纯分组、纯排名和纯消息解码保持同步。
- `Envelope = {topic:string,payload:Buffer,retained:boolean,receivedAtMs:number}`。
- `NormalizedShot = {dedupeKey,scoreId:string|null,lane,shotNo,scoreTenths,shotAtMs,deviceId:string|null,x:number|null,y:number|null,project:string|null,reportedPlayer:string|null,canonicalHash}`。
- `normalizeMessage(envelope,{timezone,topicLaneIndex}): {kind:'shot',shot:NormalizedShot}|{kind:'ignored'|'quarantined',reason:string}`；保留原始 Envelope，不在该函数做数据库关联。
- `IngestResult = {status:'accepted'|'duplicate'|'quarantined'|'ignored',messageId,reason?,assignmentId?,groupCompleted?:boolean}`。
- 合表后的领域映射：messageId就是shooting_scores.id，assignmentId就是round_participants.id，trainingId就是第一轮shooting_rounds.id。设备原始scoreId与数据库messageId不同，不额外生成消息实体表。
- `RoundRanking = {roundId,revision,official:boolean,rows:[{assignmentId,studentId,rank,totalTenths,gun,groupId,lane}],incomplete:[...]}`；查询筛选不改变完整排名或晋级来源。
- `PromotionPreview = {sourceRoundId,sourceRevision,n,automaticIds:string[],tieCandidateIds:string[],tieSlots:number,selectedIds:string[],placements:Placement[]}`；选中的是来源 `assignmentId`，避免同学生跨轮混用。
- `TrainingSnapshot = {revision,training,rounds,viewed:{roundId,groupId,assignments,shots},actualReception:{roundId,groupId,state}|null,mqtt:{ready},permissions}`。分数仍以 `scoreTenths` 传输，由前端显示一位小数。
- HTTP 继续 `{code,message,data}`；成功 `code=200`，错误用真实 HTTP 401/403/409/422/503，并添加 `errorKey` 和可选 `details`。所有业务写请求验证JWT、当前账号启停、auth_version和admin；状态修改携带 `expectedRevision`，过期返回 409。

### 数据库约束（Task 1 落地）

唯一DDL来源：`docs/database/shooting-statistics-mysql.sql`，合计6张表：app_users、shooting_rounds、students、shooting_groups、round_participants、shooting_scores。不再创建登录会话或导入批次。

- MySQL业务ID按字符串传输、连接使用UTC和InnoDB事务。
- 第一轮id就是trainingId，同时保存训练与名单来源；学生直接用training_id关联该第一轮。
- 每训练先创建第一轮草稿，再确认一份名单；shooting_rounds.import_key唯一，锁定目标第一轮后原子导入，重复确认幂等，不同文件不覆盖已导入名单。
- source_round_id唯一保证单一后续轮；后续轮指向第一轮和上一轮，学生仍属于原训练。
- 分组窗口存receive_windows；running/paused的active_slot=1唯一，保持全场单组接收。
- shooting_scores仅accepted统计，有效发次唯一，重复delivery_count累加，冲突conflict_count及history_json保留；异常不占发次。
- JWT固定HS256、issuer=shooting-stats、audience=shooting-stats-web，默认2小时；只含sub、ver、iat、exp等必要声明。每次请求查app_users.enabled/role/auth_version。退出与改密码递增版本，使该账号全部旧令牌失效，不维护单设备会话或黑名单。
- 导入预览在受控临时文件，配置在受控JSON文件；初始化只对明确的新空库执行DDL，不增加辅助表。

## HTTP 接口落点

| 接口 | 后端用例与关键规则 |
| --- | --- |
| `POST /api/auth/login`、`logout`；`GET /api/auth/me` | Task 2；Bearer JWT，无Cookie会话/CSRF接口 |
| `GET/POST /api/viewers`；`PATCH /api/viewers/:id` | Task 2；管理员创建或停用浏览账号 |
| `GET/POST /api/trainings`；`GET /api/trainings/:id/students` | Task 3、10；先创建训练，再导入该训练名单 |
| `GET /api/imports/template?format=xlsx|csv`；`POST /api/trainings/:id/imports/preview`；`POST /api/trainings/:id/imports/:previewId/commit` | Task 3；预览绑定训练与管理员，确认后原子导入 |
| `POST /api/rounds/:id/regroup`、`swap` | Task 4；生成或调整未开始第一轮分组 |
| `POST /api/groups/:id/start`、`pause`、`resume`、`next` | Task 5；开始/切组需清零确认 |
| `GET /api/rounds/:id/rankings`；`POST /api/rounds/:id/promotion-preview`、`promotions` | Task 8；整轮排名预览前N名，事务创建复赛 |
| `GET /api/exceptions`、`/api/exceptions/:id`；`POST /api/exceptions/:id/claim` | Task 9；只认领已有原始成绩 |
| `GET /api/trainings/:id/snapshot?roundId=&groupId=`；`GET /api/events` | Task 10；SSE用fetch流和Authorization请求头 |
| `GET/PUT /api/settings/mqtt` | Task 14；管理员操作，不回传密码 |

所有 Task 验证通过后按前述 Git/检查点规则记录完成；下列测试均先写断言、确认失败，再实现，最后运行到通过。

下列代码是关键测试断言示例，省略各测试文件的 import、临时场景装配与清理。`makeStudents(count):Student[]` 由 Task 1 的 fixtures 提供，生成合成文本ID；`shotEnvelope(overrides):Envelope` 由 Task 6 扩展该文件，默认使用11号靶、1发、7.6环和与测试时钟对应的设备时间。数据库服务示例统一使用await，场景变量均按本任务 Interfaces 装配，不在生产代码增加测试入口。

### Task 1: 可测试的应用入口与 MySQL 六表持久化

**Files:** 创建 `app/backend/{server.js,config.js,domain/types.js,domain/events.js,scripts/init-db.js}`、`app/backend/__tests__/{database,health}.test.js`、`app/backend/__tests__/support/{harness,fixtures}.js`、`app/.nvmrc`；使用已提供的 `docs/database/shooting-statistics-mysql.sql`；修改后端app、db、包与锁文件、health/error中间件及配置模板。

**Interfaces:** `openDatabase(config):Db`、`initializeEmptyDatabase(db,sqlPath):Promise<void>`、`createApp({config,db,clock,transport,events,services}):Express`、`createHarness({databaseName,nowMs?,ready?}):Promise<{db,clock,transport,events,setNow,setReady,close}>`、`makeStudents(count):Student[]`。工厂不主动连接外网；server才装配生产服务。

- [ ] 写六表约束测试：独立测试库恰好6表；重复有效发次、重复来源后续轮、第二个running/paused组均拒绝；异常包不占发次；事务抛错后回滚。已有同名表时初始化失败且保留原数据，不以IF NOT EXISTS掩盖结构差异。
```js
test('schema_has_exactly_six_tables', async () => {
  const rows = await h.db.query('SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema=DATABASE()');
  assert.equal(Number(rows[0].n), 6);
});
```
- [ ] 运行 `node --test app/backend/__tests__/database.test.js app/backend/__tests__/health.test.js` 确认新行为测试失败。
- [ ] 实现MySQL连接池与异步事务、场地锁、配置和可注入入口；保留模板mysql2，不在import时连接。health区分数据库/MQTT状态；初始化只由本机明确调用的新空库流程执行。
- [ ] 重跑测试，确认连接回收、事务回滚、锁释放、无默认账号。测试数据库名必须以shooter_test_开头，并由测试创建后删除，不复用用户配置。
- [ ] 保存/提交本任务检查点。

### Task 2: JWT账号登录与两类权限

**Files:** 创建 `app/backend/services/accounts.js`、`routes/viewers.js`、`scripts/init-admin.js`、`__tests__/auth.test.js`；修改现有auth中间件、控制器、路由、seed和配置。不创建会话Store、CSRF中间件或黑名单表。

**Interfaces:** `createAccountsService({db,clock,events})`提供`authenticate(username,password):Promise<{actor:Actor,authVersion:number}>`、`createViewer(actor,input):Promise<Actor>`、`listViewers(actor):Promise<Actor[]>`、`setViewerActive(actor,id,active):Promise<void>`和`invalidateTokens(actor):Promise<void>`；`signToken(actor,authVersion):string`签发JWT。登录响应data为`{token,expiresAt,user:Actor}`。requireAuth验证签名和有效期后查询app_users并对比ver，角色取数据库。

- [ ] 写HTTP测试：错误/过期/篡改JWT为401；viewer写操作403；客户端role=admin不提权；登录返回token且不设置登录Cookie。退出使同账号全部旧JWT失效，停用账号立即拒绝；不允许公开创建开发用户。
```js
test('jwt_login_does_not_create_a_cookie_session', () => {
  assert.equal(typeof login.body.data.token, 'string');
  assert.equal(login.headers['set-cookie'], undefined);
});
```
- [ ] 运行 `node --test app/backend/__tests__/auth.test.js` 确认失败。
- [ ] 沿用bcrypt/jsonwebtoken，固定HS256、issuer/audience和2小时到期。退出/改密码/停用账号时事务递增auth_version并发撤销事件，重新启用也不能恢复旧令牌；不使用token_blacklist查询或数据库失败放行。init-admin本机读取密码，无固定账号；登录请求单独限流。
- [ ] 重跑测试，确认后端重启后有效JWT仍可验证，退出和停用不会因重启而恢复。
- [ ] 保存/提交本任务检查点。

### Task 3: 文件预览、校验与整批导入

**Files:** 创建 `app/backend/imports/{parser,template}.js`、`services/imports.js`、`routes/imports.js`、`services/training.js`、`routes/training.js`、`__tests__/imports.test.js`；修改后端包、锁文件、`app.js`。

**Interfaces:** `parseStudents({buffer,filename}):Promise<{rows:StudentInput[],errors:[{row,column,reason}]}>`；`createImportsService({db,clock})` 产出 `preview(actor,{trainingId,file}):Promise<{id,rows,errors,expiresAt}>`、`commit(actor,{trainingId,previewId}):Promise<{trainingId,count}>`。本任务在services/training.js提供`createTrainingService({db,clock,events})`及`create(actor,{name,mode}):Promise<{trainingId,roundId,revision}>`创建第一轮空草稿；预览绑定上传管理员和trainingId、有效30分钟；默认 10 MiB、10000 行，配置可降低。

- [ ] 写断言：CSV `001234` 不变；18 位文本 ID 不变；16 位以上数值型 Excel ID 报错；同训练重复ID、重复/缺失表头和公式单元格报原行号；BOM、带逗号与多行的引号字段可正确解析；空可选字段不报错。`assert.equal(failedCommitStudentCount,0)`；同 preview 重复提交返回原trainingId；同key不能跨训练提交，另一训练新预览可导入同一ID。

```js
test('csv_preserves_leading_zeroes', async () => {
  const result = await parseStudents({buffer:Buffer.from('组织,用户ID,姓名,性别,年龄,班级,年级\n实验学校,001234,示例学生,,,,\n'),filename:'roster.csv'});
  assert.equal(result.rows[0].externalId, '001234');
});
```
- [ ] 运行 `node --test app/backend/__tests__/imports.test.js` 确认失败。
- [ ] ExcelJS 读取单元格真实类型；csv-parse 不自动 cast，拒绝非法 UTF-8；7 个中文模板列固定，年龄如有值为 `0..120` 整数。生成 CSV/XLSX 模板时将 ID 列置为文本。上传限长，预览只存在服务端；commit从服务端预览读取并校验所属训练；锁定第一轮、检查未开始及未导入，事务内整份写入students和第一轮import_key/文件名/时间。相同key返回原结果，不同key拒绝覆盖，不信任客户端回传rows。
- [ ] 重跑文件和 HTTP 测试，确认有错误、预览过期或跨管理员访问均不能提交。
- [ ] 保存/提交本任务检查点。

### Task 4: 训练创建和第一轮分组

**Files:** 创建 `app/backend/domain/grouping.js`、`__tests__/grouping.test.js`；扩展Task 3的services/training.js、routes/training.js及 `__tests__/support/fixtures.js` 与 `app.js`。

**Interfaces:** `buildFirstPlacements(students:Student[],mode:'rifle'|'pistol'|'mixed'):Placement[]`、`buildNextPlacements(advancers:Advancer[]):Placement[]`；`createTrainingService({db,clock,events})` 在Task 3的create之外产出 `regroup(actor,{roundId,mode,expectedRevision})`、`swap(actor,{roundId,leftAssignmentId,rightAssignmentId,expectedRevision})`，这些用例均返回 `Promise<{trainingId,roundId,revision}>`。

- [ ] 写断言：40 人混合组人数 `[14,14,12]`、末组靶号 `[1..12]`；13 人手枪组人数 `[6,6,1]` 且靶号只在 `9..14`；全 10 人手枪复赛 `[6,4]`；未导入学生时分组拒绝（空草稿训练允许创建）；每人仅一个分配。未开始时交换两个已占靶位保持唯一性；开赛或 revision 过期时 regroup/swap 为 409。

```js
test('mixed_40_forms_14_14_12', () => {
  const placements = buildFirstPlacements(makeStudents(40), 'mixed');
  assert.deepEqual([1,2,3].map(n => placements.filter(p => p.groupNo===n).length), [14,14,12]);
});
```
- [ ] 运行 `node --test app/backend/__tests__/grouping.test.js` 确认失败。
- [ ] 实现纯算法、按 importOrder 排序、学生快照和分组事务，学生从students.training_id读取。交换是在开赛前重排两个靶位，枪种随目标靶位确定；复赛不开放换枪或重排模式。禁止通过删除重建已经开始的轮次改变历史归属。
- [ ] 重跑分组测试，并核对零人不产生空组、末组空靶没有伪造 assignment。
- [ ] 保存/提交本任务检查点。

### Task 5: 唯一接收上下文和手动切组

**Files:** 创建 `app/backend/services/reception.js`、`routes/reception.js`、`__tests__/reception.test.js`；修改 `server.js`、`app.js`。

**Interfaces:** `createReceptionService({db,clock,transport,events})` 产出 `start(actor,{groupId,cleared,expectedRevision})`、`pause(...)`、`resume(...)`、`next(actor,{groupId,cleared,expectedRevision})`、`recoverAfterRestart():Promise<void>`；数据库操作均返回Promise，状态数据为 `{groupId,state,revision,windowId}`。next 返回下一组待开始，不创建接收窗口。

- [ ] 写断言：未清零、MQTT 未 ready、非顺序组均不能 start；两个管理员交叉 start 仅一组占场；相同 start 重试返回原 windowId；13 人满10发但另1人9发时 next=409；暂停不释放场地；resume 创建新窗口且保留发次；重启把 running 变 paused、关闭原窗口。

```js
test('retries_do_not_open_a_second_window', async () => {
  const first = await reception.start(admin, startInput);
  assert.equal((await reception.start(admin, startInput)).windowId, first.windowId);
});
```
- [ ] 运行 `node --test app/backend/__tests__/reception.test.js` 确认失败。
- [ ] 在场地命名锁及MySQL单连接事务内，SELECT FOR UPDATE锁定分组并验证revision和全组完成数；首个 start 即锁定本轮名单。pause 结束窗口，resume 开新窗口，暂停期不属于任何合法自动记分窗口。next 只允许紧邻下一组且 MQTT ready，清零确认需审计；同组回看不调用该用例。
- [ ] 重跑状态测试；测试同时存在两条业务调用时只能获得一个有效场地状态，无部分提交。
- [ ] 保存/提交本任务检查点。

### Task 6: MQTT 消息、靶号、分数与时间规范化

**Files:** 创建 `app/backend/mqtt/{normalize,time}.js`、`__tests__/mqtt-normalize.test.js`；扩展 fixtures。

**Interfaces:** 产出公共 `normalizeMessage`；`parseShotTime(value,timezone):number|null`；纯函数，不连接 Broker。

- [ ] 用用户的 11 号手枪样例断言 `lane=11,shotNo=1,scoreTenths=76`；10 号与11号相同 reportedPlayer 不影响解码。测试 0、10.9 合法，10.95、空字符串、null、布尔值、num=11、Topic/载荷靶号不一致隔离；3 发先于2发均为合法 shot；相同语义键序不同的 JSON 指纹相同。

```js
test('pistol_sample_keeps_lane_and_shot', () => {
  const result = normalizeMessage(shotEnvelope({lane:11,num:1,score:7.6}), {timezone:'Asia/Shanghai',topicLaneIndex:3});
  assert.deepEqual([result.shot.lane,result.shot.shotNo,result.shot.scoreTenths], [11,1,76]);
});
```
- [ ] 运行 `node --test app/backend/__tests__/mqtt-normalize.test.js` 确认失败。
- [ ] 仅接受合法 JSON 对象；无 score 的状态消息 ignored，retained quarantined。按指定两种无时区格式 `yyyy-MM-dd HH:mm:ss.SSS`、`yyyy-MM-dd HH:mm:ss` 和带显式偏移的 ISO 时间严格解析，拒绝不存在日期。去重键为 `id:<scoreId>`，无 ID 时要求 deviceId、时间等必要字段，使用规范化固定字段数组 SHA-256 生成 `fp:`；canonicalHash 排除 reportedPlayer 这类归属提示信息。
- [ ] 重跑测试，核对不同 topic/lane、发次或真实成绩内容不会产生相同 fallback 指纹；不以项目 `m10` 推断枪种。
- [ ] 保存/提交本任务检查点。

### Task 7: 持久记分、完成判定与 MQTT 生命周期

**Files:** 创建 `app/backend/services/scoring.js`、`mqtt/client.js`、`__tests__/scoring.test.js`、`__tests__/mqtt-integration.test.js`、`__tests__/support/broker.js`；修改 `server.js`、后端包与锁文件。

**Interfaces:** `createScoringService({db,clock,transport,events,config})` 产出 `ingest(envelope):Promise<IngestResult>`、`finalizeCompletedRounds():Promise<void>`；另导出 `recordShotTx({tx,clock,transport},{messageId,assignmentId,shot,actorId?,claimReason?}):Promise<{assignmentId,groupCompleted,roundCompleted}>`，要求调用者已开启事务，供 Task 9 复用。`connectMqtt({settings,onEnvelope,onStatus}):{close():Promise<void>}`；`startTestBroker():Promise<{url,publish(topic,payload,{retain?}):Promise<void>,close():Promise<void>}>`。

- [ ] 写断言：重复投递及重开同一 DB 后只计一发；同 ID 不同分数记录 collision；同 assignment 发次不同 ID 冲突不覆盖；按 lane 正确关联而不是 reportedPlayer；乱序补齐后只触发一次完成事件；最后一发重复不生成第二次 completed。旧窗口、暂停期、空靶、开始前、未来超过5000ms均隔离，端点 `shotAtMs===start` 有效；超时偏差不自动放宽。

```js
test('qos_redelivery_counts_once', async () => {
  assert.equal((await scoring.ingest(envelope)).status, 'accepted');
  assert.equal((await scoring.ingest(envelope)).status, 'duplicate');
  assert.equal(Number((await h.db.query("SELECT count(*) AS n FROM shooting_scores WHERE status='accepted'"))[0].n), 1);
});
```
- [ ] 运行 `node --test app/backend/__tests__/scoring.test.js app/backend/__tests__/mqtt-integration.test.js` 确认失败。
- [ ] 每条 Envelope 先规范化，再在事务内先查持久去重，后查实际窗口，插入成绩、更新 revision 和完成状态，提交后发事件。同组所有非空靶完整才结束窗口；全部组完成且 transport ready 才标本轮正式完成。订阅 QoS1、稳定 clientId、clean=false；订阅 ACK 才 ready，ready 后调用 finalizeCompletedRounds 处理离线时已由人工核对补全的轮次；断线事件立即置离线，重连不切组。测试 Broker 仅绑定 loopback 随机端口，不使用真实现场地址。
- [ ] 重跑单元及 Broker 集成测试：断线/重连、retained、重复 QoS 投递、错误 JSON、关闭全部句柄；连接故障不丢数据库成绩。两个适配器不得各自复制记分规则。
- [ ] 保存/提交本任务检查点。

### Task 8: 排名、边界同分和前 N 名复赛

**Files:** 创建 `app/backend/domain/ranking.js`、`services/promotion.js`、`routes/rankings.js`、`__tests__/promotion.test.js`；修改 `app.js`。

**Interfaces:** `rankAssignments(assignmentsWithShots:Array<Assignment & {shots:Array<{shotNo,scoreTenths}>}>):{rows,incomplete}`，仅做纯排名；`createPromotionService({db,clock,events})` 产出 `ranking({roundId,filters}):Promise<RoundRanking>`（补充数据库中的roundId、revision和official）、`preview(actor,{sourceRoundId,n,tieSelection?:string[]}):Promise<PromotionPreview>`、`create(actor,{sourceRoundId,n,tieSelection,reason,sourceRevision}):Promise<{roundId,created:boolean}>`。

- [ ] 写断言：总分 1000、1000、990 名次 `[1,1,3]`，9 发不进正式排名；N 非整数/0/超额拒绝；边界同分选少/选多/混入非边界人拒绝；全10名手枪生成6、4，原枪种不变。第二轮 shots=0、第一轮 totals 不变；重复 create 返回同 roundId；旧 sourceRevision=409；筛选班级后 preview 仍取整轮。

```js
test('promotion_is_idempotent_and_keeps_first_round', async () => {
  const first = await promotion.create(admin, promotionInput);
  assert.equal((await promotion.create(admin, promotionInput)).roundId, first.roundId);
  assert.deepEqual((await promotion.ranking({roundId:sourceRoundId})).rows, beforeRanking.rows);
});
```
- [ ] 运行 `node --test app/backend/__tests__/promotion.test.js` 确认失败。
- [ ] 用整数总分排名，稳定展示顺序不能决定晋级；生成时在事务重新计算来源 revision、自动名额及边界名单，恰好 N 人，保存选择快照和原因，锁定来源轮。每轮可继续创建下一轮，逻辑不写死 round=2；来源不完整时返回409。尚未解开同分时预览 groups 可为空，并返回 tieSlots 供界面提示。
- [ ] 重跑全部晋级边界测试，检查来源 UNIQUE 约束能阻止并发重复创建。
- [ ] 保存/提交本任务检查点。

### Task 9: 异常成绩认领与审计

**Files:** 创建 `app/backend/services/exceptions.js`、`routes/exceptions.js`、`__tests__/exceptions.test.js`；修改 `app.js`。

**Interfaces:** `createExceptionsService({db,clock,transport,events})` 产出 `list(actor,filters)`、`detail(actor,messageId)`、`claim(actor,{messageId,assignmentId,reason,expectedRevision}):Promise<IngestResult>`。认领必须使用已保存原始成绩，事务内传入当前tx并await调用 Task 7 的 `recordShotTx`；自动时间窗口校验可由管理员的明确认领理由替代，分数和发次约束不可绕过。

- [ ] 写断言：无原因、viewer、已用 message、目标发次占用、来源轮已锁定均拒绝；合法迟到消息认领后目标发次增1且有 audit；不可从请求 body 改环数。来源轮认领更新 revision 后，Task 8 的旧预览不能生成下一轮。

```js
test('claim_does_not_rewrite_the_device_score', async () => {
  await exceptions.claim(admin, claimInput);
  assert.equal((await h.db.query('SELECT score_tenths FROM shooting_scores WHERE id=?',[claimInput.messageId]))[0].score_tenths, 76);
});
```
- [ ] 运行 `node --test app/backend/__tests__/exceptions.test.js` 确认失败。
- [ ] 实现异常分页/原因筛选及认领事务；只允许合法 shot 的未关联原始消息。保留所有原始时间与错误原因，不能因人工核对重写原始 JSON；无原始成绩不提供补录入口。
- [ ] 重跑认领与晋级测试，核对失败时无部分成绩或虚假审计成功记录。
- [ ] 保存/提交本任务检查点。

### Task 10: 权威查询、只读投影与实时事件

**Files:** 创建 `app/backend/services/queries.js`、`routes/events.js`、`__tests__/{queries,events}.test.js`；扩展 training/rankings 读路由、accounts令牌撤销事件。

**Interfaces:** `createQueryService({db,transport})` 产出 `listStudents(actor,{trainingId,...filters})`、`listTrainings(actor,filters)`、`snapshot(actor,{trainingId,roundId,groupId}):Promise<TrainingSnapshot>`。`GET /api/events` 使用Authorization Bearer；事件只有 DomainEvent，连接后先发 `snapshot-required`，再发 revision 提示，不从内存重放成绩。

- [ ] 写 HTTP 断言：viewer 列表、快照、排名 JSON 均不包含完整 externalId、raw payload、reportedPlayer 或秘密；admin 在名单核对可得完整 ID。查看另一组后 actualReception 不变；SSE 重连提示重新读库，令牌过期/退出/账号停用时连接终止；事务回滚无事件。事件过多时合并提示，不能因此全站触发模板的200次/15分钟限制。

```js
test('browsing_does_not_switch_actual_reception', async () => {
  const other = await queries.snapshot(viewer, {trainingId,roundId,groupId:otherGroupId});
  assert.equal(other.actualReception.groupId, activeGroupId);
  assert.equal(JSON.stringify(other).includes(fullExternalId), false);
});
```
- [ ] 运行 `node --test app/backend/__tests__/queries.test.js app/backend/__tests__/events.test.js` 确认失败。
- [ ] 实现查询投影与快照中的 viewed/actual 分离；传入的roundId、groupId必须属于选定training，不一致返回422。SSE 15秒心跳，心跳重验JWT与auth_version，并监听令牌撤销立即关闭；关闭连接解除监听。退出、停用账号及令牌过期后的普通读请求同样401。身份信息不放 URL 查询或事件正文。
- [ ] 重跑权限与 SSE 测试，确认断开连接不会留下 listeners，筛选只改变查询结果。
- [ ] 保存/提交本任务检查点。

### Task 11: JWT登录、学生训练与分组页面

**Files:** 修改 `app/frontend/src/{App.jsx,util/request.js,util/token.js,app/store/auth.js,hooks/useAuth.js,app/login/index.jsx,component/Nav/index.jsx,component/Sidebar/index.jsx,constant/menu.jsx,constant/urls.js,index.less}` 及对应既有样式；创建 `src/api/{client,auth,training}.js`、`src/app/{students,training}/index.jsx` 及 Less、`src/component/{RoundTabs,GroupTable}/index.jsx` 及 Less、`e2e/{auth,imports-grouping}.spec.js`、`e2e/support/app.js`、`playwright.config.js`；修改前端包与锁文件。

**Interfaces:** `api/client.js` 暴露 `get(path,params?)`、`post(path,body?)`、`patch(path,body)`、`put(path,body)`、`upload(path,formData)`、`download(path,params?)`，均返回解包后的 data；请求统一携带Bearer JWT。`useAuth()` 返回 `{status,user,isAdmin,login,logout}`，以 `/me` 为权威；auth atom 为唯一前端来源。`RoundTabs({rounds,selectedRoundId,onSelect})`、`GroupTable({groups,onViewGroup,onSwap,readonly})` 不自行写接收状态。

- [ ] 写浏览器用例：标签页刷新后用sessionStorage中有效JWT恢复；伪造APP_USER/role或篡改JWT不能进入admin；过期重定向登录；先建训练再上传40人预览、显示错误行，确认导入后生成14/14/12组且手枪编号9–14；切换轮次不自动 start。e2e/support/app.js 用隔离MySQL测试库与合成账号启动真实后端，禁止加载现场 `.env`。

```js
test('jwt_restores_after_reload', async ({page}) => {
  await page.reload();
  await expect(page.getByRole('heading', {name:'学生与训练',exact:true})).toBeVisible();
});
```
- [ ] 运行 `npm --prefix app/frontend run test:e2e -- e2e/auth.spec.js e2e/imports-grouping.spec.js`，确认缺少页面/契约导致失败。
- [ ] 沿用JWT，将token工具改为sessionStorage，并清理旧localStorage缓存；以/me确认当前账号角色，前端选择不能提权。登录进入/students，旧dashboard转到学生与训练页。请求携带Bearer、不依赖Cookie，支持正确FormData边界。实现先建训练、选择训练名单导入、分组预览与锁定提示，不提供批次页。
- [ ] 重跑用例，再运行 `npm --prefix app/frontend run lint` 和 `npm --prefix app/frontend run build`，确认真实模块可构建。
- [ ] 保存/提交本任务检查点。

### Task 12: 现场成绩、接收操作与断线恢复

**Files:** 创建 `app/frontend/src/app/live/index.jsx` 与 Less、`src/component/{LaneCard,ShotDetails}/index.jsx` 与 Less、`src/hooks/useTrainingSnapshot.js`、`e2e/live.spec.js`；扩展 API training、路由与菜单。

**Interfaces:** `useTrainingSnapshot({trainingId,roundId,groupId}):{snapshot,connection,error,refresh}`；RoundTabs 只改查询路由。`LaneCard({assignment,shots,selected,onSelect})`、`ShotDetails({assignment,shots})`，数据全部来自 snapshot。

- [ ] 写浏览器断言：1–8/9–14分区、0环计一发、未满10发明确显示缺数，整组未完成 next禁用；下一组清零确认后仍待点击start。模拟 SSE断线再连接、快速改groupId让旧请求后到，当前页面只能显示新组；查看旧组时实际接收标识与操作对象不变。viewer看不到写按钮且直接请求403。

```js
test('incomplete_group_cannot_advance', async ({page}) => {
  await expect(page.getByRole('button', {name:'下一组',exact:true})).toBeDisabled();
});
```
- [ ] 运行 `npm --prefix app/frontend run test:e2e -- e2e/live.spec.js` 确认失败。
- [ ] 实现接收控件、清零确认、暂停说明、独立的正在接收对象提示。用fetch读取SSE并携带Authorization，不用URL传令牌；解析跨数据块的UTF-8和事件边界，网络断线可重连，401/403则清理令牌并返回登录、不无限重试。SSE只触发快照刷新，150ms合并；使用 AbortController/请求序号丢弃旧响应，按同一scope的revision防倒退；重连必须先重取快照，浏览器刷新不调用start。源数据可保留但显式显示断线，不能伪装实时在线。
- [ ] 重跑用例并构建，核对空靶不计分母、射击详情含坐标/项目/设备时间，浏览用户不见 reportedPlayer。
- [ ] 保存/提交本任务检查点。

### Task 13: 排名晋级与边界同分页面

**Files:** 创建 `app/frontend/src/app/rankings/index.jsx` 及 Less、`src/component/{PromotionPanel,TiePicker}/index.jsx` 及 Less、`e2e/promotion.spec.js`；扩展前端 API、路由与菜单。

**Interfaces:** `PromotionPanel({roundId,sourceRevision,onCreated})` 消费 Task 8 的 PromotionPreview；`TiePicker({candidates,required,value,onChange})`，value 只包含来源 assignmentId。

- [ ] 写用例：N=10和20预览同步变化；不完整轮次不能生成；边界同分选足剩余名额并填写原因才可确认；过期预览409后重新预览；生成第二轮后第一轮仍可查、第二轮0/10，保留原枪种；viewer可查榜但不能发起晋级。

```js
test('top_n_preview_requires_explicit_creation', async ({page}) => {
  await page.getByLabel('晋级第二轮人数').fill('10');
  await expect(page.getByRole('button', {name:'确认生成第二轮分组',exact:true})).toBeEnabled();
});
```
- [ ] 运行 `npm --prefix app/frontend run test:e2e -- e2e/promotion.spec.js`，确认失败。
- [ ] 实现轮次/组/枪种/组织/班级/年级筛选；有查询过滤时明确晋级依据仍是整轮排名。预览和确认分别调用服务端，创建后锁定N并跳到新轮分组；不在前端直接截榜当作正式晋级结果。
- [ ] 重跑上述测试、lint和build，确认后端冲突能在页面保留上下文并提示，不用前端乐观修改正式排名。
- [ ] 保存/提交本任务检查点。

### Task 14: 异常核对、浏览账号和MQTT设置

**Files:** 创建 `app/frontend/src/app/settings/index.jsx` 及 Less、`e2e/settings.spec.js`；创建 `app/backend/services/mqttSettings.js`、`routes/settings.js`、`__tests__/settings.test.js`；扩展前后端路由与 API。

**Interfaces:** 消费 Task 2、9 的账号与异常接口；`createMqttSettingsService({db,clock,reconnect})` 产出 `read(actor)`、`update(actor,{url,username,password?,topic,topicLaneIndex,expectedRevision})`。reconnect 接受经过校验的 settings 并重建 Task 7 的连接；password缺省表示不改，不接受掩码当新密码。读响应只给 `hasPassword`。

- [ ] 写断言：viewer不能读取设置或异常；admin取不到MQTT密码明文；正在接收或暂停时改Broker=409；无效主题结构或提取索引=422，失败连接不能ready。浏览器验证账号创建/停用，异常只能认领原始消息、不能编辑环数，来源轮锁定时拒绝认领并解释原因。

```js
test('mqtt_settings_do_not_echo_the_password', async () => {
  const result = await mqttSettings.read(admin);
  assert.equal(result.password, undefined);
  assert.equal(result.hasPassword, true);
});
```
- [ ] 运行 `node --test app/backend/__tests__/settings.test.js`、`npm --prefix app/frontend run test:e2e -- e2e/settings.spec.js` 确认失败。
- [ ] 实现 settings 服务，仅在 venue idle 时允许更新连接配置，写入 revision 和审计；UI分别显示保存结果和实际连接状态。账号、异常与配置操作以服务端结果刷新；reportedPlayer/原始身份证仅在管理员核对详情可见，普通日志不记录。
- [ ] 重跑上述测试、lint和build，验证停用账号后其现有页面和SSE连接失效。
- [ ] 保存/提交本任务检查点。

### Task 15: 完整流程、备份恢复及局域网交付

**Files:** 创建 `app/backend/scripts/{backup,restore,check-clock}.js`、`__tests__/backup.test.js`、`app/frontend/e2e/full-training.spec.js`；修改 `app/backend/server.js`、`app/backend/Dockerfile`、`app/docker-compose.yml`、`app/.github/workflows/ci.yml`、`app/backend/docs/api.md`、`app/README.md`、`app/error-codes.md`；按需更新两个 `.env.example`。不删除模板的旧部署文件，文档明确唯一受支持的生产启动路径。

**Interfaces:** `backupDatabase({connectionConfig,destination}):Promise<{path}>` 调用mysqldump --single-transaction --hex-blob --no-tablespaces，目标存在时默认拒绝覆盖；`restoreDatabase({backupPath,targetDatabase,stoppedConfirmed}):Promise<void>` 只导入显式指定的新空库并验证。密码通过受控选项文件/交互提供；备份期不执行DDL，同时备份本机配置文件。`check-clock` 只订阅并报告时差。server退出时先事务关闭接收窗口、记暂停，再关MQTT、HTTP、连接池。

- [ ] 写端到端用例：创建训练并导入合成40人、三组真实测试Broker各10发、手动切组、正式排名、前10名第二轮、第二轮重新记分、两轮历史不变；穿插重复、迟到与断线，最后以数据库总分核对界面。备份期间写入的一致性、恢复后重复去重和保持暂停均有断言。

```js
test('backup_restores_exactly_the_recorded_shots', async () => {
  const restored = openDatabase(restoredConfig);
  assert.equal(Number((await restored.query("SELECT count(*) AS n FROM shooting_scores WHERE status='accepted'"))[0].n), beforeCount);
  await restored.close();
});
```
- [ ] 运行 `node --test app/backend/__tests__/backup.test.js`、`npm --prefix app/frontend run test:e2e -- e2e/full-training.spec.js` 确认失败。
- [ ] 实现备份/停服恢复与时差检查；单后端服务托管 `app/frontend/dist`（修正模板当前错误的 backend/dist 路径），多阶段镜像用Node24、Compose保留MySQL服务并使用8.4镜像、独立数据卷；后端使用专用数据库账号。CI使用隔离MySQL服务和新空测试库，去除默认账户seed，并覆盖正确的app/目录。部署文档写出初始化admin、显式开启MQTT、局域网HOST/Origin配置、清零顺序、服务重启恢复与备份命令；保留协议时钟前提，不承诺不可靠时间下自动归属。
- [ ] 最终运行：`npm --prefix app/backend test`、`npm --prefix app/frontend run lint`、`npm --prefix app/frontend run build`、`npm --prefix app/frontend run test:e2e`。Docker可用时执行 `docker compose -f app/docker-compose.yml config`、构建和使用临时数据卷的健康检查；无Docker时在交付中注明容器未实测，不阻塞已验证的本机方式。用浏览器检查1440px桌面和768px窗口，保存现场页、晋级页、第二轮分组页截图。
- [ ] 保存/提交本任务检查点；交付运行命令、截图、实际通过的验证和仍需现场硬件联调的边界，不把测试Broker结果宣称为真实靶机验收。

## 需求覆盖与计划自检

| 设计范围 | 负责的任务 |
| --- | --- |
| 角色、账号、本机初始化、读接口脱敏 | 2、10、11、14 |
| XLSX/CSV模板、训练内字符串ID、逐行错误、整份导入 | 3、11 |
| 三模式、真实靶号、第一轮调换/锁定、两轮映射 | 4、5、8、11 |
| 10发、0环、逐发详情、手动切组、空靶 | 5、6、7、12 |
| MQTT持久去重、乱序/冲突、窗口/retained/迟到、恢复 | 5、6、7、9、10、12 |
| 总分/分组/枪种排名、前N名、同分、复赛不覆盖 | 8、10、13、15 |
| 异常核对、审计、来源轮锁定 | 7、8、9、14 |
| 局域网、备份、重启、实际部署说明 | 1、15 |

自检要求：逐节对照设计；核对后续任务只引用已定义接口；每项Review Focus均有具名测试归属；所有任务先失败再实现，且以可独立运行的测试或浏览器场景结束。任务15才运行全量交付验证，其他任务不反复扩大无关测试范围。

## 参考依据与交接

- [Node.js 发布状态](https://nodejs.org/en/about/previous-releases)：Node24为LTS；本计划选用本机已存在的24.22.1，不用当前shell的18作为正式运行环境。
- [MySQL 8.4 CHECK约束](https://dev.mysql.com/doc/refman/8.4/en/create-table-check-constraints.html)、[生成列索引](https://dev.mysql.com/doc/refman/8.4/en/create-table-secondary-indexes.html)、[命名锁](https://dev.mysql.com/doc/refman/8.4/en/locking-functions.html)：六表DDL约束及场地控制依据。
- [Express 5 API](https://expressjs.com/en/5x/api/) 与 [jsonwebtoken](https://github.com/auth0/node-jsonwebtoken)：沿用现有Express/JWT，不保存服务端会话。
- [ExcelJS](https://github.com/exceljs/exceljs)、[csv-parse cast](https://csv.js.org/parse/options/cast/)、[Luxon](https://moment.github.io/luxon/api-docs/index.html)：文件单元格类型、字符串导入和明确时区解析的依据。

本次已按用户要求将设计及计划改为MySQL六表方案，并提供SQL及逐表说明；没有修改业务源代码、连接真实靶机或向用户现有数据库执行DDL。自检通过后交用户审阅并选择执行方式。建议当前会话逐任务实施，最后独立审查：状态、记分、晋级共用MySQL数据库和接口，顺序实施更容易保持一致；也可采用逐任务子代理实现与逐项审查，但会增加上下文和审查开销。
