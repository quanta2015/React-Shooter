-- 打靶数据统计系统：MySQL 精简版数据库设计（6 张表）
-- 版本：2026-11-30 / v3
-- 目标：MySQL 8.4 + InnoDB；使用的语法兼容 MySQL 8.0.16 及以后。
-- 使用：先创建一个新的专用数据库，再用 mysql --database=专用库 < 本文件 导入。
-- 本文件不创建或选择数据库，不删除表，不插入固定账号，不修改现有业务数据。
-- 导入时如果同名表已存在则报错，避免误认为已有表结构已被升级。
-- 所有 DATETIME(3) 保存 UTC；应用将设备无时区时间按 Asia/Shanghai 转成 UTC。
-- 表及每个字段均附中文 COMMENT；详见同目录 shooting-statistics-mysql.md。

SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- 1. 系统账号：管理员、浏览用户和现场大屏用户。JWT验证后读取账号权限，不保存登录会话。
CREATE TABLE app_users (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '系统账号主键；API 按十进制字符串传输',
    username VARCHAR(64) NOT NULL COMMENT '登录用户名，不能由前端自行指定权限',
    password_hash VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT '密码安全散列，禁止存明文',
    role ENUM('admin', 'viewer', 'guest') NOT NULL DEFAULT 'viewer' COMMENT 'admin 管理员；viewer 数据浏览用户；guest 现场大屏用户',
    display_name VARCHAR(64) NULL COMMENT '界面显示名称',
    enabled TINYINT UNSIGNED NOT NULL DEFAULT 1 COMMENT '1 启用；0 停用，停用后拒绝已有令牌',
    auth_version INT UNSIGNED NOT NULL DEFAULT 1 COMMENT '令牌版本；退出或修改密码时递增，无需会话或令牌黑名单表',
    created_by BIGINT UNSIGNED NULL COMMENT '创建账号的管理员；首次本机初始化可为空',
    action_history JSON NULL COMMENT '本账号创建、启停等操作记录数组，含操作者、时间、原因',
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间 UTC',
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间 UTC',
    PRIMARY KEY (id),
    UNIQUE KEY uk_app_users_username (username),
    KEY idx_app_users_creator (created_by),
    CONSTRAINT fk_app_users_creator FOREIGN KEY (created_by) REFERENCES app_users (id),
    CONSTRAINT ck_app_users_enabled CHECK (enabled IN (0, 1)),
    CONSTRAINT ck_app_users_auth_version CHECK (auth_version >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='系统登录账号；管理员、数据浏览和现场大屏账号，不包含学生档案';

-- 2. 训练及轮次：先创建第一轮草稿，再导入该训练学生；复赛关联来源轮次。
-- 第一轮root_round_id/source_round_id均为空；后续轮root指向第一轮，source指向上一轮。
CREATE TABLE shooting_rounds (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '轮次主键；第一轮 ID 同时作为 API 的 trainingId',
    root_round_id BIGINT UNSIGNED NULL COMMENT '同次训练的第一轮 ID；第一轮自身为空',
    source_round_id BIGINT UNSIGNED NULL COMMENT '晋级来源轮次；第一轮为空，每个来源最多一个后续轮',
    round_no SMALLINT UNSIGNED NOT NULL COMMENT '本次训练内的轮次序号，从 1 开始',
    training_name VARCHAR(128) NOT NULL COMMENT '训练名称快照；各轮保留相同训练名称',
    mode ENUM('rifle', 'pistol', 'mixed') NOT NULL COMMENT 'rifle 步枪；pistol 手枪；mixed 混合',
    top_n INT UNSIGNED NULL COMMENT '本轮从来源轮选取的晋级人数；第一轮为空',
    import_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT '第一轮名单的导入预览令牌，用于确认幂等；不是独立批次',
    original_filename VARCHAR(255) NULL COMMENT '第一轮导入名单的文件名；后续轮为空',
    imported_at DATETIME(3) NULL COMMENT '第一轮名单导入时间 UTC；未导入时为空',
    promotion_snapshot JSON NULL COMMENT '晋级名单、来源名次、来源分数、来源版本和同分选择原因',
    status ENUM('draft', 'active', 'completed') NOT NULL DEFAULT 'draft' COMMENT '待开始、进行中、已完成',
    revision INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '乐观锁版本；成绩或名单变化后递增',
    started_at DATETIME(3) NULL COMMENT '本轮首次开始接收时间 UTC；有值后禁止重分第一轮',
    completed_at DATETIME(3) NULL COMMENT '全部有效参赛学生完成 10 发的时间 UTC',
    locked_at DATETIME(3) NULL COMMENT '已生成下一轮后锁定来源成绩的时间 UTC',
    created_by BIGINT UNSIGNED NOT NULL COMMENT '创建本轮的管理员',
    action_history JSON NULL COMMENT '建轮、锁定、晋级及边界同分选择的审计数组',
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间 UTC',
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间 UTC',
    PRIMARY KEY (id),
    UNIQUE KEY uk_shooting_rounds_import (import_key),
    UNIQUE KEY uk_shooting_rounds_source (source_round_id),
    UNIQUE KEY uk_shooting_rounds_number (root_round_id, round_no),
    KEY idx_shooting_rounds_created (created_at),
    KEY idx_shooting_rounds_creator (created_by),
    CONSTRAINT fk_shooting_rounds_root FOREIGN KEY (root_round_id) REFERENCES shooting_rounds (id),
    CONSTRAINT fk_shooting_rounds_source FOREIGN KEY (source_round_id) REFERENCES shooting_rounds (id),
    CONSTRAINT fk_shooting_rounds_creator FOREIGN KEY (created_by) REFERENCES app_users (id),
    CONSTRAINT ck_shooting_rounds_origin CHECK (
        (round_no = 1 AND root_round_id IS NULL AND source_round_id IS NULL AND top_n IS NULL)
        OR (round_no >= 2 AND root_round_id IS NOT NULL AND source_round_id IS NOT NULL
            AND top_n IS NOT NULL AND top_n >= 1)
    ),
    CONSTRAINT ck_shooting_rounds_complete CHECK (status <> 'completed' OR completed_at IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='训练与比赛轮次合并表；第一轮保存训练信息，后续轮保存独立复赛信息';

-- 3. 学生档案：直接归属训练第一轮，不建立导入批次实体。
CREATE TABLE students (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '学生记录主键；与证件号不同',
    training_id BIGINT UNSIGNED NOT NULL COMMENT '所属训练的第一轮ID；应用必须验证该记录确为第一轮',
    external_id VARCHAR(64) COLLATE utf8mb4_bin NOT NULL COMMENT '身份证号或学号；字符串，保留前导零',
    name VARCHAR(64) NOT NULL COMMENT '学生姓名',
    organization VARCHAR(128) NOT NULL COMMENT '学生所属学校或组织',
    gender ENUM('男', '女', '未知') NULL COMMENT '性别；未填写可为空',
    age TINYINT UNSIGNED NULL COMMENT '年龄；未填写可为空',
    class_name VARCHAR(64) NULL COMMENT '班级',
    grade VARCHAR(64) NULL COMMENT '年级',
    import_order INT UNSIGNED NOT NULL COMMENT '本训练内的名单顺序，从1开始，第一轮按此分组',
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '导入时间 UTC',
    PRIMARY KEY (id),
    UNIQUE KEY uk_students_training_external (training_id, external_id),
    UNIQUE KEY uk_students_training_order (training_id, import_order),
    KEY idx_students_filters (training_id, organization, grade, class_name),
    CONSTRAINT fk_students_training FOREIGN KEY (training_id) REFERENCES shooting_rounds (id),
    CONSTRAINT ck_students_age CHECK (age IS NULL OR age <= 120),
    CONSTRAINT ck_students_order CHECK (import_order >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='直接归属训练的学生档案；训练内外部ID唯一，跨训练允许同一学生';

-- 4. 分组：保留状态、接收窗口和全场唯一接收组，不另拆辅助表。
CREATE TABLE shooting_groups (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '分组主键',
    round_id BIGINT UNSIGNED NOT NULL COMMENT '所属比赛轮次',
    group_no SMALLINT UNSIGNED NOT NULL COMMENT '本轮组号，从 1 开始',
    status ENUM('waiting', 'running', 'paused', 'completed') NOT NULL DEFAULT 'waiting' COMMENT '待开始、接收中、暂停、已完成',
    active_slot TINYINT GENERATED ALWAYS AS (
        CASE WHEN status IN ('running', 'paused') THEN 1 ELSE NULL END
    ) STORED COMMENT '场地占用标记；唯一索引确保全场最多一个运行或暂停组',
    revision INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '组状态与成绩进度版本',
    cleared_at DATETIME(3) NULL COMMENT '管理员最近确认靶机已清零的时间 UTC',
    cleared_by BIGINT UNSIGNED NULL COMMENT '确认清零的管理员',
    current_window_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT '当前或最后一个接收窗口 UUID',
    receive_started_at DATETIME(3) NULL COMMENT '当前或最后一个窗口开始时间 UTC',
    receive_ended_at DATETIME(3) NULL COMMENT '窗口结束时间 UTC；正在接收时为空',
    receive_windows JSON NULL COMMENT '本组所有接收窗口数组，记录窗口 ID、startAt、endAt',
    completed_at DATETIME(3) NULL COMMENT '组内全部学生完成 10 发的时间 UTC',
    action_history JSON NULL COMMENT '开始、暂停、恢复、清零、切组和重启恢复的审计数组',
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间 UTC',
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间 UTC',
    PRIMARY KEY (id),
    UNIQUE KEY uk_shooting_groups_number (round_id, group_no),
    UNIQUE KEY uk_shooting_groups_identity (id, round_id),
    UNIQUE KEY uk_shooting_groups_active (active_slot),
    KEY idx_shooting_groups_clearer (cleared_by),
    CONSTRAINT fk_shooting_groups_round FOREIGN KEY (round_id) REFERENCES shooting_rounds (id),
    CONSTRAINT fk_shooting_groups_clearer FOREIGN KEY (cleared_by) REFERENCES app_users (id),
    CONSTRAINT ck_shooting_groups_number CHECK (group_no >= 1),
    CONSTRAINT ck_shooting_groups_running CHECK (
        status <> 'running' OR (current_window_id IS NOT NULL
            AND receive_started_at IS NOT NULL AND receive_ended_at IS NULL)
    ),
    CONSTRAINT ck_shooting_groups_paused CHECK (status <> 'paused' OR receive_ended_at IS NOT NULL),
    CONSTRAINT ck_shooting_groups_complete CHECK (status <> 'completed' OR completed_at IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='轮次内的射击分组，同时保存接收时间窗口、唯一场地占用和切组历史';

-- 5. 每轮参赛名单：区分同一学生在第一轮与复赛的不同靶位和成绩。
CREATE TABLE round_participants (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '本轮参赛记录主键，成绩归属该记录',
    round_id BIGINT UNSIGNED NOT NULL COMMENT '所属轮次，用于保证每轮每人只参赛一次',
    group_id BIGINT UNSIGNED NOT NULL COMMENT '所属分组；复合外键确保分组属于同一轮次',
    student_id BIGINT UNSIGNED NOT NULL COMMENT '来源学生记录，复赛沿用该学生 ID',
    lane TINYINT UNSIGNED NOT NULL COMMENT '真实靶位：步枪 1-8，手枪 9-14',
    gun ENUM('rifle', 'pistol') NOT NULL COMMENT '本轮枪种，与靶位范围一致',
    student_snapshot JSON NOT NULL COMMENT '参赛时学生资料快照；浏览接口必须去掉完整证件号',
    source_participant_id BIGINT UNSIGNED NULL COMMENT '上一轮对应参赛记录，第一轮为空',
    source_rank INT UNSIGNED NULL COMMENT '晋级时的来源轮排名，第一轮为空',
    source_total_tenths SMALLINT UNSIGNED NULL COMMENT '来源轮总成绩快照，整数十分之一环，最大1090',
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '分组生成时间 UTC',
    PRIMARY KEY (id),
    UNIQUE KEY uk_round_participants_student (round_id, student_id),
    UNIQUE KEY uk_round_participants_lane (group_id, lane),
    UNIQUE KEY uk_round_participants_identity (id, lane),
    KEY idx_round_participants_group_round (group_id, round_id),
    KEY idx_round_participants_student (student_id),
    KEY idx_round_participants_source (source_participant_id),
    CONSTRAINT fk_round_participants_round FOREIGN KEY (round_id) REFERENCES shooting_rounds (id),
    CONSTRAINT fk_round_participants_group FOREIGN KEY (group_id, round_id) REFERENCES shooting_groups (id, round_id),
    CONSTRAINT fk_round_participants_student FOREIGN KEY (student_id) REFERENCES students (id),
    CONSTRAINT fk_round_participants_source FOREIGN KEY (source_participant_id) REFERENCES round_participants (id),
    CONSTRAINT ck_round_participants_lane CHECK (
        (gun = 'rifle' AND lane BETWEEN 1 AND 8)
        OR (gun = 'pistol' AND lane BETWEEN 9 AND 14)
    ),
    CONSTRAINT ck_round_participants_rank CHECK (source_rank IS NULL OR source_rank >= 1),
    CONSTRAINT ck_round_participants_total CHECK (source_total_tenths IS NULL OR source_total_tenths <= 1090)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='学生每轮的分组与靶位分配；保留晋级来源，第一轮和复赛记录互不覆盖';

-- 6. 射击成绩与消息：仅accepted统计，异常和重复信息保留在同一条记录。
CREATE TABLE shooting_scores (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '消息及成绩记录主键',
    dedupe_key VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT '持久去重键：id:ScoreID 或 fp:摘要；非法包使用 raw:摘要',
    score_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT '设备原始 ScoreID；没有时用规范化指纹去重',
    canonical_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT '规范化成绩内容摘要，用于识别同ID不同内容的冲突',
    participant_id BIGINT UNSIGNED NULL COMMENT '有效成绩所属参赛记录；未认领异常消息为空',
    lane TINYINT UNSIGNED NULL COMMENT '消息中的真实靶位；异常包可为空',
    shot_no TINYINT UNSIGNED NULL COMMENT '第几发；只有 accepted 的 1-10 发参与统计',
    score_tenths SMALLINT UNSIGNED NULL COMMENT '单发整数十分之一环，例如7.6环存76；有效范围0-109',
    accepted_shot_no TINYINT GENERATED ALWAYS AS (
        CASE WHEN status = 'accepted' THEN shot_no ELSE NULL END
    ) STORED COMMENT '有效发次唯一键；异常消息为空，不占用学生有效发次',
    x DECIMAL(12,4) NULL COMMENT '弹着点 X 坐标；原始完整精度仍保存在原始包',
    y DECIMAL(12,4) NULL COMMENT '弹着点 Y 坐标；原始完整精度仍保存在原始包',
    project_name VARCHAR(128) NULL COMMENT '射击项目名称，只作核对',
    device_id VARCHAR(160) NULL COMMENT '靶机设备标识，只作核对与去重',
    topic VARCHAR(512) NOT NULL COMMENT 'MQTT 原始 Topic，靶号取第4段并与lane核对',
    raw_payload MEDIUMBLOB NOT NULL COMMENT '原始消息字节，保留非JSON和非法UTF-8，不向浏览用户开放',
    is_retained TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'MQTT retained 标记；保留消息不自动计分',
    shooting_at DATETIME(3) NULL COMMENT '设备射击时间转换后的 UTC，解析失败可为空',
    received_at DATETIME(3) NOT NULL COMMENT '后端首次收到该消息的时间 UTC',
    last_received_at DATETIME(3) NOT NULL COMMENT '最近一次重复投递到达时间 UTC',
    delivery_count INT UNSIGNED NOT NULL DEFAULT 1 COMMENT '包含首次在内的投递次数；相同内容重发只累加计数',
    conflict_count INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '同去重键不同内容的次数；原成绩仍有效时也能检索冲突',
    status ENUM('pending', 'accepted', 'quarantined', 'ignored') NOT NULL DEFAULT 'pending' COMMENT '待处理、有效成绩、待核对、非成绩消息',
    reason VARCHAR(255) NULL COMMENT '隔离或忽略原因，例如旧组迟到、同一发冲突',
    claimed_by BIGINT UNSIGNED NULL COMMENT '手动认领原始成绩的管理员',
    claimed_at DATETIME(3) NULL COMMENT '手动认领时间 UTC',
    claim_reason VARCHAR(255) NULL COMMENT '手动认领原因；不可改写原始分数',
    history_json JSON NULL COMMENT '冲突原始包和人工认领审计；普通重复包只记次数，不另建投递表',
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '处理状态最近更新时间 UTC',
    PRIMARY KEY (id),
    UNIQUE KEY uk_shooting_scores_dedupe (dedupe_key),
    UNIQUE KEY uk_shooting_scores_valid_shot (participant_id, accepted_shot_no),
    KEY idx_shooting_scores_participant_lane (participant_id, lane),
    KEY idx_shooting_scores_exceptions (status, received_at),
    KEY idx_shooting_scores_lane_time (lane, shooting_at),
    KEY idx_shooting_scores_claimer (claimed_by),
    CONSTRAINT fk_shooting_scores_participant FOREIGN KEY (participant_id, lane) REFERENCES round_participants (id, lane),
    CONSTRAINT fk_shooting_scores_claimer FOREIGN KEY (claimed_by) REFERENCES app_users (id),
    CONSTRAINT ck_shooting_scores_retained CHECK (is_retained IN (0, 1)),
    CONSTRAINT ck_shooting_scores_delivery CHECK (delivery_count >= 1),
    CONSTRAINT ck_shooting_scores_assignment CHECK (
        (status = 'accepted' AND participant_id IS NOT NULL
            AND lane IS NOT NULL AND lane BETWEEN 1 AND 14
            AND shot_no IS NOT NULL AND shot_no BETWEEN 1 AND 10
            AND score_tenths IS NOT NULL AND score_tenths BETWEEN 0 AND 109
            AND shooting_at IS NOT NULL)
        OR (status <> 'accepted' AND participant_id IS NULL)
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='合并原始MQTT消息、异常记录和有效单发成绩；仅accepted参与完成数与排名';

CREATE TABLE IF NOT EXISTS live_display_control (
 id TINYINT UNSIGNED PRIMARY KEY,
 training_id BIGINT UNSIGNED NULL, round_id BIGINT UNSIGNED NULL, group_id BIGINT UNSIGNED NULL,
 revision INT UNSIGNED NOT NULL DEFAULT 0, updated_by BIGINT UNSIGNED NULL,
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 CONSTRAINT ck_display_singleton CHECK(id=1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
INSERT IGNORE INTO live_display_control(id) VALUES(1);
