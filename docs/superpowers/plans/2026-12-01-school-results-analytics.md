# School Results Analytics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将晋级入口迁移到轮次与分组，并按已确认草图提供全校完整排名、全年级和每个班级的图表分析。

**Architecture:** 从现有排名逻辑提取一次性轮次读模型，纯函数计算统计，由只读一致性事务提供分析接口。前端复用训练快照与受权限控制的排名接口，使用 React + SVG 呈现分析页和分页完整排名，复用 PromotionPanel 迁移晋级操作。

**Tech Stack:** Node.js >=24.22.1 <25、Express 5、MySQL 8.4/mysql2、React 18、Vite 5、Less、node:test、Playwright/System Chrome；不新增运行时依赖。

**Spec:** [学校成绩分析与轮次晋级设计](../specs/2026-12-01-school-results-analytics-design.md)。页面草图：`.superpowers/brainstorm/97777-1796113169/content/school-analytics-layout.html`。草图仅作布局参考，不能用其演示数据或简化的晋级逻辑替代产品逻辑。

## Global Constraints

- 不更换技术栈，不新增数据库表。
- 单次训练、单个轮次独立统计；第二轮及以后标注“复赛参赛学生”，不合并累计各轮成绩。
- 只统计 accepted 成绩，0 环有效；成绩均值、最高分、分布等仅使用完成 10 发的学生。
- 总环数由十分之一环整数求和；10 发范围为 0–109.0 环。均值显示一位小数，比例一位小数；分桶使用未舍入整数。
- 步枪、手枪在综合指标中明确分列均分和最高分，在比较图中使用两套系列；原有混合模式整轮总分排名及前 N 名晋级规则继续保持。
- 年级分组键为组织 + 年级，班级分组键为组织 + 年级 + 班级；缺失资料计入“未填写”分组。
- 完成者表格分页 20 人；班级图表每页 6 个班级，能够访问全部班级。
- 组织、年级、班级、枪种为公共筛选；分组筛选只用于成绩明细。
- 不设置未经学校确认的及格率、优秀率或体育评价等级。
- 汇总接口不返回证件号、原始 MQTT 数据或设备凭据；明细遵守现有角色脱敏。
- 象牙白页面、深蓝标题；步枪钢蓝、手枪低饱和赭金，红色仅少量用于关键成绩数字。现场成绩布局和颜色不因本次修改变化。
- 不包含报告导出、自定义达标线、跨校排名和跨训练进步分析。
- 当前目录没有 Git；沿用本 checkout，不初始化仓库。每项完成在本计划勾选并记录验证结果；若执行时已有 Git，再按任务提交自身修改，不纳入其他工作。

## Review Focus

1. 不同学校/年级同名班级或字段缺失：筛选和聚合必须保持组合身份，见任务 1、2 的断言及任务 5 浏览器覆盖。
2. 接收中并发写入：一次分析的状态、样本和计数来自同一快照；过期页面请求不能串到另一训练，见任务 2、4。
3. 实际已完成样本为空或只有一种枪：显示“—”与无数据，不补零，也不绘制不存在的系列，见任务 1、5。
4. 晋级抽屉打开期间切换轮次/训练或来源变更：关闭旧面板、丢弃旧响应，不能向错误轮次提交，见任务 3。
5. 年级/班级多、名称长或同分：全部数据可分页访问，文字不溢出，名次保持整轮并列规则，见任务 5、6。

## File Structure

