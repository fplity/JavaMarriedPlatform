-- 禧联云协作与履约。只建新表，原有预算、待办、预约和喜帖不被重写。
CREATE TABLE IF NOT EXISTS service_calendar (
    merchant_id BIGINT NOT NULL,
    served_on DATE NOT NULL,
    capacity INT NOT NULL,
    PRIMARY KEY (merchant_id,served_on),
    FOREIGN KEY (merchant_id) REFERENCES merchant(id) ON DELETE CASCADE,
    CHECK (capacity BETWEEN 0 AND 100)
);

CREATE TABLE IF NOT EXISTS campaign (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    merchant_id BIGINT NOT NULL,
    plan_no INT NOT NULL DEFAULT 0,
    revision VARCHAR(36) NOT NULL DEFAULT '',
    title VARCHAR(60) NOT NULL,
    mode_code VARCHAR(12) NOT NULL,
    benefit DECIMAL(12,2) NOT NULL,
    threshold_fee DECIMAL(12,2) NOT NULL DEFAULT 0,
    starts_on DATE NOT NULL,
    ends_on DATE NOT NULL,
    service_from DATE NOT NULL,
    service_to DATE NOT NULL,
    min_days INT NOT NULL DEFAULT 0,
    first_only BOOLEAN NOT NULL DEFAULT FALSE,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    FOREIGN KEY (merchant_id) REFERENCES merchant(id) ON DELETE CASCADE,
    INDEX idx_campaign_period (merchant_id,enabled,starts_on,ends_on)
);

-- 旧订单没有关联行，沿用原审核路径。已售套餐与优惠快照不随活动、商家变化。
CREATE TABLE IF NOT EXISTS fulfillment (
    booking_id BIGINT PRIMARY KEY,
    seller_id BIGINT,
    step_code VARCHAR(16) NOT NULL,
    list_price DECIMAL(12,2) NOT NULL,
    discount DECIMAL(12,2) NOT NULL DEFAULT 0,
    offer_title VARCHAR(60) NOT NULL DEFAULT '',
    proposed_price DECIMAL(12,2),
    seller_note VARCHAR(300) NOT NULL DEFAULT '',
    FOREIGN KEY (booking_id) REFERENCES booking(id) ON DELETE CASCADE,
    FOREIGN KEY (seller_id) REFERENCES userInfo(id),
    INDEX idx_fulfill_shop (seller_id,step_code)
);

