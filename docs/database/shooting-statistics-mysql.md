# 打靶数据统计系统：MySQL 数据库设计（6表版）

日期：2026-11-30，版本v3。按用户最新要求移除登录会话表和导入批次表。

建表文件：[shooting-statistics-mysql.sql](./shooting-statistics-mysql.sql)，包含表及字段中文注释，不带删除语句、固定账号或真实学生资料。

## 1. 六张表及各自用途

数据库使用MySQL 8.4、InnoDB、utf8mb4，沿用现有mysql2/promise。

| 表名 | 功能 | 主要内容 |
| --- | --- | --- |
| `app_users` | 系统账号 | 管理员、浏览账号、密码散列、权限、启停、令牌版本 |
| `shooting_rounds` | 训练及比赛轮次 | 第一轮训练与名单来源、复赛来源、前N名与状态 |
| `students` | 学生档案 | 所属训练、组织、身份证/学号、姓名、性别、年龄、班级、年级 |
| `shooting_groups` | 射击分组 | 每轮组号、接收状态、清零确认、接收时间窗口 |
| `round_participants` | 每轮参赛名单 | 学生本轮的组号、枪种、真实靶位及晋级来源 |
| `shooting_scores` | 单发成绩与消息 | 原始消息、有效成绩、异常、重复与冲突 |

不建登录会话、导入批次、总分或排名表。学生、每轮参赛记录和逐发成绩继续分开，保证复赛不覆盖初赛。

## 2. 两项简化如何落地

### 不保存登录会话

管理员和浏览用户仍使用账号密码登录，沿用模板已有JWT依赖，签发HS256令牌，默认有效2小时。请求通过Authorization: Bearer携带，不创建服务端会话或令牌黑名单。

令牌只含账号ID、auth_version、签发和到期时间、固定issuer/audience。每次请求验证签名、固定算法和时效，再读取账号启停、当前角色与令牌版本。app_users.auth_version在退出或改密码时递增，旧令牌无效。**此方案退出会使该账号在所有浏览器上的令牌失效，不区分单独设备退出。**

前端在当前标签页sessionStorage保存令牌，刷新可继续使用，关闭标签页后清除；不存密码。SSE使用带Authorization请求头的fetch流，不将JWT放在URL中；每15秒重验，退出与停用时关闭相关连接。JWT_SECRET至少32字节随机值，无默认密钥。首次管理员由本机初始化，不提供通用密码。

### 不建立导入批次

每份名单直接归入一次训练：

1. 创建训练，填写名称，生成第一轮草稿，其ID作为trainingId。
2. 在该训练下上传Excel/CSV，预览、校验。
3. 确认后事务写入students，training_id指向该第一轮；第一轮保存import_key、原文件名、导入时间。
4. 选择模式，确认第一轮分组并开始比赛；复赛仍选用该训练已有学生。

首版每个训练确认一份名单。另一份名单创建另一训练，同一身份证可出现在不同训练。已有相同import_key返回原结果；已有不同key时拒绝覆盖已导入名单。预览文件绑定管理员和trainingId，30分钟到期；确认时锁定第一轮并检查未开始。数据库唯一import_key还会阻止同一预览跨训练重复提交。

不再提供批次列表或批次选择页面，直接选择训练查看其学生和比赛。

## 3. 每张表的功能

### 3.1 app_users：谁可以登录

只保存admin、viewer和guest（现场成绩大屏），不为学生创建账号。username唯一，password_hash为安全散列，enabled控制停用，auth_version使旧JWT失效，action_history保留账号管理记录。没有登录会话记录。

### 3.2 students：本次训练的学生

training_id直接指向所属训练的第一轮；服务端必须验证引用的是第一轮。同训练内external_id唯一、import_order唯一，不同训练允许相同学生。

external_id始终是文本，保留前导零，Excel长数值ID丢失精度时拒绝导入。组织、性别、年龄、班级和年级直接保存，不另建字典表。后续轮使用同一训练的学生，重新创建参赛记录；不得跨训练随意引用。

### 3.3 shooting_rounds：第一轮和第二轮如何关联

第一轮同时保存一次训练的名称、导入文件信息和模式，因此不再额外建立 training 表。先创建第一轮草稿，再导入这次训练的名单。第一轮import_key唯一，记录一次确认导入；原始文件名和导入时间也保存在第一轮。

| 轮次 | root_round_id | source_round_id | round_no | top_n |
| --- | --- | --- | --- | --- |
| 第一轮 | NULL | NULL | 1 | NULL |
| 第二轮 | 第一轮ID | 第一轮ID | 2 | 例如10 |
| 第三轮（如需要） | 第一轮ID | 第二轮ID | 3 | 从第二轮选取的人数 |

API 的 `trainingId` 就是第一轮 `id`。查训练列表即查 `root_round_id IS NULL` 的记录；查某次训练全部轮次，取第一轮自身及 root_round_id 指向它的记录。