| 文件 | 职责 |
| --- | --- |
| `app/backend/domain/round-results.js`（新） | 在给定 query reader 上批量读取轮次、参赛名单、有效逐发成绩，交给既有 rankAssignments |
| `app/backend/domain/analytics.js`（新） | 组合维度身份、筛选校验及纯统计计算 |
| `app/backend/services/promotion.js`（改） | 委托共享轮次读取；晋级算法与输入契约不变 |
| `app/backend/db.js`（改） | 增加固定连接、显式 REPEATABLE READ 的只读分析快照方法 |
| `app/backend/services/analytics.js`、`routes/analytics.js`（新） | 只读分析服务与受认证保护的 GET 接口 |
| `app/backend/services/index.js`、`app.js`（改） | 注册 analytics 服务/路由 |
| `app/frontend/src/hooks/useRoundRanking.js`（新） | 训练页和成绩页共用的整轮排名加载、响应归属与刷新 |
| `app/frontend/src/app/training/PromotionDrawer.jsx`（新） | 管理员晋级抽屉、固定来源上下文、关闭/焦点行为 |
| `app/frontend/src/app/training/index.jsx`、`component/PromotionPanel/index.jsx`（改） | 晋级入口迁移、成功选择下一轮、上下文重置 |
| `app/frontend/src/app/rankings/useAnalytics.js`（新） | 分析查询、筛选联动、过期请求保护 |
| `app/frontend/src/app/rankings/AnalyticsDashboard.jsx`（新） | 概览、图表、前十名布局 |
| `app/frontend/src/app/rankings/ResultCharts.jsx`（新） | 五类 SVG 图表、图例、可访问数值提示和替代数据表 |
| `app/frontend/src/app/rankings/RankingTable.jsx`（新） | 分页完整排名及分页未完成名单 |
| `app/frontend/src/app/rankings/index.jsx`（改） | 页签、训练/轮次与公共筛选的页面编排 |
| `app/frontend/src/app/rankings/index.less`（新）、`src/index.less`（改） | 限定在 `.results-analytics` 内的页面样式与导入 |

不改写已有 MQTT、分组和晋级算法，不为每个图建立一个 API，不创建通用图表框架。

## Shared Interfaces

### 组合维度与筛选

`dimensionKey(parts)` 返回 `JSON.stringify(parts)`；缺失/空白 grade/className 规范为 null，显示为“未填写年级/班级”，与真实名为“未填写年级”的字符串值保持不同身份。

`AnalyticsFilters = { organizationKey?:string, gradeKey?:string, classKey?:string, gun?:'rifle'|'pistol' }`。

- organizationKey 为 `[organization|null]`，gradeKey 为 `[organization|null,grade|null]`，classKey 为 `[organization|null,grade|null,className|null]` 的 JSON 字符串。
- 无值表示不筛选；null 是键内部合法的缺失维度，不是无筛选。
- 校验数组长度、元素 string/null、组织最长128字、年级/班级最长64字、键最长2048字符；拒绝重复 query 参数、未知参数、非法枪种及不匹配的父子身份，使用 AppError 422。
- 结构合法但本轮无匹配项时返回空结果，而非伪造 0 分。
- 年级/班级自然排序使用 `Intl.Collator('zh-CN',{numeric:true})`。单枪班级列表按该枪均分降序，无完成成绩的班级排后；同均分时用自然顺序稳定排序。双枪不产生混合均分名次。

### 分析接口 DTO

`GET /api/rounds/:id/analytics?organizationKey=&gradeKey=&classKey=&gun=`，使用现有 `{code:200,data}` 包装。

```text
AnalyticsResult = {
  scope: {trainingId:string, roundId:string, roundNo:number, revision:number,
          official:boolean, grouped:boolean, cohort:'all'|'promoted'},
  filters: AnalyticsFilters,
  options: {
    organizations:[{key,label}],
    grades:[{key,label,organizationKey}],
    classes:[{key,label,organizationKey,gradeKey}]
  },
  summary: {importedCount:number|null, participantCount:number, completedCount:number,
            startedCount:number, waitingCount:number, completionRate:number|null},
  guns: {rifle:GunStats,pistol:GunStats},
  grades:[DimensionStats], classes:[DimensionStats],
  distribution:[{key,label,lowerTenths,upperExclusiveTenths,
                 rifle:{count,percent:number|null},pistol:{count,percent:number|null}}],
  series:[{shotNo,rifle:{count,meanTenths:number|null},pistol:{count,meanTenths:number|null}}]
}
GunStats = {participantCount,completedCount,meanTotalTenths:number|null,maxTotalTenths:number|null}
DimensionStats = {key,label,organizationKey,gradeKey?,
                  participantCount,completedCount,startedCount,waitingCount,
                  completionRate:number|null,guns:{rifle:GunStats,pistol:GunStats}}
```

