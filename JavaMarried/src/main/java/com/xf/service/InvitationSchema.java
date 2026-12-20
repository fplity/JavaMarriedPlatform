package com.xf.service;

import javax.sql.DataSource;
import java.sql.*;

/** 旧喜帖只保存照片。为它们补上默认居中取景，保留原照片、文案和编辑版本。 */
final class InvitationSchema {
    private InvitationSchema() {}
    private static boolean hasPosition(Connection connection) throws SQLException {
        try (var stmt=connection.createStatement();
             var rs=stmt.executeQuery("SELECT * FROM weddingInvitation WHERE 1=0")) {
            var meta=rs.getMetaData();
            for (int n=1;n<=meta.getColumnCount();n++)
                if ("photoPosition".equalsIgnoreCase(meta.getColumnName(n))) return true;
            return false;
        }
    }
    static void upgrade(DataSource data) {
        try (var connection=data.getConnection()) {
            if (hasPosition(connection)) return;
            try (var stmt=connection.createStatement()) {
                stmt.execute("ALTER TABLE weddingInvitation ADD COLUMN photoPosition INT NOT NULL DEFAULT 50 CHECK (photoPosition BETWEEN 0 AND 100)");
            } catch (SQLException race) {
                // 同一数据库的另一节点可能刚刚完成相同升级。
                if(!hasPosition(connection))throw race;
            }
        } catch (SQLException ex) {
            throw new IllegalStateException("无法升级旧喜帖表，请检查数据库的表结构修改权限",ex);
        }
    }
}