`promotion_snapshot` 保存选中的来源参赛记录、来源分数和名次、同分边界选择及管理员原因。`locked_at` 表示本轮已产生下一轮，禁止再更改影响晋级的来源成绩。`source_round_id` 唯一，保证同一来源只能生成一个直接后续轮。

业务事务另行校验：来源轮和第一轮属于同一次训练；根记录确为第一轮；新轮序号为来源序号加1；top_n等于实际名单人数。SQL外键只能保证被引用记录存在，不能独立证明整条晋级链的业务含义。

### 3.4 shooting_groups：每轮中的第几组

同一轮的 `group_no` 唯一。状态为 waiting、running、paused、completed。当前窗口用 `current_window_id`、`receive_started_at`、`receive_ended_at` 表示，全部窗口保存在 `receive_windows` JSON 中。

暂停时结束当前窗口，恢复时新建窗口；不把暂停期间成绩自动计入。管理员清零确认保存 `cleared_at/cleared_by`；整组完成后手动切下一组，下一组仍需点击开始。

`active_slot` 是只读生成列：running/paused 时为1，其他状态为NULL。其唯一索引保证整个场地最多一个运行或暂停组；空值允许多个，因此可以有任意数量待开始或已完成的组。无需单独的场地状态表。

开赛、切组、重启恢复和MQTT配置更新还要经过统一的场地控制锁，防止“刚检查空闲、另一请求立即开赛”的竞态；锁只用于短控制操作，不在每发成绩处理期间长期持有。

### 3.5 round_participants：谁站在哪个靶位

每条记录代表“某学生在某轮某组某靶位参赛一次”。第一轮和第二轮创建不同记录，成绩按该记录 ID 归属。

关键约束：同一轮同一学生只能一条记录；同一组同一靶位只能一人；步枪必须在1–8号，手枪必须在9–14号。分组与轮次使用复合外键，避免把第一轮记录挂到第二轮组内。

`student_snapshot` 保存本轮参赛时的学生信息，后续再导入或改名不改变历史。`source_participant_id/source_rank/source_total_tenths` 保存复赛来源。服务端要额外校验学生属于该训练，来源学生相同、来源轮正确、复赛枪种不变。

### 3.6 shooting_scores：原始消息与实际成绩合一

每个不同的设备消息一行，`status='accepted'` 才是有效成绩；quarantined 用于迟到、发次冲突、时间异常等；ignored 是不参与计分的状态消息。这样不需要分别管理消息表、异常表和成绩表。

`raw_payload` 用二进制字段保存原始字节，所以非JSON或非法UTF-8也可留证。完整学生证件号可能仍在原始包里，只允许管理员核对，不向浏览接口返回。

重复处理规则：

- `dedupe_key` 全局唯一；有ScoreID时为 `id:...`，否则使用规范化指纹；无法规范化的非法包用原Topic和字节摘要生成 `raw:...`。
- 相同内容重发只累加 `delivery_count` 和更新 `last_received_at`，不另建投递记录，不增加学生发数。
- 同ID不同内容保留首次原始包，将冲突内容及原因追加到 `history_json` 并递增 `conflict_count`；不能覆盖先前已计分成绩。异常查询同时包含 `status='quarantined'` 和 `conflict_count>0`，避免原记录仍为accepted时看不到冲突。
- `accepted_shot_no` 仅在 accepted 时为发次；唯一索引 `(participant_id,accepted_shot_no)` 保证每人每发只计一次。
- 异常消息在认领前 participant_id 为空，因此不会占用学生的有效发次。认领必须使用原始包，记录管理员、原因和时间，不能改环数。

分数 7.6 环存为76；10发合计整数后再除10显示。0环有效，10发的合法总分范围为0–1090（整数十分之一环）。**没有总分表，也没有排名表。**

## 4. 核心查询示例

以下是参数化业务查询的示意，不包含在建表 SQL 中；应用用预处理参数替换 `@training_id/@round_id/@group_id`。

查询某次训练的所有轮次：

```sql
SELECT id, round_no, source_round_id, top_n, status
FROM shooting_rounds
WHERE id = @training_id OR root_round_id = @training_id
ORDER BY round_no;
```

查询某轮或某组已完成学生的排名（`@group_id` 为NULL时查整轮）：

```sql
WITH totals AS (
    SELECT p.id AS participant_id, p.student_id, p.group_id, p.lane, p.gun,
           COUNT(s.id) AS shot_count,
           COALESCE(SUM(s.score_tenths), 0) AS total_tenths
    FROM round_participants AS p
    LEFT JOIN shooting_scores AS s
      ON s.participant_id = p.id AND s.status = 'accepted'
    WHERE p.round_id = @round_id
    GROUP BY p.id, p.student_id, p.group_id, p.lane, p.gun
)
SELECT RANK() OVER (ORDER BY total_tenths DESC) AS ranking,
       participant_id, student_id, group_id, lane, gun, shot_count,
       total_tenths, total_tenths / 10.0 AS total_score
FROM totals
WHERE shot_count = 10
  AND (@group_id IS NULL OR group_id = @group_id)
ORDER BY total_tenths DESC, participant_id;
```

