-- AI 助手的数据只按用户保存，原有账号、服务、预约和收款均不做改写。
CREATE TABLE IF NOT EXISTS assistantItem (
    itemKey VARCHAR(48) NOT NULL,
    ownerId BIGINT NOT NULL,
    kind VARCHAR(16) NOT NULL,
    title VARCHAR(100) NOT NULL,
    payload MEDIUMTEXT NOT NULL,
    cover MEDIUMTEXT,
    fingerprint VARCHAR(64),
    linkedId BIGINT,
    revision INT NOT NULL DEFAULT 1,
    changedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(ownerId,itemKey),
    FOREIGN KEY(ownerId) REFERENCES userInfo(id) ON DELETE CASCADE,
    INDEX idx_ai_item_list(ownerId,kind,changedAt),
    INDEX idx_ai_image(ownerId,fingerprint)
);

CREATE TABLE IF NOT EXISTS servicePromotion (
    promotionId VARCHAR(36) PRIMARY KEY,
    merchantId BIGINT NOT NULL,
    planNo INT NOT NULL,
    planRevision VARCHAR(36) NOT NULL,
    serviceVersion INT NOT NULL,
    originalPrice DECIMAL(12,2) NOT NULL,
    discount DECIMAL(12,2) NOT NULL,
    orderStart DATE NOT NULL,
    orderEnd DATE NOT NULL,
    eventStart DATE NOT NULL,
    eventEnd DATE NOT NULL,
    exclusions VARCHAR(480) NOT NULL DEFAULT '',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    FOREIGN KEY(merchantId) REFERENCES merchant(id) ON DELETE CASCADE,
    INDEX idx_ai_eligible(merchantId,planNo,active),
    CHECK (discount > 0 AND discount < originalPrice),
    CHECK (orderStart <= orderEnd AND eventStart <= eventEnd)
);

-- 预约核价快照独立于店铺和当前活动，原始订单金额即最终应付金额。
CREATE TABLE IF NOT EXISTS bookingPromotion (
    bookingId BIGINT PRIMARY KEY,
    promotionId VARCHAR(36) NOT NULL,
    originalPrice DECIMAL(12,2) NOT NULL,
    discount DECIMAL(12,2) NOT NULL,
    ruleText VARCHAR(640) NOT NULL,
    FOREIGN KEY(bookingId) REFERENCES booking(id) ON DELETE CASCADE
);

-- 服务端的脱敏诊断记录不包含请求体、联系方式、堆栈或会话标识。
CREATE TABLE IF NOT EXISTS assistantEvent (
    eventKey VARCHAR(36) PRIMARY KEY,
    intentKey VARCHAR(64) NOT NULL DEFAULT '',
    eventTime TIMESTAMP NOT NULL,
    routeName VARCHAR(90) NOT NULL,
    eventType VARCHAR(24) NOT NULL,
    INDEX idx_ai_event_time(eventTime)
);
CREATE TABLE IF NOT EXISTS assistantCoverage (
    runKey VARCHAR(36) PRIMARY KEY,
    startedAt TIMESTAMP NOT NULL,
    coveredTo TIMESTAMP NOT NULL
);