均值保留数值精度，展示层除10并保留一位小数；比例数值使用 0–100。分布区间边界 `[0,200,400,600,800,1000,1091]`；逐发序列固定 shotNo 1–10。

options 基于本轮未筛选参赛快照产生；第一轮未分组时基于导入名单产生。前端按父级筛出合法下级选项。summary.importedCount 仅第一轮有效，为公共筛选对应的导入学生数；未分组时 participantCount=0、完成率 null、成绩均值 null。复赛 importedCount=null，只计算本轮参赛子集。

## Task 1: 提取轮次读模型并实现纯统计计算

**Files:** 新建 `domain/round-results.js`、`domain/analytics.js`、`__tests__/analytics-domain.test.js`；修改 `services/promotion.js`（均位于 `app/backend/`）。

**Interfaces:**
- `loadRoundResults(reader:{query}, roundId:string) -> Promise<RoundResults>`；RoundResults 保持原 loadRanking 的 `{round,roundId,revision,official,rows,incomplete}` 形状。
- `buildAnalytics({results:RoundResults, roster:Student[], filters:AnalyticsFilters}) -> AnalyticsResult`；纯函数，不改输入。
- `validateAnalyticsFilters(query) -> AnalyticsFilters`、`dimensionKey(parts:(string|null)[]) -> string`。
- 保留 promotion.js 的 `loadRanking` 导出为委托兼容入口；调用方仍控制其事务，不能在晋级事务内另开连接。

- [x] **Step 1:** 编写纯统计失败测试；以四名学生构造：步枪完整总分 0、1090，手枪完整500，步枪未完成9发累计900。断言：
  ```js
  assert.equal(a.summary.participantCount, 4);
  assert.equal(a.summary.completedCount, 3);
  assert.equal(a.summary.completionRate, 75);
  assert.equal(a.guns.rifle.meanTotalTenths, 545);
  assert.equal(a.guns.pistol.meanTotalTenths, 500);
  assert.equal(a.series[0].rifle.count, 2);
  assert.equal(a.distribution.reduce((n,b)=>n+b.rifle.count,0), 2);
  ```
  另构造总分恰为199/200/399/400/599/600/799/800/999/1000/1090的完成记录，断言落桶索引分别为0/1/1/2/2/3/3/4/4/5/5。覆盖缺失和真实名为“未填写”的身份不同、跨学校/年级同名班级、无完成成绩和单枪 null、复赛子集、未分组名单计数；冻结输入断言不变。
- [x] **Step 2:** 运行 `node --test app/backend/__tests__/analytics-domain.test.js`；应因模块不存在失败，记录实际失败原因。
- [x] **Step 3:** 提取共享读取，将 shots 一次建 participantId Map，避免原逐学生 filter 的反复遍历；继续调用 rankAssignments。实现上述纯函数，所有图表共享一次遍历结果；options 使用未筛选数据，统计使用筛选后数据。
- [x] **Step 4:** 运行 `node --test app/backend/__tests__/analytics-domain.test.js app/backend/__tests__/promotion.test.js`；全部通过，原晋级/同分/历史不变断言仍通过。
- [x] **Step 5:** 记录任务验证结果及修改文件；存在 Git 时仅提交本任务文件。

## Task 2: 提供一致性快照分析接口

**Files:** 修改 `app/backend/db.js`、`services/index.js`、`app.js`、`docs/api.md`；新建 `services/analytics.js`、`routes/analytics.js`、`__tests__/analytics-api.test.js`、`__tests__/analytics-snapshot.test.js`。

**Interfaces:**
- `db.readSnapshot(fn:(reader:{query})=>Promise<T>) -> Promise<T>`：固定一个连接，在 beginTransaction 前为该事务设置 REPEATABLE READ；使用普通一致性 SELECT，无场地锁，成功提交、异常回滚、finally release。不要改变既有写事务的语义或连接隔离默认值。
- `createAnalyticsService({db}).get({roundId:string, filters:AnalyticsFilters}) -> Promise<AnalyticsResult>`：事务中调用任务1读模型，并以训练第一轮ID读取导入名单供未分组口径；按已分组/未分组需要选择查询，不逐学生查询。
- 路由仅 requireAuth，管理员/浏览用户读取相同匿名 DTO；轮次ID须为正十进制 BIGINT 字符串，最大18446744073709551615，不转 Number。