CREATE TABLE IF NOT EXISTS booking_campaign (
    booking_id BIGINT PRIMARY KEY,
    campaign_id BIGINT NOT NULL,
    rule_text VARCHAR(500) NOT NULL,
    FOREIGN KEY (booking_id) REFERENCES booking(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS inbox_message (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    subject VARCHAR(60) NOT NULL,
    body VARCHAR(500) NOT NULL,
    page_code VARCHAR(24) NOT NULL,
    opened BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES userInfo(id) ON DELETE CASCADE,
    INDEX idx_inbox (user_id,opened,id)
);
CREATE TABLE IF NOT EXISTS service_review (
    booking_id BIGINT PRIMARY KEY,
    stars INT NOT NULL,
    comment_text VARCHAR(400) NOT NULL,
    photo MEDIUMTEXT NOT NULL,
    reply VARCHAR(400) NOT NULL DEFAULT '',
    visible BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (booking_id) REFERENCES booking(id) ON DELETE CASCADE,
    CHECK (stars BETWEEN 1 AND 5)
);
CREATE TABLE IF NOT EXISTS shop_chat (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    merchant_id BIGINT NOT NULL,
    customer_id BIGINT NOT NULL,
    from_shop BOOLEAN NOT NULL,
    body VARCHAR(500) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (merchant_id) REFERENCES merchant(id) ON DELETE CASCADE,
    FOREIGN KEY (customer_id) REFERENCES userInfo(id) ON DELETE CASCADE,
    INDEX idx_chat (merchant_id,customer_id,id)
);

-- 每条新咨询与自己的站内通知对应。旧聊天无需回填，待回复始终由最后一条发言决定。
CREATE TABLE IF NOT EXISTS chat_notice (
    notice_id BIGINT PRIMARY KEY,
    chat_id BIGINT NOT NULL UNIQUE,
    FOREIGN KEY (notice_id) REFERENCES inbox_message(id) ON DELETE CASCADE,
    FOREIGN KEY (chat_id) REFERENCES shop_chat(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS site_feedback (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    author_id BIGINT NOT NULL,
    category VARCHAR(16) NOT NULL,
    body VARCHAR(1000) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reply VARCHAR(1000) NOT NULL DEFAULT '',
    replied_by BIGINT,
    replied_at TIMESTAMP NULL DEFAULT NULL,
    reply_seen BOOLEAN NOT NULL DEFAULT FALSE,
    FOREIGN KEY (author_id) REFERENCES userInfo(id) ON DELETE CASCADE,
    FOREIGN KEY (replied_by) REFERENCES userInfo(id),
    INDEX idx_feedback_author (author_id,reply_seen,replied_at,id),
    INDEX idx_feedback_pending (replied_at,id)
);

-- 没有设置时只接受管理员当次下达的回复指令。账号停用或登录版本改变后，原授权失效。
CREATE TABLE IF NOT EXISTS feedback_auto_reply (
    author_role VARCHAR(16) PRIMARY KEY,
    admin_id BIGINT NOT NULL,
    admin_version INT NOT NULL,
    FOREIGN KEY (admin_id) REFERENCES userInfo(id) ON DELETE CASCADE
);

-- 共享空间和个人资料分开。成员表的主键确保一个账号同一时刻只有一个空间。
CREATE TABLE IF NOT EXISTS wedding_room (
    host_id BIGINT PRIMARY KEY,
    room_name VARCHAR(60) NOT NULL,
    ceremony_day DATE,
    budget DECIMAL(12,2) NOT NULL DEFAULT 0,
    venue VARCHAR(100) NOT NULL DEFAULT '',
    seats_limit INT NOT NULL DEFAULT 0,
    invite_hash VARCHAR(64) UNIQUE,
    valid_until TIMESTAMP,
    version_no INT NOT NULL DEFAULT 1,
    FOREIGN KEY (host_id) REFERENCES userInfo(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS wedding_member (
    user_id BIGINT PRIMARY KEY,
    host_id BIGINT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES userInfo(id) ON DELETE CASCADE,
    FOREIGN KEY (host_id) REFERENCES wedding_room(host_id) ON DELETE CASCADE
);
-- 只对外返回离散变更号。成员可得知有更新，无需持续下载相册、礼金和宾客明细。
CREATE TABLE IF NOT EXISTS room_revision (
    host_id BIGINT PRIMARY KEY,
    revision_no BIGINT NOT NULL,
    FOREIGN KEY (host_id) REFERENCES wedding_room(host_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS room_card (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    host_id BIGINT NOT NULL,
    author_id BIGINT NOT NULL,
    kind VARCHAR(16) NOT NULL,
    title VARCHAR(100) NOT NULL,
    description VARCHAR(500) NOT NULL DEFAULT '',
    caption VARCHAR(50) NOT NULL DEFAULT '',
    amount DECIMAL(12,2) NOT NULL DEFAULT 0,
    due_on DATE,
    done BOOLEAN NOT NULL DEFAULT FALSE,
    attachment MEDIUMTEXT NOT NULL,
    version_no INT NOT NULL DEFAULT 1,
    FOREIGN KEY (host_id) REFERENCES wedding_room(host_id) ON DELETE CASCADE,
    FOREIGN KEY (author_id) REFERENCES userInfo(id),
    INDEX idx_room_kind (host_id,kind,id)
);
CREATE TABLE IF NOT EXISTS room_favorite (
    host_id BIGINT NOT NULL,
    member_id BIGINT NOT NULL,
    merchant_id BIGINT NOT NULL,
    PRIMARY KEY(host_id,member_id,merchant_id),
    FOREIGN KEY (host_id) REFERENCES wedding_room(host_id) ON DELETE CASCADE,
    FOREIGN KEY (member_id) REFERENCES userInfo(id),
    FOREIGN KEY (merchant_id) REFERENCES merchant(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS room_booking (
    host_id BIGINT NOT NULL,
    booking_id BIGINT NOT NULL,
    PRIMARY KEY(host_id,booking_id),
    FOREIGN KEY (host_id) REFERENCES wedding_room(host_id) ON DELETE CASCADE,
    FOREIGN KEY (booking_id) REFERENCES booking(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS room_letter (
    host_id BIGINT PRIMARY KEY,
    partner_one VARCHAR(40) NOT NULL,
    partner_two VARCHAR(40) NOT NULL,
    wedding_date DATE NOT NULL,
    start_time VARCHAR(5) NOT NULL,
    venue VARCHAR(100) NOT NULL,
    address VARCHAR(160) NOT NULL,
    message VARCHAR(300) NOT NULL,
    template_id VARCHAR(16) NOT NULL,
    photo_position INT NOT NULL DEFAULT 50,
    photo MEDIUMTEXT NOT NULL,
    FOREIGN KEY (host_id) REFERENCES wedding_room(host_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS banquet_table (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    host_id BIGINT NOT NULL,
    title VARCHAR(32) NOT NULL,
    seats INT NOT NULL,
    xpos INT NOT NULL,
    ypos INT NOT NULL,
    version_no INT NOT NULL DEFAULT 1,
    UNIQUE (host_id,title),
    UNIQUE (host_id,xpos,ypos),
    CHECK (seats BETWEEN 1 AND 40),
    FOREIGN KEY (host_id) REFERENCES wedding_room(host_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS household (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    host_id BIGINT NOT NULL,
    guest_name VARCHAR(50) NOT NULL,
    circle_name VARCHAR(30) NOT NULL,
    invited INT NOT NULL,
    attendance VARCHAR(12) NOT NULL DEFAULT '待回复',
    total INT NOT NULL DEFAULT 0,
    children INT NOT NULL DEFAULT 0,
    hotel INT NOT NULL DEFAULT 0,
    shuttle INT NOT NULL DEFAULT 0,
    diet VARCHAR(120) NOT NULL DEFAULT '',
    wishes VARCHAR(200) NOT NULL DEFAULT '',
    table_id BIGINT,
    token_hash VARCHAR(64) UNIQUE,
    arrived BOOLEAN NOT NULL DEFAULT FALSE,
    version_no INT NOT NULL DEFAULT 1,
    FOREIGN KEY (host_id) REFERENCES wedding_room(host_id) ON DELETE CASCADE,
    FOREIGN KEY (table_id) REFERENCES banquet_table(id) ON DELETE SET NULL,
    INDEX idx_party (host_id,table_id),
    CHECK (invited BETWEEN 1 AND 40 AND total BETWEEN 0 AND 40)
);
CREATE TABLE IF NOT EXISTS ceremony_step (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    host_id BIGINT NOT NULL,
    start_min INT NOT NULL,
    duration_min INT NOT NULL,
    title VARCHAR(60) NOT NULL,
    lead_name VARCHAR(40) NOT NULL,
    backup VARCHAR(200) NOT NULL DEFAULT '',
    progress VARCHAR(12) NOT NULL DEFAULT '待开始',
    version_no INT NOT NULL DEFAULT 1,
    FOREIGN KEY (host_id) REFERENCES wedding_room(host_id) ON DELETE CASCADE,
    INDEX idx_step_room (host_id,start_min)
);
