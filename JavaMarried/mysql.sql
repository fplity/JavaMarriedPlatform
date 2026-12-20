-- 仅在首次使用 MySQL 时执行。建表语句位于 src/main/resources/schema.sql，
-- Spring 每次启动都会执行其中的 CREATE TABLE IF NOT EXISTS。
CREATE DATABASE IF NOT EXISTS JavaMarried DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE JavaMarried;