- [x] **Step 1:** 写 API 失败测试：匿名401、管理员/浏览用户200且 DTO 深度相等；404轮次不存在；422无效ID/组合键/数组型参数/冲突父子身份；结果序列化不含 fixture 的 externalId、姓名、raw_payload、deviceId。真实 ingest 九发时 completedCount=0，第十发后=1且均分可手算。
- [x] **Step 2:** 写快照并发测试：在读模型首次查询后用第二连接提交一发及 revision 更新；同一次 readSnapshot 后续读取必须仍见旧发数/旧revision，下一次调用同时见新值。另断言失败释放连接、未泄露只读事务属性到后续写事务，且统计未增加表数。
- [x] **Step 3:** 运行 `node --test app/backend/__tests__/analytics-api.test.js app/backend/__tests__/analytics-snapshot.test.js`；记录接口/方法缺失的失败。
- [x] **Step 4:** 实现服务、路由和注册；数据库操作限参数化查询。分析响应必须显式构造匿名字段，不能把内部 round 或 student 对象展开进 DTO；API 文档列出筛选键及空值语义。
- [x] **Step 5:** 重跑本任务测试和 `app/backend/__tests__/database.test.js`、`queries.test.js`、`promotion.test.js`；全部通过后记录或提交。

## Task 3: 将晋级迁移到轮次与分组

**Files:** 新建 `app/frontend/src/hooks/useRoundRanking.js`、`src/app/training/PromotionDrawer.jsx`；修改 `src/app/training/index.jsx`、`src/app/rankings/index.jsx`、`src/component/PromotionPanel/index.jsx`、`src/index.less`；更新 `e2e/promotion.spec.js`、`e2e/full-training.spec.js`，新建 `e2e/promotion-location.spec.js`。

**Interfaces:**
- `useRoundRanking({trainingId,roundId,revision,enabled=true}) -> {ranking,loading,error,retry}`：请求既有 `/rounds/:id/rankings`，使用 AbortController+请求序号，scope变化立即清空旧结果；返回数据必须带其请求 roundId。
- `PromotionDrawer({source:{trainingId,roundId,roundNo,revision},ranking,locked,onClose,onCreated})`；挂载以 source.roundId 为 key，父级scope变化卸载。复用 PromotionPanel；保留其 onCreated(newRoundId) 契约。

- [x] **Step 1:** 改已有晋级E2E：从 `/training?trainingId=...` 打开“选出下一轮参赛学生”，继续验证21人同分选10人、原因、靶位预览、新轮零发及旧轮140发；full-training 在轮次页发起晋级。新增断言成绩页无晋级表单、viewer无晋级入口、未完成禁止创建、已锁定显示“查看第2轮”。
- [x] **Step 2:** 加切换保护测试：打开A训练晋级预览后通过URL切至B训练/另一轮，旧抽屉关闭；延迟A预览响应不能恢复A面板或使B提交可用。按Escape关闭、焦点回入口按钮；提交中关闭不导致重复提交。
- [x] **Step 3:** build 后运行 `PLAYWRIGHT_CHANNEL=chrome npm --prefix app/frontend run test:e2e -- e2e/promotion-location.spec.js e2e/promotion.spec.js`；应因入口未迁移失败。
- [x] **Step 4:** 实现管理员工具区入口及抽屉，使用原整轮排名，不以当前组过滤。打开时记录来源；关闭/来源切换时取消异步响应。完善面板请求卸载保护、初始 N=`min(10,完整成绩人数)`、同分信息清空及 busy 禁止重复创建。抽屉使用有标题的 dialog/aria-modal、焦点限制、Escape关闭和焦点恢复；页面后层不可误操作。
- [x] **Step 5:** 成功时清除旧 groupId，通过 `v.select({roundId:newId,groupId:null})` 选择新轮，刷新训练快照；原轮锁定后可查看后续轮。重跑上述测试及 full-training，保留来源名次和枪种不变断言，记录或提交。

## Task 4: 连接分析数据和公共筛选

