package com.xf.service;

import javax.sql.DataSource;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Locale;

/** 旧库的角色约束由数据库自动命名。只替换原项目的双角色约束，不改动已有账号。 */
final class ProfileRoles {
    private ProfileRoles() {}

    static void upgrade(DataSource source) {
        String query = """
                SELECT t.constraint_name, c.check_clause
                FROM information_schema.table_constraints t
                JOIN information_schema.check_constraints c
                  ON t.constraint_schema=c.constraint_schema AND t.constraint_name=c.constraint_name
                WHERE t.table_schema=SCHEMA() AND LOWER(t.table_name)='userprofile'
                  AND t.constraint_type='CHECK'
                """;
        try (var connection = source.getConnection(); var sql = connection.createStatement()) {
            boolean mysql = "MySQL".equals(connection.getMetaData().getDatabaseProductName());
            boolean current = false;
            var legacy = new ArrayList<String>();
            try (var rows = sql.executeQuery(query)) {
                while (rows.next()) {
                    // MySQL 8 的 CHECK_CLAUSE 可能保留字符集前缀和经过反斜线转义的单引号。
                    String expression = rows.getString(2).toUpperCase(Locale.ROOT).replace("\\'", "'")
                            .replaceAll("_[A-Z0-9]+(?=')|[\\s\u0060\"()]", "");
                    if (expression.equals("ROLECODEIN'ADMIN','CUSTOMER'")) {
                        legacy.add(rows.getString(1));
                    }
                    if (expression.equals("ROLECODEIN'ADMIN','CUSTOMER','MERCHANT'")) current = true;
                }
            }
            if (legacy.isEmpty()) return;
            // 先加后删，升级中断时也保留校验，下次启动可以继续。
            if (!current) sql.execute("ALTER TABLE userProfile ADD CONSTRAINT chk_profile_roles "
                    + "CHECK (roleCode IN ('ADMIN','CUSTOMER','MERCHANT'))");
            String quote = connection.getMetaData().getIdentifierQuoteString();
            for (String name : legacy) {
                String id = quote + name.replace(quote,quote+quote) + quote;
                sql.execute("ALTER TABLE userProfile DROP " + (mysql ? "CHECK " : "CONSTRAINT ") + id);
            }
        } catch (SQLException e) {
            throw new IllegalStateException("升级用户角色失败，请检查 userProfile 的约束和数据库权限", e);
        }
    }
}