本查询只取已完成10发的学生；本轮尚未全部完成时必须标“临时排名”。复赛的前N名始终以来源轮完整排名为准，不因页面查询筛选而改变晋级范围。同分名次并列，最终前N名边界仍由管理员选足人数，不能把排序中的 participant_id 当晋级规则。

## 5. MySQL事务与应用层职责

1. 复用现有 `mysql2/promise` 连接池。事务从池取得一个 connection，后续所有查询使用这一个 connection，完成 commit/rollback 后才 release；不能在事务中混用 `pool.query`。
2. 数据库主键使用BIGINT UNSIGNED；后端启用 `supportBigNumbers:true,bigNumberStrings:true`，前端与API继续把所有ID当字符串，不转JavaScript Number。
3. 开始、暂停、恢复、切组与接收进度变化使用行锁 `SELECT ... FOR UPDATE` 并校验revision。原始消息去重和有效发次另有唯一键兜底。
4. 场地控制使用带数据库前缀的 `GET_LOCK('shooting_stats:field_control', 5)`，整段操作绑定同一池连接；finally显式 RELEASE_LOCK，再归还连接。命名锁不会随commit/rollback自动释放；没有拿到锁时不继续执行操作。
5. 每发记分先查持久去重，再锁定对应组并核对当前时间窗口、轮次和靶位。成绩写入、完成判定、版本递增及操作历史在同一事务内；提交后才推送SSE。
6. `receive_windows`、`action_history`、`history_json` 均在持有对应行锁时追加，避免两个请求互相覆盖JSON内容。源组和参赛记录开赛后不可随意改动。
7. 预览临时文件和MQTT配置文件位于受控 DATA_DIR，不通过静态目录暴露；写配置用临时文件+原子替换，并纳入场地控制锁。文件不是新的数据库表。
8. 数据库时间统一UTC，mysql2使用UTC配置，连接设 `time_zone='+00:00'`；展示按现场时区转换。

SQL约束负责唯一性、引用存在性、枪种/靶号范围和有效成绩必填项；“同组所有学生满10发才能切组”“来源轮已完成”“来源轮锁定”“时间窗口有效”等业务规则由事务内的服务端校验负责。

## 6. 初始化、备份与精简的取舍

建表文件只应导入新建的专用数据库。已有模板数据库不要直接覆盖；实现已在隔离的 MySQL 8.4 测试库执行DDL并验证约束，未向用户现有数据库执行DDL。

备份采用 InnoDB 一致性逻辑备份，例如 `mysqldump --single-transaction --hex-blob --no-tablespaces`，期间不执行DDL；同时备份受控的MQTT配置文件。恢复导入新的数据库再验证，不在运行中的数据库上覆盖。密码通过交互或受控选项文件提供，不写进脚本参数或文档。

精简后的取舍：

- 接收窗口和审计是小规模JSON历史，适合固定14靶位；不提供独立通用审计日志检索平台。
- 正常重复投递只计次数和最近时间，不为每次重复保存一整条重复包；内容冲突和人工操作仍保留历史。
- 导入预览、系统配置、首版版本记录不再占数据库表。
- 保留账号、学生、每轮参赛和逐发成绩这些必要关系，确保角色权限、历史查询和重复记分保护。

认证及实时接口参考：[jsonwebtoken](https://github.com/auth0/node-jsonwebtoken)、[SSE接口](https://html.spec.whatwg.org/multipage/server-sent-events.html)。

MySQL语法依据：[CHECK约束](https://dev.mysql.com/doc/refman/8.4/en/create-table-check-constraints.html)、[生成列索引](https://dev.mysql.com/doc/refman/8.4/en/create-table-secondary-indexes.html)、[命名锁](https://dev.mysql.com/doc/refman/8.4/en/locking-functions.html)、[mysqldump](https://dev.mysql.com/doc/refman/8.4/en/mysqldump.html)。

## 7. 本次验证范围

已核对6表数量、表字段中文注释、外键引用、唯一约束、有效发次和场地占用设计，并完成独立静态审阅。设计、SQL说明和实施计划中的数据库方案已统一为MySQL六表方案。

2026-11-30 已使用项目私有 MySQL 8.4.11 实例完成真实建表、事务回滚、唯一约束、窗口状态、成绩去重及备份恢复测试；所有测试仅创建和删除 shooter_test_* 临时库。未连接或修改用户现有数据库。部署仍需对专用新空库执行初始化，并完成现场硬件联调。


## 2026-12-14：共享大屏控制状态

在原六张业务表之外增加 `live_display_control` 单行表（总计七表），保存场地共享的训练、轮次、组别、选择版本、更新账号及时间。手机选择不会修改成绩或接收归属。现有库执行 `node scripts/migrations/display-control.js`；可重复执行，不覆盖已有选择。六表旧备份可恢复，恢复脚本会补建空的共享状态表。