**Files:** 新建 `app/frontend/src/app/rankings/useAnalytics.js`；重构 `src/app/rankings/index.jsx`；新建 `e2e/analytics-navigation.spec.js`。

**Interfaces:**
- `useAnalytics({trainingId,roundId,revision,filters}) -> {analytics,loading,error,retry}`：调用任务2接口，返回结果绑定训练/轮次/完整筛选身份。
- 任务3 useRoundRanking 提供整轮受权限控制的明细；按相同组合键和枪种过滤得到 displayedRows/incomplete。groupId仅再筛明细，不影响概览或图表。
- 页面 state：tab=`analysis|ranking`、公共 filters、detailGroupId、classPage、rankingPage、incompletePage；公共scope变化重置所有分页，训练/轮次变化清空公共筛选和明细组号。

- [x] **Step 1:** 写浏览器失败测试：默认第一轮，URL显式第二轮尊重选择并显示“复赛参赛学生”；组织/年级/班级联动，切换组织清除不适用年级班级；无匹配时空状态。延迟A分析响应，切B并先返回B，最后释放A，断言A数据不会出现。
- [x] **Step 2:** 增加失败/刷新测试：接口500显示错误+重试而不是0分；同scope刷新失败若保留旧数据，显示“更新失败”；scope变化不保留旧训练数据。分析与明细revision不一致时暂不显示前十名和明细，用“排名更新中”并重试排名，禁止将旧结果伪装为当前统计；重试节流且scope变化取消。
- [x] **Step 3:** build、运行 analytics-navigation，确认因新hook/筛选缺失失败。
- [x] **Step 4:** 实现请求和筛选编排；清除筛选按钮同时重置分页。分析响应中的 options 是完整范围的选项，按父级派生下级；图表点击设置完整组合身份，不能只写一个裸班级字符串。公共筛选不写入全局训练快照或改变实际接收组。
- [x] **Step 5:** 验证浏览器测试通过后记录或提交；不要将草图HTML复制成真实页面或引入虚构数据兜底。

## Task 5: 完成领导分析图表与全部排名

**Files:** 新建 `src/app/rankings/AnalyticsDashboard.jsx`、`ResultCharts.jsx`、`RankingTable.jsx`、`index.less`；修改 `src/app/rankings/index.jsx`、`src/index.less`；新建 `e2e/analytics-dashboard.spec.js`（均在 `app/frontend/`）。

**Interfaces:**
- `AnalyticsDashboard({analytics,leaders,onSelectGrade,onSelectClass,onShowRanking})`：四概览、五类图表及当前范围前十名；leaders来自任务4同revision角色投影，不能直接复用只在现场显示的Sidebar。
- ResultCharts 导出 `GradeChart({rows,onSelect})`、`ClassChart({rows,page,onPage,onSelect})`、`DistributionChart({rows})`、`CompletionChart({rows})`、`ShotTrendChart({rows})`。图例固定步枪/手枪，轴范围总分0–109、单发0–10.9；missing系列不画零柱，图形数值有可聚焦/点击提示。
- `RankingTable({rows,incomplete,groups,groupId,onGroupChange,page,onPage,incompletePage,onIncompletePage,isAdmin})`：完整名单20人/页、未完成20人/页；整轮名次不重排，显示姓名、学号或脱敏标识、组织年级班级、组/靶、枪种、总分及完成进度。

- [x] **Step 1:** 写失败测试：真实导入7个以上班级、21人以上名单，验证班级第2页和完整排名第2页可访问最后数据；两个学校同名年级班级保持不同标签及筛选；空值维度可选且不混入同名文字。
- [x] **Step 2:** 写可手算断言：零环完成者进入排名与最低桶，9发者只进进度；单枪空系列显示“—”；卡片均分与替代数据表相同；筛选前后rank不变且并列1、1、3；viewer不显示原证件号。分组筛选只改变表格，其他图不变。
- [x] **Step 3:** build、运行 analytics-dashboard，确认因图表和分页缺失失败。
- [x] **Step 4:** 实现范围限定 `.results-analytics` 的桌面双列图表+右侧排名，窄屏一列。年级/班级图在首屏，分布/完成情况次之，逐发走势放默认收起的details；完整排名独立页签。每个图附“查看数据表”details、可读图例与完整文本提示，操作不依赖鼠标；不借用现场样式类。
- [x] **Step 5:** 补键盘和触屏数值提示断言；长组织/班级名折行或截断+完整提示，不越界。运行 analytics-dashboard 通过；再跑 `npm --prefix app/frontend run lint`、`npm --prefix app/frontend run build`，记录或提交。

