-- MySQL 8 / H2 (MODE=MySQL)，重复启动不覆盖已有记录。
-- 每批内置商家只发布一次。即使管理员删改了商家，重启也不会把它恢复。
CREATE TABLE IF NOT EXISTS catalogEdition (
    edition VARCHAR(40) PRIMARY KEY,
    installedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS userInfo (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    account VARCHAR(30) NOT NULL UNIQUE,
    passwordHash VARCHAR(160) NOT NULL,
    recoveryHash VARCHAR(160) NOT NULL,
    budget DECIMAL(12,2) NOT NULL DEFAULT 0,
    versionNo INT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS merchant (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    userId BIGINT NOT NULL,
    name VARCHAR(60) NOT NULL,
    category VARCHAR(20) NOT NULL,
    price DECIMAL(12,2) NOT NULL,
    image MEDIUMTEXT NOT NULL,
    status VARCHAR(12) NOT NULL,
    contact VARCHAR(40) NOT NULL DEFAULT '',
    phone VARCHAR(25) NOT NULL DEFAULT '',
    address VARCHAR(100) NOT NULL DEFAULT '',
    notes VARCHAR(400) NOT NULL DEFAULT '',
    favorite BOOLEAN NOT NULL DEFAULT FALSE,
    FOREIGN KEY (userId) REFERENCES userInfo(id),
    INDEX idx_merchant_user (userId, id),
    CHECK (price >= 0)
);

CREATE TABLE IF NOT EXISTS expense (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    userId BIGINT NOT NULL,
    merchantId BIGINT,
    title VARCHAR(60) NOT NULL,
    category VARCHAR(20) NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    status VARCHAR(12) NOT NULL,
    payDate DATE NOT NULL,
    notes VARCHAR(400) NOT NULL DEFAULT '',
    FOREIGN KEY (userId) REFERENCES userInfo(id),
    FOREIGN KEY (merchantId) REFERENCES merchant(id) ON DELETE SET NULL,
    INDEX idx_expense_user (userId, payDate),
    CHECK (amount > 0)
);

-- 商家的起价仍由 merchant 维护。方案只保存相对起价的差额，首项差额为零。
CREATE TABLE IF NOT EXISTS merchantPlan (
    merchantId BIGINT NOT NULL,
    planNo INT NOT NULL,
    title VARCHAR(30) NOT NULL,
    summary VARCHAR(70) NOT NULL,
    details VARCHAR(260) NOT NULL,
    extra DECIMAL(12,2) NOT NULL,
    samplePlan BOOLEAN NOT NULL DEFAULT FALSE,
    revision VARCHAR(36) NOT NULL,
    PRIMARY KEY(merchantId, planNo),
    FOREIGN KEY (merchantId) REFERENCES merchant(id) ON DELETE CASCADE,
    CHECK (planNo BETWEEN 1 AND 3 AND extra >= 0)
);

-- 单独保存角色和资料，升级时不改动已有账号、商家或支出表。
CREATE TABLE IF NOT EXISTS userProfile (
    userId BIGINT PRIMARY KEY,
    roleCode VARCHAR(12) NOT NULL DEFAULT 'CUSTOMER',
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    localOnly BOOLEAN NOT NULL DEFAULT FALSE,
    displayName VARCHAR(40) NOT NULL DEFAULT '',
    phone VARCHAR(25) NOT NULL DEFAULT '',
    city VARCHAR(40) NOT NULL DEFAULT '',
    weddingDate DATE,
    FOREIGN KEY (userId) REFERENCES userInfo(id) ON DELETE CASCADE,
    CONSTRAINT chk_profile_roles CHECK (roleCode IN ('ADMIN','CUSTOMER','MERCHANT'))
);

-- 自营服务沿用 merchant 的分类、图片和报价。上架状态和合作状态彼此独立。
CREATE TABLE IF NOT EXISTS merchantPublication (
    merchantId BIGINT PRIMARY KEY,
    published BOOLEAN NOT NULL DEFAULT TRUE,
    versionNo INT NOT NULL DEFAULT 1,
    FOREIGN KEY (merchantId) REFERENCES merchant(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS merchantFavorite (
    userId BIGINT NOT NULL,
    merchantId BIGINT NOT NULL,
    PRIMARY KEY (userId, merchantId),
    FOREIGN KEY (userId) REFERENCES userInfo(id) ON DELETE CASCADE,
    FOREIGN KEY (merchantId) REFERENCES merchant(id) ON DELETE CASCADE
);

-- 预约保存下单时的名称、分类和报价。删除商家不会改变历史订单。
CREATE TABLE IF NOT EXISTS booking (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    userId BIGINT NOT NULL,
    merchantId BIGINT,
    merchantName VARCHAR(60) NOT NULL,
    category VARCHAR(20) NOT NULL,
    price DECIMAL(12,2) NOT NULL,
    eventDate DATE NOT NULL,
    contactName VARCHAR(40) NOT NULL,
    phone VARCHAR(25) NOT NULL,
    notes VARCHAR(400) NOT NULL DEFAULT '',
    status VARCHAR(12) NOT NULL DEFAULT '待审核',
    reply VARCHAR(400) NOT NULL DEFAULT '',
    received DECIMAL(12,2) NOT NULL DEFAULT 0,
    versionNo INT NOT NULL DEFAULT 1,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (userId) REFERENCES userInfo(id),
    FOREIGN KEY (merchantId) REFERENCES merchant(id) ON DELETE SET NULL,
    INDEX idx_booking_user (userId,id),
    INDEX idx_booking_date (merchantId,eventDate,status),
    INDEX idx_booking_status (status,id),
    CHECK (price >= 0 AND received >= 0 AND received <= price)
);

-- 订单保留当时的方案及说明，与商家当前在售方案解耦。老订单无需回填。
CREATE TABLE IF NOT EXISTS bookingPlan (
    bookingId BIGINT PRIMARY KEY,
    planNo INT NOT NULL,
    title VARCHAR(30) NOT NULL,
    summary VARCHAR(70) NOT NULL,
    details VARCHAR(260) NOT NULL,
    notice VARCHAR(400) NOT NULL,
    FOREIGN KEY (bookingId) REFERENCES booking(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS bookingPayment (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    bookingId BIGINT NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    paidOn DATE NOT NULL,
    notes VARCHAR(160) NOT NULL DEFAULT '',
    FOREIGN KEY (bookingId) REFERENCES booking(id),
    INDEX idx_receipt_date (paidOn),
    CHECK (amount > 0)
);

-- 个人筹备待办独立保存。旧账号首次升级时清单为空，不改写婚期、预约或账本。
CREATE TABLE IF NOT EXISTS weddingTask (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    userId BIGINT NOT NULL,
    title VARCHAR(80) NOT NULL,
    dueDate DATE NOT NULL,
    notes VARCHAR(400) NOT NULL DEFAULT '',
    done BOOLEAN NOT NULL DEFAULT FALSE,
    versionNo INT NOT NULL DEFAULT 1,
    FOREIGN KEY (userId) REFERENCES userInfo(id) ON DELETE CASCADE,
    INDEX idx_wedding_task_owner (userId, dueDate, id)
);

-- 喜帖是创建时的独立快照。更改请柬日期不会改动个人婚期或已发出的文件。
CREATE TABLE IF NOT EXISTS weddingInvitation (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    userId BIGINT NOT NULL,
    partnerOne VARCHAR(40) NOT NULL,
    partnerTwo VARCHAR(40) NOT NULL,
    weddingDate DATE NOT NULL,
    startTime VARCHAR(5) NOT NULL DEFAULT '',
    venue VARCHAR(100) NOT NULL,
    address VARCHAR(160) NOT NULL DEFAULT '',
    message VARCHAR(300) NOT NULL DEFAULT '',
    templateId VARCHAR(16) NOT NULL,
    photo MEDIUMTEXT NOT NULL,
    photoPosition INT NOT NULL DEFAULT 50,
    versionNo INT NOT NULL DEFAULT 1,
    updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (userId) REFERENCES userInfo(id) ON DELETE CASCADE,
    INDEX idx_invitation_owner (userId, updatedAt, id),
    CHECK (photoPosition BETWEEN 0 AND 100)
);
