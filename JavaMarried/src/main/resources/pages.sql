-- 只记录被下架的扩展页。旧库升级后，原有导航保持不变。
CREATE TABLE IF NOT EXISTS page_revision (
    id INT PRIMARY KEY,
    revision_no INT NOT NULL
);
INSERT INTO page_revision (id,revision_no)
SELECT 1,1 WHERE NOT EXISTS (SELECT 1 FROM page_revision WHERE id=1);

CREATE TABLE IF NOT EXISTS page_hidden (
    role_code VARCHAR(12) NOT NULL,
    page_code VARCHAR(32) NOT NULL,
    PRIMARY KEY (role_code,page_code)
);

CREATE TABLE IF NOT EXISTS custom_page (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(20) NOT NULL,
    audience VARCHAR(12) NOT NULL,
    page_type VARCHAR(12) NOT NULL,
    page_url VARCHAR(2048) NOT NULL,
    article_body TEXT NOT NULL,
    cover_image MEDIUMTEXT NOT NULL,
    icon_code VARCHAR(32) NOT NULL,
    icon_svg TEXT NOT NULL,
    hide_open BOOLEAN NOT NULL,
    published BOOLEAN NOT NULL,
    sort_no BIGINT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_custom_page_menu (published,sort_no,id)
);
