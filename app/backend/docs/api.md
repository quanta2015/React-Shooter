# 业务接口

API前缀 `/api`；成功 `{code:200,data}`，失败HTTP401/403/409/422/503并含 `message,errorKey`。所有业务接口需 `Authorization: Bearer <JWT>`；写入及账号、异常、配置查询仅管理员。ID为十进制字符串，成绩为整数十分之一环。

| 接口 | 输入 / 行为 |
|---|---|
| POST /auth/login | username,password → token,expiresAt,user；不接受客户端角色 |
| GET /auth/me | 当前账号；按数据库启停、角色、auth_version验证 |
| POST /auth/logout | 该账号全部旧令牌失效 |
| POST /auth/password | currentPassword,password；成功后重新登录 |
| GET/POST /viewers | 浏览账号列表 / username,password,displayName |
| PATCH /viewers/:id | enabled:boolean；停用与重新启用均不会恢复旧令牌 |
| GET/POST /trainings | 列表 / name,mode(rifle/pistol/mixed)创建第一轮草稿 |
| GET /trainings/:id/students | search,organization,grade,className；浏览账号ID脱敏 |
| GET /imports/template | format=csv或xlsx，返回模板文件 |
| POST /trainings/:id/imports/preview | multipart file；10MiB、10000人、预览30分钟 |
| POST /trainings/:id/imports/:previewId/commit | 只从服务端预览原子导入，不接收客户端rows |
| POST /rounds/:id/regroup | mode,expectedRevision；仅未开始第一轮 |
| POST /rounds/:id/swap | leftAssignmentId,rightAssignmentId,expectedRevision |
| GET /trainings/:id/snapshot | roundId,groupId仅改变查询；actualReception不受影响 |
| GET /trainings/:id/rankings | 当前训练全部轮次累计总排名前10名，返回trainingId、rows（studentId、student、gun、totalTenths、rank）；仅纳入所有已分配轮次均完整10发的学员，同分并列，浏览账号学号脱敏 |
| POST /groups/:id/start | cleared:true,expectedRevision；MQTT就绪且场地空闲 |
| POST /groups/:id/pause、resume | expectedRevision；恢复开新窗口，保留发次 |
| POST /groups/:id/next | cleared:true,expectedRevision；整组完成，下一组仍待开始 |
| GET /rounds/:id/rankings | groupId,gun,organization,className,grade只筛选展示；official标记正式排名 |
| GET /rounds/:id/analytics | organizationKey,gradeKey,classKey,gun；本轮一致性快照的匿名概览、年级/班级统计、成绩分布和逐发均分 |
| POST /rounds/:id/promotion-preview | n,tieSelection?；返回sourceRevision和同分待选名额 |
| POST /rounds/:id/promotions | n,tieSelection,reason,sourceRevision；事务重算并锁定来源 |
| GET /exceptions | page,reason,lane,from,to；每页50条，返回total/pages，异常或同ID冲突 |
| GET /exceptions/:id | 管理员查看原始消息文本及base64 |
| POST /exceptions/:id/claim | assignmentId,roundId,groupId,reason,expectedRevision；原始环数/发次不可改 |
| GET/PUT /settings/mqtt | 修改url,username,password?,topic,topicLaneIndex=3,expectedRevision；不回传密码 |
| GET /events | fetch SSE + Authorization；snapshot-required提示重新取快照，15秒心跳重新鉴权 |
| GET /health | 数据库与MQTT状态；数据库故障503，MQTT离线仍可查询 |

没有登录会话、导入批次、公开测试建用户、模拟计分或任意补录接口。MQTT接收与管理员异常认领共用同一事务记分规则。浏览用户不能获得完整证件号、原始载荷或MQTT配置。

## 学校分析

`GET /rounds/:id/analytics` 允许管理员和浏览账号读取，返回相同的匿名统计，不含姓名、证件号或原始消息。`scope` 包含训练/轮次ID、轮次号、revision、整轮official、是否已分组和all/promoted范围；`summary` 为参赛/完成/进行中/未开始人数及完成率；`guns` 分列步枪/手枪均分和最高分，`grades/classes` 为维度汇总，`distribution` 为总成绩区间人数和占各枪完整样本比例，`series` 为固定完整样本的1–10发均分。分值保持十分之一环数值，比例为0–100；无有效样本均分/比例为null，不补零。

筛选键为JSON数组字符串，通过URLSearchParams编码：organizationKey=`["学校甲"]`，gradeKey=`["学校甲","八年级"]`，classKey=`["学校甲","八年级","1班"]`；缺失字段使用数组内部的null，省略参数表示不筛选。拒绝数组型重复参数、未知参数、非法JSON及冲突父子身份。gun仅rifle/pistol。响应options提供本轮完整维度选项，前端按父级联动，不用同名班级的裸字符串合并不同组织/年级。

只有accepted且完整10发的学生参与成绩统计；未完成者只参与进度。区间为0–<20、20–<40、40–<60、60–<80、80–<100、100–109环。第一轮未分组时显示importedCount，participantCount=0；复赛只含晋级参赛记录，importedCount=null。所有组完成前official=false，不因筛选范围全部完成变为正式结果。

晋级API不变，页面入口已迁至“轮次与分组”，整轮官方排名作为选拔依据，分析筛选不改变晋级范围。