## Task 6: 回归、视觉核对与交付说明

**Files:** 新建 `app/frontend/e2e/analytics-layout.spec.js`；更新 `app/backend/docs/api.md`、`app/README.md`、`docs/implementation-verification.md`；保存 `docs/screenshots/school-results-*.png`。

**Interfaces:** 不增加业务接口，验证任务1–5集成结果。所有测试仍只使用 shooter_test_* 库、私有测试MQTT与合成学生；不连接用户业务库和真实靶机。

- [x] **Step 1:** 加布局断言：1920×1080、1366×768、768×900、390×844，页面无横向溢出，图表/标签/数值提示在卡片内；长名称、多班级分页、空数据、单枪、进行中、正式和复赛状态均可读。截图保存代表性桌面和窄屏。
- [x] **Step 2:** 设置终端 Node24 PATH：`export PATH=/Users/quanta/.nvm/versions/node/v24.22.1/bin:$PATH`，先运行后端本次纯函数与接口测试，再运行 `npm --prefix app/backend test`。备份测试所需 MYSQL_BIN、MYSQLDUMP_BIN 指向 `/tmp/shooter-mysql84/mysql-8.4.11-macos15-arm64/bin/` 对应文件。私有MySQL未启动时按既有验证说明启动，不能换连生产实例。
- [x] **Step 3:** 运行 frontend lint/build，然后 `PLAYWRIGHT_CHANNEL=chrome npm --prefix app/frontend run test:e2e -- e2e/analytics-navigation.spec.js e2e/analytics-dashboard.spec.js e2e/analytics-layout.spec.js e2e/promotion-location.spec.js e2e/promotion.spec.js e2e/full-training.spec.js e2e/compact-groups.spec.js e2e/professional-theme.spec.js e2e/lane-containment.spec.js e2e/live-colors.spec.js`。只在结果确实通过后标记通过；失败先定位并记录原因，修复后重跑受影响检查。
- [x] **Step 4:** 浏览器人工核对完整排名入口、全部班级分页、柱形下钻、替代数据表、晋级预览及焦点恢复；确认现场大屏的14卡片、十发padding、原色值仍保持。更新API/README使用说明与验证记录，将旧设计第9/10节入口描述指向本设计，避免旧文档仍引导去成绩页晋级。
- [x] **Step 5:** 记录最终变更文件与实际测试结果；若有Git提交本任务文档及测试。交付时明确已实现范围、测试证据和仍待现场硬件联调的既有限制，不将草图截图当作产品验证截图。

## Execution Environment and Checkpoints

上述命令均从 `/Users/quanta/Downloads/demo/shooter` 执行；每次 shell 命令独立设置 Node24 PATH，或通过工具 env 配置。DB和浏览器测试在沙箱中可能需要对本机socket/loopback权限的受控升级；沿用既有自动审核，不反复向用户询问已授权的隔离测试。

执行方式沿用用户此前显式选择的 executing-plans：本会话直接实施。任务按1→2、3、4→5→6推进；不要求新worktree、不初始化Git、不自动发布、不执行真实学校数据写入。用户已审阅并确认继续，六项任务已完成；最终验证为后端51/51、完整浏览器25/25、lint/build通过。

## Plan Self-Review

- 设计各部分覆盖：统计口径→任务1/2；晋级迁移→任务3；公共筛选和异步状态→任务4；五图、全部名单和可访问性→任务5；视觉/集成/文档→任务6。
- DTO、接口路径、组合键和页大小在所有任务中一致；读模型通过reader复用，避免嵌套开事务；未分组与复赛分母分开处理。
- Review Focus五项分别有明确的域/API/E2E测试归属；未引入额外数据库表或图表依赖。
- 每个任务包含失败验证、最小实现、通过验证与记录步骤；没有在计划中写出完整产品实现。
